import type { MultiPolygonGeometry, Position } from "./geojson";
import {
  polygonArea,
  type PlanarRing,
  type ShapefileDataset,
} from "./shapefile";
import { isSwissProjection, swissGridToWgs84 } from "./swiss-projection";
import { DirectPaymentsError } from "../errors";

// Geometry exports of the cantonal agricultural information systems. Each format turns a dataset into
// usage areas (Nutzungsflächen, keyed by the GeoID that the PDFs print) or management units (Bewirtschaftungseinheiten).
// New systems (GELAN, AGIS of other cantons, ...) are added here as further entries.

export interface UsageGeometry {
  geoId: string;
  unitNumber: string | null;
  usageCode: string | null;
  areaAres: number | null;
  parcel: string | null;
  municipality: string | null;
  year: number | null;
  geometry: MultiPolygonGeometry;
  areaSquareMeters: number;
}

export interface UnitGeometry {
  unitNumber: string;
  name: string | null;
  zoneCodes: number[];
  geometry: MultiPolygonGeometry;
  areaSquareMeters: number;
}

export type GeometryImport =
  | {
      kind: "usages";
      formatId: string;
      sourceName: string;
      usages: UsageGeometry[];
    }
  | {
      kind: "units";
      formatId: string;
      sourceName: string;
      units: UnitGeometry[];
    };

// Name and export instructions are translated in the UI (directPayments.formats.<id>)
export interface GeometryFormat {
  id: string;
  status: "supported" | "planned";
  matches(dataset: ShapefileDataset): boolean;
  read(dataset: ShapefileDataset): GeometryImport;
}

function hasFields(dataset: ShapefileDataset, fieldNames: string[]): boolean {
  return fieldNames.every((fieldName) =>
    dataset.fieldNames.includes(fieldName),
  );
}

function toWgs84(
  polygons: PlanarRing[][],
  projection: string | null,
): MultiPolygonGeometry {
  if (!isSwissProjection(projection))
    throw new DirectPaymentsError("unsupportedProjection");
  return {
    type: "MultiPolygon",
    coordinates: polygons.map((polygon) =>
      polygon.map((ring) =>
        ring.map(([east, north]): Position => swissGridToWgs84(east, north)),
      ),
    ),
  };
}

function parseOptionalNumber(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value.replace(/['’]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

const lawisUsages: GeometryFormat = {
  id: "lawis-kul",
  status: "supported",
  matches: (dataset) => hasFields(dataset, ["Ident", "LNFCode", "BweNr"]),
  read: (dataset) => {
    const usages: UsageGeometry[] = [];
    dataset.records.forEach((record, index) => {
      const shape = dataset.shapes[index];
      const geoId = record.Ident ?? "";
      if (!shape || geoId === "") return;
      usages.push({
        geoId,
        unitNumber: record.BweNr || null,
        usageCode: record.LNFCode ? record.LNFCode.padStart(4, "0") : null,
        areaAres:
          parseOptionalNumber(record.FlaeLN) ??
          parseOptionalNumber(record.FlaeALN),
        parcel: record.AVParz || null,
        municipality: record.Gemeinde || null,
        year: parseOptionalNumber(record.Jahr),
        geometry: toWgs84(shape, dataset.projection),
        areaSquareMeters: polygonArea(shape),
      });
    });
    return {
      kind: "usages",
      formatId: "lawis-kul",
      sourceName: dataset.baseName,
      usages,
    };
  },
};

const lawisUnits: GeometryFormat = {
  id: "lawis-bwe",
  status: "supported",
  matches: (dataset) => hasFields(dataset, ["Nr", "Bez", "Zonen", "FlaeTot"]),
  read: (dataset) => {
    const units: UnitGeometry[] = [];
    dataset.records.forEach((record, index) => {
      const shape = dataset.shapes[index];
      const unitNumber = record.Nr ?? "";
      if (!shape || unitNumber === "") return;
      units.push({
        unitNumber,
        name: record.Bez || null,
        zoneCodes: (record.Zonen ?? "")
          .split(/[,;\s]+/)
          .filter((zone) => /^\d+$/.test(zone))
          .map(Number),
        geometry: toWgs84(shape, dataset.projection),
        areaSquareMeters: polygonArea(shape),
      });
    });
    return {
      kind: "units",
      formatId: "lawis-bwe",
      sourceName: dataset.baseName,
      units,
    };
  },
};

const plannedFormat = (id: string): GeometryFormat => ({
  id,
  status: "planned",
  matches: () => false,
  read: () => {
    throw new DirectPaymentsError("invalidShapefile");
  },
});

export const GEOMETRY_FORMATS: GeometryFormat[] = [
  lawisUsages,
  lawisUnits,
  plannedFormat("gelan"),
  plannedFormat("agis"),
  plannedFormat("geodienste"),
];

export function readGeometryDatasets(datasets: ShapefileDataset[]): {
  imports: GeometryImport[];
  unknown: string[];
} {
  const imports: GeometryImport[] = [];
  const unknown: string[] = [];
  for (const dataset of datasets) {
    const format = GEOMETRY_FORMATS.find(
      (candidate) =>
        candidate.status === "supported" && candidate.matches(dataset),
    );
    if (format) imports.push(format.read(dataset));
    else unknown.push(`${dataset.baseName} (${dataset.fieldNames.join(", ")})`);
  }
  return { imports, unknown };
}
