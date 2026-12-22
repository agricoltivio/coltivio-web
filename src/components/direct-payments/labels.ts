import type { TFunction } from "i18next";
import type {
  ImportedDocument,
  ImportProblem,
} from "@/lib/direct-payments/import-documents";
import type {
  CalculationWarning,
  ContributionKey,
} from "@/lib/direct-payments/model/calculate";
import { formatFrancs } from "@/lib/direct-payments/format";

export function contributionLabel(t: TFunction, key: ContributionKey): string {
  return t(`directPayments.contributions.${key}`);
}

export function zoneLabel(t: TFunction, zoneCode: number): string {
  return t(`directPayments.zones.${zoneCode}`, {
    defaultValue: t("directPayments.zones.other", { code: zoneCode }),
  });
}

export function warningText(t: TFunction, warning: CalculationWarning): string {
  switch (warning.code) {
    case "missingSlopeList":
      return t("directPayments.warnings.missingSlopeList", {
        contribution: contributionLabel(t, warning.contribution),
      });
    case "totalMismatch":
      return t("directPayments.warnings.totalMismatch", {
        computed: formatFrancs(warning.computed),
        official: formatFrancs(warning.official),
      });
    case "statementRowWithoutUsage":
      return t("directPayments.warnings.statementRowWithoutUsage", {
        block: warning.block,
        unitNumber: warning.unitNumber,
        label: warning.label,
        quantity: warning.quantity,
      });
    case "usagesWithoutGeometry":
      return t("directPayments.warnings.usagesWithoutGeometry", {
        count: warning.count,
        geoIds: warning.geoIds,
      });
    case "geometriesWithoutUsage":
      return t("directPayments.warnings.geometriesWithoutUsage", {
        count: warning.count,
      });
    case "geometryYearMismatch":
      return t("directPayments.warnings.geometryYearMismatch", {
        exportYears: warning.exportYears,
        statementYear: warning.statementYear,
      });
    default:
      return t(`directPayments.warnings.${warning.code}`);
  }
}

export function problemText(t: TFunction, problem: ImportProblem): string {
  if (problem.code === "readerError")
    return t(
      `directPayments.errors.${problem.error.code}`,
      problem.error.params,
    );
  if (problem.code === "unexpected") return problem.message;
  return t(`directPayments.problems.${problem.code}`);
}

export function documentTitle(
  t: TFunction,
  document: ImportedDocument,
): string {
  const content = document.content;
  if (content.kind === "geometry")
    return t(`directPayments.documents.geometry.${content.geometry.kind}`);
  const year =
    content.kind === "finalStatement" || content.kind === "mainStatement"
      ? content.statement.year
      : content.kind === "advancePayment"
        ? content.advancePayment.year
        : content.kind === "slopeList"
          ? content.slopeList.year
          : content.kind === "cultureList"
            ? content.cultureList.year
            : content.farmDataSheet.year;
  return `${t(`directPayments.documents.${content.kind}`)} ${year ?? ""}`.trim();
}

export function documentSummary(
  t: TFunction,
  document: ImportedDocument,
): string {
  const content = document.content;
  switch (content.kind) {
    case "finalStatement":
    case "mainStatement":
      return t("directPayments.documents.statementSummary", {
        count: content.statement.detailBlocks.length,
        language: t(
          `directPayments.documents.languages.${content.statement.language}`,
        ),
      });
    case "advancePayment":
      return formatFrancs(content.advancePayment.amount);
    case "slopeList":
      return t("directPayments.documents.usageCount", {
        count: content.slopeList.usages.length,
      });
    case "cultureList":
      return t("directPayments.documents.cultureListSummary", {
        count: content.cultureList.usages.length,
      });
    case "farmDataSheet":
      return t("directPayments.documents.farmDataSheetSummary", {
        animals: content.farmDataSheet.animals.length,
        programs: content.farmDataSheet.applications.filter(
          (application) => application.requested,
        ).length,
      });
    case "geometry":
      return content.geometry.kind === "usages"
        ? t("directPayments.documents.usageCount", {
            count: content.geometry.usages.length,
          })
        : t("directPayments.documents.unitCount", {
            count: content.geometry.units.length,
          });
  }
}
