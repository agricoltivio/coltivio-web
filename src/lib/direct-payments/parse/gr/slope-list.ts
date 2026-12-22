import type { TextLine } from "../../pdf/text-lines";
import {
  findItem,
  findLine,
  readAreaListTable,
  type ColumnSpec,
} from "./area-list-table";
import { DirectPaymentsError } from "../../errors";

export interface SlopeAreas {
  below18: number;
  from18to35: number;
  from35to50: number;
  above50: number;
}

export interface SlopeListUsage {
  geoId: string;
  municipality: string;
  unitNumber: string;
  unitName: string;
  landRegisterParcels: string[];
  zoneCode: number;
  usageCode: string;
  usageName: string;
  areaTotal: number;
  managed: SlopeAreas;
  unmanaged: SlopeAreas;
}

export interface SlopeList {
  year: number | null;
  usages: SlopeListUsage[];
}

const SLOPE_KEYS = ["below18", "from18to35", "from35to50", "above50"] as const;

export function parseSlopeList(lines: TextLine[]): SlopeList {
  const headerIndex = findLine(
    lines,
    (line) =>
      findItem(line, "GeoID") !== undefined &&
      findItem(line, "LN Total") !== undefined,
  );
  const headerLine = lines[headerIndex];
  if (!headerLine) throw new DirectPaymentsError("slopeListUnreadable");
  // The sub header holds eight cells: managed (bew.) and unmanaged (n. bew.) area for each of the four slope classes
  const subHeader = lines
    .slice(headerIndex + 1, headerIndex + 5)
    .find(
      (line) =>
        line.items.filter(
          (item) => item.text === "bew." || item.text === "n. bew.",
        ).length === 8,
    );
  if (!subHeader) throw new DirectPaymentsError("slopeListUnreadable");

  const lnTotal = findItem(headerLine, "LN Total");
  const geoIdHeader = findItem(headerLine, "Lokalname");
  const parcelsHeader = headerLine.items.find((item) =>
    item.text.startsWith("Grundstück"),
  );
  const zoneHeader = findItem(headerLine, "Zone");
  if (!lnTotal || !geoIdHeader || !parcelsHeader || !zoneHeader)
    throw new DirectPaymentsError("slopeListUnreadable");

  const valueColumns: ColumnSpec[] = [
    {
      key: "areaTotal",
      left: lnTotal.left,
      right: lnTotal.right,
      numeric: true,
    },
  ];
  subHeader.items.forEach((item, index) => {
    const slopeKey = SLOPE_KEYS[Math.floor(index / 2)];
    if (!slopeKey) return;
    const prefix = index % 2 === 0 ? "managed" : "unmanaged";
    valueColumns.push({
      key: `${prefix}.${slopeKey}`,
      left: item.left,
      right: item.right,
      numeric: true,
    });
  });

  const rows = readAreaListTable(lines.slice(headerIndex), {
    geoIdRight: geoIdHeader.left - 2,
    parcelsLeft: parcelsHeader.left,
    parcelsRight: zoneHeader.left - 2,
    valueColumns,
    wrappingTextColumns: [],
  });

  const slopeAreas = (
    numbers: Map<string, number>,
    prefix: string,
  ): SlopeAreas => ({
    below18: numbers.get(`${prefix}.below18`) ?? 0,
    from18to35: numbers.get(`${prefix}.from18to35`) ?? 0,
    from35to50: numbers.get(`${prefix}.from35to50`) ?? 0,
    above50: numbers.get(`${prefix}.above50`) ?? 0,
  });

  return {
    year: findDocumentYear(lines, /Flächenverzeichnis: Hang- und Steillagen/),
    usages: rows.map((row) => ({
      geoId: row.geoId,
      municipality: row.municipality,
      unitNumber: row.unitNumber,
      unitName: row.unitName,
      landRegisterParcels: row.landRegisterParcels,
      zoneCode: row.zoneCode,
      usageCode: row.usageCode,
      usageName: row.usageName,
      areaTotal: row.numbers.get("areaTotal") ?? 0,
      managed: slopeAreas(row.numbers, "managed"),
      unmanaged: slopeAreas(row.numbers, "unmanaged"),
    })),
  };
}

export function findDocumentYear(
  lines: TextLine[],
  titlePattern: RegExp,
): number | null {
  for (const line of lines.slice(0, 15)) {
    const text = line.items.map((item) => item.text).join(" ");
    if (!titlePattern.test(text)) continue;
    const yearMatch = /(20\d{2})/.exec(text);
    if (yearMatch) return Number(yearMatch[1]);
  }
  return null;
}
