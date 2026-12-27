import { DirectPaymentsError } from "./errors";
import { expandArchives } from "./geometry/archive";
import { readGeometryDatasets, type GeometryImport } from "./geometry/formats";
import { readShapefiles } from "./geometry/shapefile";
import type { UnitGeometry, UsageGeometry } from "./geometry/formats";
import type { CalculationInput } from "./model/calculate";
import { detectPdfKind } from "./parse/detect";
import {
  parseAdvancePayment,
  type AdvancePayment,
} from "./parse/gr/advance-payment";
import { parseCultureList, type CultureList } from "./parse/gr/culture-list";
import {
  parseFarmDataSheet,
  type FarmDataSheet,
} from "./parse/gr/farm-data-sheet";
import { parseSlopeList, type SlopeList } from "./parse/gr/slope-list";
import {
  parsePaymentStatement,
  type PaymentStatement,
} from "./parse/gr/statement";
import { loadPdfLines } from "./pdf/load-pdf";

export type ImportedContent =
  | { kind: "finalStatement"; statement: PaymentStatement }
  | { kind: "mainStatement"; statement: PaymentStatement }
  | { kind: "advancePayment"; advancePayment: AdvancePayment }
  | { kind: "slopeList"; slopeList: SlopeList }
  | { kind: "cultureList"; cultureList: CultureList }
  | { kind: "farmDataSheet"; farmDataSheet: FarmDataSheet }
  | { kind: "geometry"; geometry: GeometryImport };

export interface ImportedDocument {
  // documents of the same slot replace each other when added again
  slot: string;
  fileName: string;
  content: ImportedContent;
}

// Translated in the UI: directPayments.problems.<code>, or directPayments.errors.<code> for reader errors
export type ImportProblem =
  | {
      fileName: string;
      code:
        | "notRecognized"
        | "unsupportedFileType"
        | "unknownGeometryFormat"
        | "incompleteShapefile";
    }
  | { fileName: string; code: "readerError"; error: DirectPaymentsError }
  | { fileName: string; code: "unexpected"; message: string };

async function readFileBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

function toProblem(fileName: string, error: unknown): ImportProblem {
  if (error instanceof DirectPaymentsError)
    return { fileName, code: "readerError", error };
  return {
    fileName,
    code: "unexpected",
    message: error instanceof Error ? error.message : String(error),
  };
}

async function importPdf(
  file: File,
): Promise<ImportedDocument | ImportProblem> {
  const lines = await loadPdfLines(await readFileBytes(file));
  const kind = detectPdfKind(lines);
  if (kind === null) return { fileName: file.name, code: "notRecognized" };
  const slot = kind;
  if (kind === "finalStatement")
    return {
      slot,
      fileName: file.name,
      content: { kind, statement: parsePaymentStatement(lines) },
    };
  if (kind === "mainStatement")
    return {
      slot,
      fileName: file.name,
      content: { kind, statement: parsePaymentStatement(lines) },
    };
  if (kind === "advancePayment")
    return {
      slot,
      fileName: file.name,
      content: { kind, advancePayment: parseAdvancePayment(lines) },
    };
  if (kind === "slopeList")
    return {
      slot,
      fileName: file.name,
      content: { kind, slopeList: parseSlopeList(lines) },
    };
  if (kind === "cultureList")
    return {
      slot,
      fileName: file.name,
      content: { kind, cultureList: parseCultureList(lines) },
    };
  return {
    slot,
    fileName: file.name,
    content: { kind, farmDataSheet: parseFarmDataSheet(lines) },
  };
}

export async function importFiles(
  files: File[],
): Promise<{ documents: ImportedDocument[]; problems: ImportProblem[] }> {
  const documents: ImportedDocument[] = [];
  const problems: ImportProblem[] = [];

  const geometryFiles: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const file of files) {
    if (/\.pdf$/i.test(file.name)) {
      try {
        const imported = await importPdf(file);
        if ("content" in imported) documents.push(imported);
        else problems.push(imported);
      } catch (error) {
        problems.push(toProblem(file.name, error));
      }
    } else if (/\.(zip|shp|dbf|prj|cpg|shx)$/i.test(file.name)) {
      geometryFiles.push({ name: file.name, bytes: await readFileBytes(file) });
    } else {
      problems.push({ fileName: file.name, code: "unsupportedFileType" });
    }
  }

  if (geometryFiles.length > 0) {
    const sourceNames = geometryFiles.map((file) => file.name).join(", ");
    try {
      const { imports, unknown } = readGeometryDatasets(
        readShapefiles(expandArchives(geometryFiles)),
      );
      for (const geometry of imports) {
        documents.push({
          slot: `geometry:${geometry.formatId}`,
          fileName: geometry.sourceName,
          content: { kind: "geometry", geometry },
        });
      }
      for (const name of unknown)
        problems.push({ fileName: name, code: "unknownGeometryFormat" });
      if (imports.length === 0 && unknown.length === 0)
        problems.push({ fileName: sourceNames, code: "incompleteShapefile" });
    } catch (error) {
      problems.push(toProblem(sourceNames, error));
    }
  }
  return { documents, problems };
}

// Puts the imported documents together for the calculation; null as long as no statement was added
export function buildCalculationInput(
  documents: ImportedDocument[],
): CalculationInput | null {
  let finalStatement: PaymentStatement | null = null;
  let mainStatement: PaymentStatement | null = null;
  let advancePayment: AdvancePayment | null = null;
  let slopeList: SlopeList | null = null;
  let cultureList: CultureList | null = null;
  const usageGeometries: UsageGeometry[] = [];
  const unitGeometries: UnitGeometry[] = [];
  for (const document of documents) {
    const content = document.content;
    if (content.kind === "finalStatement") finalStatement = content.statement;
    else if (content.kind === "mainStatement")
      mainStatement = content.statement;
    else if (content.kind === "advancePayment")
      advancePayment = content.advancePayment;
    else if (content.kind === "slopeList") slopeList = content.slopeList;
    else if (content.kind === "cultureList") cultureList = content.cultureList;
    else if (content.kind === "geometry" && content.geometry.kind === "usages")
      usageGeometries.push(...content.geometry.usages);
    else if (content.kind === "geometry" && content.geometry.kind === "units")
      unitGeometries.push(...content.geometry.units);
  }
  const statement = finalStatement ?? mainStatement;
  if (!statement) return null;
  return {
    statement,
    mainStatement: finalStatement ? mainStatement : null,
    advancePayment,
    slopeList,
    cultureList,
    usageGeometries,
    unitGeometries,
  };
}
