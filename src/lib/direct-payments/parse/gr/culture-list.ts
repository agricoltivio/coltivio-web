import type { TextLine } from "../../pdf/text-lines";
import {
  findItem,
  findLine,
  readAreaListTable,
  type ColumnSpec,
} from "./area-list-table";
import { findDocumentYear } from "./slope-list";
import { DirectPaymentsError } from "../../errors";

export interface ContractShare {
  // area in ares, or number of trees for tree usages
  quantity: number | null;
  endYear: number | null;
}

export interface CultureListUsage {
  geoId: string;
  municipality: string;
  unitNumber: string;
  unitName: string;
  landRegisterParcels: string[];
  zoneCode: number;
  usageCode: string;
  usageName: string;
  areaTotal: number;
  areaManaged: number;
  areaUnmanaged: number;
  areaOutsideAgriculturalLand: number;
  treeCount: number | null;
  buildingZone: boolean | null;
  eligibleArt35: boolean | null;
  cuttingDate: string | null;
  qualityLevelOne: ContractShare;
  qualityLevelTwo: ContractShare;
  network: ContractShare & { codes: string | null };
  landscapeQuality: string | null;
  natureConservationContract: string | null;
}

export interface CultureList {
  year: number | null;
  usages: CultureListUsage[];
}

export function parseCultureList(lines: TextLine[]): CultureList {
  const headerIndex = findLine(
    lines,
    (line) =>
      findItem(line, "GeoID") !== undefined &&
      findItem(line, "LN Total") !== undefined,
  );
  const headerLine = lines[headerIndex];
  if (!headerLine) throw new DirectPaymentsError("cultureListUnreadable");
  const subHeader = lines
    .slice(headerIndex + 1, headerIndex + 5)
    .find(
      (line) =>
        line.items.filter((item) => item.text === "a/Stk.").length === 3,
    );
  if (!subHeader) throw new DirectPaymentsError("cultureListUnreadable");

  const header = (text: string) => {
    const item = findItem(headerLine, text);
    if (!item) throw new DirectPaymentsError("cultureListUnreadable");
    return item;
  };
  const numericColumn = (key: string, text: string): ColumnSpec => {
    const item = header(text);
    return { key, left: item.left, right: item.right, numeric: true };
  };
  const textColumn = (key: string, text: string): ColumnSpec => {
    const item = header(text);
    return { key, left: item.left, right: item.right, numeric: false };
  };

  const valueColumns: ColumnSpec[] = [
    numericColumn("areaTotal", "LN Total"),
    numericColumn("areaManaged", "LN bew."),
    numericColumn("areaUnmanaged", "LN n."),
    numericColumn("outsideAgriculturalLand", "nicht LN"),
    numericColumn("count", "Stk."),
    textColumn("buildingZone", "Bauland"),
    textColumn("eligibleArt35", "BB"),
    textColumn("cuttingDate", "SZP"),
    textColumn("landscapeQuality", "LQB"),
    textColumn("natureConservationContract", "NS Vertrag"),
  ];
  // Sub header in order: Art. 35 | a/Stk. Ende (Q1) | a/Stk. Ende (Q2) | a/Stk. Ende Code (Vernetzung)
  const contractKeys = ["qualityLevelOne", "qualityLevelTwo", "network"];
  const quantityCells = subHeader.items.filter(
    (item) => item.text === "a/Stk.",
  );
  const endCells = subHeader.items.filter((item) => item.text === "Ende");
  contractKeys.forEach((key, index) => {
    const quantityCell = quantityCells[index];
    const endCell = endCells[index];
    if (quantityCell)
      valueColumns.push({
        key: `${key}.quantity`,
        left: quantityCell.left,
        right: quantityCell.right,
        numeric: true,
      });
    if (endCell)
      valueColumns.push({
        key: `${key}.endYear`,
        left: endCell.left,
        right: endCell.right,
        numeric: true,
      });
  });
  const networkCode = findItem(subHeader, "Code");
  if (networkCode)
    valueColumns.push({
      key: "network.codes",
      left: networkCode.left,
      right: networkCode.right,
      numeric: false,
    });
  valueColumns.sort((first, second) => first.left - second.left);

  const parcelsHeader = header("Grdst.nr.");
  const rows = readAreaListTable(lines.slice(headerIndex), {
    geoIdRight: header("Lokalname").left - 2,
    parcelsLeft: parcelsHeader.left,
    parcelsRight: header("Zone").left - 2,
    valueColumns,
    wrappingTextColumns: ["network.codes"],
  });

  const yesNo = (value: string | undefined) =>
    value === "Ja" ? true : value === "Nein" ? false : null;
  const contract = (
    numbers: Map<string, number>,
    key: string,
  ): ContractShare => ({
    quantity: numbers.get(`${key}.quantity`) ?? null,
    endYear: numbers.get(`${key}.endYear`) ?? null,
  });

  return {
    year: findDocumentYear(lines, /Flächenverzeichnis: Kulturen/),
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
      areaManaged: row.numbers.get("areaManaged") ?? 0,
      areaUnmanaged: row.numbers.get("areaUnmanaged") ?? 0,
      areaOutsideAgriculturalLand:
        row.numbers.get("outsideAgriculturalLand") ?? 0,
      treeCount: row.numbers.get("count") ?? null,
      buildingZone: yesNo(row.texts.get("buildingZone")),
      eligibleArt35: yesNo(row.texts.get("eligibleArt35")),
      cuttingDate: row.texts.get("cuttingDate") ?? null,
      qualityLevelOne: contract(row.numbers, "qualityLevelOne"),
      qualityLevelTwo: contract(row.numbers, "qualityLevelTwo"),
      network: {
        ...contract(row.numbers, "network"),
        codes: row.texts.get("network.codes") ?? null,
      },
      landscapeQuality: row.texts.get("landscapeQuality") ?? null,
      natureConservationContract:
        row.texts.get("natureConservationContract") ?? null,
    })),
  };
}
