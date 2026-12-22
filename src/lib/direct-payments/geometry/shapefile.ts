// Reader for ESRI shapefiles (polygon layers): .shp geometry, .dbf attributes, optional .prj and .cpg

import * as turf from "@turf/turf";
import { DirectPaymentsError } from "../errors";

export type PlanarRing = Array<[number, number]>;

export interface ShapefileDataset {
  baseName: string;
  fieldNames: string[];
  records: Array<Record<string, string>>;
  // one entry per record: the polygons with their rings (first ring outer, others holes), in source coordinates
  shapes: Array<PlanarRing[][] | null>;
  projection: string | null;
}

const POLYGON_TYPES = new Set([5, 15, 25]);
// far above any farm, they only stop corrupt files from allocating without limit
const MAX_RECORDS = 50_000;
const MAX_PARTS_PER_SHAPE = 10_000;
const MAX_POINTS_PER_SHAPE = 200_000;

export function readShp(bytes: Uint8Array): Array<PlanarRing[][] | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 100 || view.getInt32(0, false) !== 9994)
    throw new DirectPaymentsError("invalidShapefile");
  const shapes: Array<PlanarRing[][] | null> = [];
  let offset = 100;
  while (offset + 8 <= bytes.byteLength) {
    // record header is big endian, content length counted in 16 bit words
    const contentLength = view.getInt32(offset + 4, false) * 2;
    const contentStart = offset + 8;
    // every record holds at least its shape type; a zero or negative length would never advance the offset
    if (
      contentLength < 4 ||
      contentStart + contentLength > bytes.byteLength ||
      shapes.length >= MAX_RECORDS
    )
      throw new DirectPaymentsError("invalidShapefile");
    const shapeType = view.getInt32(contentStart, true);
    if (shapeType === 0) {
      shapes.push(null);
    } else if (POLYGON_TYPES.has(shapeType)) {
      if (contentLength < 44) throw new DirectPaymentsError("invalidShapefile");
      const partCount = view.getInt32(contentStart + 36, true);
      const pointCount = view.getInt32(contentStart + 40, true);
      // the parts and points must fit into the record
      if (
        partCount < 0 ||
        partCount > MAX_PARTS_PER_SHAPE ||
        pointCount < 0 ||
        pointCount > MAX_POINTS_PER_SHAPE ||
        44 + partCount * 4 + pointCount * 16 > contentLength
      )
        throw new DirectPaymentsError("invalidShapefile");
      const partsStart = contentStart + 44;
      const pointsStart = partsStart + partCount * 4;
      const rings: PlanarRing[] = [];
      for (let partIndex = 0; partIndex < partCount; partIndex++) {
        const firstPoint = view.getInt32(partsStart + partIndex * 4, true);
        const endPoint =
          partIndex + 1 < partCount
            ? view.getInt32(partsStart + (partIndex + 1) * 4, true)
            : pointCount;
        if (firstPoint < 0 || firstPoint > endPoint || endPoint > pointCount)
          throw new DirectPaymentsError("invalidShapefile");
        const ring: PlanarRing = [];
        for (let pointIndex = firstPoint; pointIndex < endPoint; pointIndex++) {
          const pointOffset = pointsStart + pointIndex * 16;
          ring.push([
            view.getFloat64(pointOffset, true),
            view.getFloat64(pointOffset + 8, true),
          ]);
        }
        rings.push(ring);
      }
      shapes.push(groupRingsIntoPolygons(rings));
    } else {
      throw new DirectPaymentsError("unsupportedShapeType", {
        shapeType: String(shapeType),
      });
    }
    offset = contentStart + contentLength;
  }
  return shapes;
}

export function signedRingArea(ring: PlanarRing): number {
  let area = 0;
  for (let index = 0; index < ring.length; index++) {
    const [x1, y1] = ring[index] ?? [0, 0];
    const [x2, y2] = ring[(index + 1) % ring.length] ?? [0, 0];
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

// Shapefile outer rings run clockwise (negative signed area), holes counter clockwise
function groupRingsIntoPolygons(rings: PlanarRing[]): PlanarRing[][] {
  const polygons: PlanarRing[][] = [];
  const holes: PlanarRing[] = [];
  for (const ring of rings) {
    if (signedRingArea(ring) <= 0) polygons.push([ring]);
    else holes.push(ring);
  }
  for (const hole of holes) {
    const firstPoint = hole[0];
    const container = firstPoint
      ? polygons.find(
          (polygon) =>
            polygon[0] &&
            turf.booleanPointInPolygon(firstPoint, turf.polygon([polygon[0]])),
        )
      : undefined;
    if (container) container.push(hole);
    // a counter clockwise ring outside every outer ring is a badly oriented outer ring
    else polygons.push([hole]);
  }
  return polygons;
}

export function polygonArea(polygons: PlanarRing[][]): number {
  let area = 0;
  for (const polygon of polygons) {
    polygon.forEach((ring, index) => {
      const ringArea = Math.abs(signedRingArea(ring));
      area += index === 0 ? ringArea : -ringArea;
    });
  }
  return area;
}

export function readDbf(
  bytes: Uint8Array,
  encoding: string | null,
): { fieldNames: string[]; records: Array<Record<string, string>> } {
  if (bytes.byteLength < 32) throw new DirectPaymentsError("invalidShapefile");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const recordCount = view.getUint32(4, true);
  const headerLength = view.getUint16(8, true);
  const recordLength = view.getUint16(10, true);
  // a header claiming more records than the file holds would loop over millions of empty records
  if (
    headerLength < 32 ||
    headerLength > bytes.byteLength ||
    recordCount > MAX_RECORDS ||
    (recordCount > 0 &&
      (recordLength < 1 ||
        headerLength + recordCount * recordLength > bytes.byteLength))
  )
    throw new DirectPaymentsError("invalidShapefile");
  const fields: Array<{ name: string; length: number }> = [];
  const asciiDecoder = new TextDecoder("ascii");
  for (
    let offset = 32;
    offset < headerLength - 1 && bytes[offset] !== 0x0d;
    offset += 32
  ) {
    const nameBytes = bytes.subarray(offset, offset + 11);
    const nameEnd = nameBytes.indexOf(0);
    fields.push({
      name: asciiDecoder.decode(
        nameEnd >= 0 ? nameBytes.subarray(0, nameEnd) : nameBytes,
      ),
      length: bytes[offset + 16] ?? 0,
    });
  }

  // .cpg names the encoding; without it try UTF-8 first and fall back to Windows-1252
  const declaredDecoder = encoding ? createDecoder(encoding) : null;
  const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
  const latinDecoder = new TextDecoder("windows-1252");
  const decode = (valueBytes: Uint8Array) => {
    if (declaredDecoder) return declaredDecoder.decode(valueBytes);
    try {
      return utf8Decoder.decode(valueBytes);
    } catch {
      return latinDecoder.decode(valueBytes);
    }
  };

  const records: Array<Record<string, string>> = [];
  for (let recordIndex = 0; recordIndex < recordCount; recordIndex++) {
    const recordStart = headerLength + recordIndex * recordLength;
    // deleted records are kept in the file but flagged with "*"; they still have a geometry, so keep the slot
    let fieldOffset = recordStart + 1;
    const record: Record<string, string> = {};
    for (const field of fields) {
      record[field.name] = decode(
        bytes.subarray(fieldOffset, fieldOffset + field.length),
      ).trim();
      fieldOffset += field.length;
    }
    records.push(record);
  }
  return { fieldNames: fields.map((field) => field.name), records };
}

function createDecoder(encoding: string): TextDecoder | null {
  const normalized = encoding.trim().toLowerCase();
  const label = /^(utf-?8)$/.test(normalized)
    ? "utf-8"
    : /1252|latin/.test(normalized)
      ? "windows-1252"
      : normalized;
  try {
    return new TextDecoder(label);
  } catch {
    return null;
  }
}

// Groups loose files (from zips or dropped directly) by base name and reads every complete shapefile
export function readShapefiles(
  files: Map<string, Uint8Array>,
): ShapefileDataset[] {
  const byBaseName = new Map<string, Map<string, Uint8Array>>();
  for (const [path, bytes] of files) {
    const fileName = path.split("/").pop() ?? path;
    const extensionMatch = /^(.*)\.(shp|dbf|prj|cpg|shx)$/i.exec(fileName);
    if (!extensionMatch) continue;
    const baseName = extensionMatch[1] ?? fileName;
    const parts = byBaseName.get(baseName) ?? new Map<string, Uint8Array>();
    parts.set((extensionMatch[2] ?? "").toLowerCase(), bytes);
    byBaseName.set(baseName, parts);
  }
  const datasets: ShapefileDataset[] = [];
  const textDecoder = new TextDecoder("utf-8");
  for (const [baseName, parts] of byBaseName) {
    const shp = parts.get("shp");
    const dbf = parts.get("dbf");
    if (!shp || !dbf) continue;
    const cpg = parts.get("cpg");
    const prj = parts.get("prj");
    const { fieldNames, records } = readDbf(
      dbf,
      cpg ? textDecoder.decode(cpg) : null,
    );
    const shapes = readShp(shp);
    if (shapes.length !== records.length)
      throw new DirectPaymentsError("shapefileRecordMismatch", {
        fileName: baseName,
      });
    datasets.push({
      baseName,
      fieldNames,
      records,
      shapes,
      projection: prj ? textDecoder.decode(prj) : null,
    });
  }
  return datasets;
}
