import type { TextItem, TextLine } from "../../pdf/text-lines";
import { isSwissNumber } from "../numbers";

// Shared reader for the two LAWIS area lists ("Flächenverzeichnis: Kulturen" and "... Hang- und Steillagen").
// Both are tables with one row per usage (Nutzung), grouped under a management unit header such as
// "3837.2021.0 Motascia". Cells that do not fit wrap onto the following lines (GeoID, parcel numbers, codes).

export interface ColumnSpec {
  key: string;
  left: number;
  right: number;
  numeric: boolean;
}

export interface TableRow {
  page: number;
  municipality: string;
  unitNumber: string;
  unitName: string;
  geoId: string;
  landRegisterParcels: string[];
  zoneCode: number;
  usageCode: string;
  usageName: string;
  numbers: Map<string, number>;
  texts: Map<string, string>;
}

const UNIT_HEADER = /^(\d{4}\.\d+\.\d)\s*(.*)$/;
const MUNICIPALITY_HEADER = /^Gemeinde:\s*(\d+)\s+(.+)$/;
const COLUMN_MATCH_DISTANCE = 16;

export function findItem(line: TextLine, text: string): TextItem | undefined {
  return line.items.find((item) => item.text === text);
}

export function findLine(
  lines: TextLine[],
  predicate: (line: TextLine) => boolean,
): number {
  return lines.findIndex(predicate);
}

function nearestColumn(
  item: TextItem,
  columns: ColumnSpec[],
): ColumnSpec | null {
  const numeric = isSwissNumber(item.text);
  let best: ColumnSpec | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const column of columns) {
    if (column.numeric !== numeric) continue;
    // numbers are right-aligned, text cells left-aligned
    const distance = numeric
      ? Math.abs(item.right - column.right)
      : Math.abs(item.left - column.left);
    if (distance < bestDistance) {
      best = column;
      bestDistance = distance;
    }
  }
  return bestDistance <= COLUMN_MATCH_DISTANCE ? best : null;
}

export interface TableLayout {
  geoIdRight: number;
  parcelsLeft: number;
  parcelsRight: number;
  valueColumns: ColumnSpec[];
  // columns whose content may continue on the next line (e.g. network codes "19," + "Z1.2")
  wrappingTextColumns: string[];
}

// The zone is a two digit code (31 valley, 41 hill, 51-54 mountain zones I-IV), directly followed by the usage code
function findZoneIndex(line: TextLine): number {
  return line.items.findIndex((item, index) => {
    const next = line.items[index + 1];
    return (
      /^\d{2}$/.test(item.text) &&
      next !== undefined &&
      /^\d{4}\b/.test(next.text)
    );
  });
}

export function readAreaListTable(
  lines: TextLine[],
  layout: TableLayout,
): TableRow[] {
  const rows: TableRow[] = [];
  let municipality = "";
  let unitNumber = "";
  let unitName = "";
  let currentRow: TableRow | null = null;

  for (const line of lines) {
    const firstItem = line.items[0];
    if (!firstItem) continue;
    // the table ends with the area sum and a legend of abbreviations
    if (
      line.items.some((item) => /^Summe\b/.test(item.text)) ||
      firstItem.text === "Abkürzungen"
    )
      break;

    const municipalityMatch =
      line.items.length === 1 ? MUNICIPALITY_HEADER.exec(firstItem.text) : null;
    if (municipalityMatch) {
      municipality = municipalityMatch[2] ?? "";
      currentRow = null;
      continue;
    }
    const unitMatch =
      line.items.length === 1 && firstItem.left < layout.geoIdRight
        ? UNIT_HEADER.exec(firstItem.text)
        : null;
    if (unitMatch) {
      unitNumber = unitMatch[1] ?? "";
      unitName = (unitMatch[2] ?? "").trim();
      currentRow = null;
      continue;
    }

    const zoneIndex = findZoneIndex(line);
    if (zoneIndex >= 0 && unitNumber !== "") {
      const zoneItem = line.items[zoneIndex];
      const codeItem = line.items[zoneIndex + 1];
      if (!zoneItem || !codeItem) continue;
      // The code is printed either alone ("0694") or merged with the start of the culture name ("0611 Extensiv genutzte")
      const codeMatch = /^(\d{4})\s*(.*)$/.exec(codeItem.text);
      const row: TableRow = {
        page: line.page,
        municipality,
        unitNumber,
        unitName,
        geoId: "",
        landRegisterParcels: [],
        zoneCode: Number(zoneItem.text),
        usageCode: codeMatch?.[1] ?? codeItem.text,
        usageName: codeMatch?.[2] ?? "",
        numbers: new Map(),
        texts: new Map(),
      };
      for (const item of line.items.slice(0, zoneIndex)) {
        if (item.right <= layout.geoIdRight + 2) row.geoId += item.text;
        else if (
          item.left >= layout.parcelsLeft - 4 &&
          item.right <= layout.parcelsRight + 8
        ) {
          row.landRegisterParcels.push(...splitParcels(item.text));
        }
      }
      const valueItems = line.items.slice(zoneIndex + 2);
      for (const item of valueItems) {
        // "1 Nein": tree count and building zone flag come as one run
        const mergedCount = /^(\d+)\s+(Ja|Nein)$/.exec(item.text);
        if (mergedCount) {
          row.numbers.set("count", Number(mergedCount[1]));
          row.texts.set("buildingZone", mergedCount[2] ?? "");
          continue;
        }
        const column = nearestColumn(item, layout.valueColumns);
        if (!column) {
          if (!isSwissNumber(item.text) && row.numbers.size === 0) {
            row.usageName = `${row.usageName} ${item.text}`.trim();
          }
          continue;
        }
        if (column.numeric)
          row.numbers.set(column.key, Number(item.text.replace(/['’]/g, "")));
        else row.texts.set(column.key, item.text);
      }
      rows.push(row);
      currentRow = row;
      continue;
    }

    // Continuation line of the current row
    if (currentRow && line.page === currentRow.page) {
      for (const item of line.items) {
        if (item.right <= layout.geoIdRight + 2) {
          currentRow.geoId += item.text;
        } else if (
          item.left >= layout.parcelsLeft - 4 &&
          item.right <= layout.parcelsRight + 8
        ) {
          currentRow.landRegisterParcels.push(...splitParcels(item.text));
        } else if (!isSwissNumber(item.text)) {
          const column = nearestColumn(item, layout.valueColumns);
          if (column && layout.wrappingTextColumns.includes(column.key)) {
            const existing = currentRow.texts.get(column.key) ?? "";
            currentRow.texts.set(column.key, `${existing} ${item.text}`.trim());
          } else if (item.left < (layout.valueColumns[0]?.left ?? 0)) {
            currentRow.usageName =
              `${currentRow.usageName} ${item.text}`.trim();
          }
        }
      }
    }
  }
  return rows;
}

function splitParcels(text: string): string[] {
  return text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}
