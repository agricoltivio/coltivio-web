import type { TFunction } from "i18next";
import {
  CONTRIBUTIONS,
  type CalculationResult,
  type UnitResult,
  type UsageResult,
} from "./model/calculate";

function csvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return value.toFixed(2);
  return /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function toCsv(rows: Array<Array<string | number | null>>): string {
  // BOM so Excel opens the umlauts correctly; semicolon is the Swiss Excel default separator
  return `﻿${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
}

export function downloadCsv(fileName: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

const contributionHeaders = (t: TFunction) =>
  CONTRIBUTIONS.map((definition) =>
    t(`directPayments.contributions.${definition.key}`),
  );

export function unitsCsv(result: CalculationResult, t: TFunction): string {
  const header = [
    t("directPayments.csv.unit"),
    t("directPayments.csv.localName"),
    t("directPayments.csv.municipality"),
    t("directPayments.csv.areaManaged"),
    ...contributionHeaders(t),
    t("directPayments.csv.totalOnAreas"),
    t("directPayments.csv.perAre"),
    t("directPayments.csv.farmLevelShare"),
  ];
  const rows = result.units.map((unit: UnitResult) => [
    unit.unitNumber,
    unit.unitName,
    unit.municipality,
    unit.areaManaged,
    ...CONTRIBUTIONS.map((definition) => unit.contributions[definition.key]),
    unit.total,
    unit.areaManaged > 0 ? unit.total / unit.areaManaged : null,
    unit.farmLevelShare,
  ]);
  return toCsv([header, ...rows]);
}

export function usagesCsv(result: CalculationResult, t: TFunction): string {
  const header = [
    t("directPayments.csv.unit"),
    t("directPayments.csv.localName"),
    "GeoID",
    t("directPayments.csv.landRegisterParcels"),
    t("directPayments.csv.zone"),
    t("directPayments.csv.code"),
    t("directPayments.csv.usage"),
    t("directPayments.csv.areaTotal"),
    t("directPayments.csv.areaManaged"),
    t("directPayments.csv.trees"),
    t("directPayments.csv.slope18to35"),
    t("directPayments.csv.slope35to50"),
    t("directPayments.csv.slopeAbove50"),
    t("directPayments.csv.cuttingDate"),
    t("directPayments.csv.qualityLevelOneUntil"),
    t("directPayments.csv.qualityLevelTwoUntil"),
    t("directPayments.csv.networkUntil"),
    ...contributionHeaders(t),
    t("directPayments.csv.totalOnAreas"),
    t("directPayments.csv.farmLevelShare"),
  ];
  const rows = result.usages.map((usage: UsageResult) => [
    usage.unitNumber,
    usage.unitName,
    usage.geoId,
    usage.landRegisterParcels.join(", "),
    usage.zoneCode === null ? null : String(usage.zoneCode),
    usage.usageCode,
    usage.usageName,
    usage.areaTotal,
    usage.areaManaged,
    usage.treeCount === null ? null : String(usage.treeCount),
    usage.slope?.from18to35 ?? null,
    usage.slope?.from35to50 ?? null,
    usage.slope?.above50 ?? null,
    usage.culture?.cuttingDate ?? null,
    usage.culture?.qualityLevelOne.endYear?.toString() ?? null,
    usage.culture?.qualityLevelTwo.endYear?.toString() ?? null,
    usage.culture?.network.endYear?.toString() ?? null,
    ...CONTRIBUTIONS.map((definition) => usage.contributions[definition.key]),
    usage.total,
    usage.farmLevelShare,
  ]);
  return toCsv([header, ...rows]);
}
