import { lineText, type TextItem, type TextLine } from "../../pdf/text-lines";
import { isSwissNumber, parseSwissNumber } from "../numbers";
import { DirectPaymentsError } from "../../errors";

// Main (October) and final (December) direct payment statement of the canton of Grisons (ALG).
// The statement is printed in the farm's correspondence language. Parsing therefore relies on layout (positions,
// number patterns, currency header lines) and keeps the printed labels; only a few lookups need DE/IT keywords.

export type StatementLanguage = "de" | "it";
export type StatementKind = "main" | "final";

export interface AmountLine {
  label: string;
  amount: number;
}

export interface SummarySection {
  title: string;
  items: AmountLine[];
  total: number | null;
  notes: string[];
}

export interface DetailRow {
  label: string;
  values: number[];
  // text cells beside the label, e.g. units like "Stck" or "lfm"
  units: string[];
  // all cells right of the label in printed order, numbers parsed
  cells: Array<number | string>;
  unitNumber: string | null;
  unitName: string | null;
  usageCode: string | null;
  zoneCode: number | null;
}

export interface DetailBlock {
  category: string;
  title: string;
  columnLabels: string[];
  rows: DetailRow[];
  total: number | null;
}

export interface FarmFact {
  label: string;
  value: string;
}

export interface PaymentStatement {
  kind: StatementKind;
  language: StatementLanguage;
  year: number | null;
  farmNumber: string | null;
  sections: SummarySection[];
  grandTotals: AmountLine[];
  totalPayments: number | null;
  alreadyPaid: number | null;
  currentPayment: number | null;
  facts: FarmFact[];
  detailBlocks: DetailBlock[];
}

// Amounts of single items end left of this x position, section and grand totals right of it
const ITEM_AMOUNT_MAX_RIGHT = 515;
// Labels start at the left margin, value and header cells further right
const LABEL_MAX_LEFT = 250;
const UNIT_HEADER = /^(\d{4}\.\d+\.\d)\s+(.*)$/;
const DETAILS_START = /Details der Abrechnung|Dettagli del conteggio/;
const FACTS_TITLE = /^(Angaben zum Betrieb|Dati relativi all'azienda)$/;
const TOTAL_LABEL = /^(Total|Totale)$/i;
const GRAND_TOTAL_LABEL = /^(Total|Totale|Bereits|Noch|Versament|Aktuell)/i;

function isCurrencyHeader(line: TextLine): boolean {
  return (
    line.items.length > 0 &&
    line.items.every((item) => /^fr\.$/i.test(item.text))
  );
}

// The grey section bars print the title and the currency column heads ("Fr.  Fr.") on the same baseline
function splitCurrencyHeader(line: TextLine): TextLine[] {
  const currencyItems = line.items.filter((item) => /^fr\.$/i.test(item.text));
  const otherItems = line.items.filter((item) => !/^fr\.$/i.test(item.text));
  if (
    currencyItems.length === 0 ||
    otherItems.length !== 1 ||
    (otherItems[0]?.left ?? 0) > LABEL_MAX_LEFT
  )
    return [line];
  return [
    { ...line, items: currencyItems },
    { ...line, items: otherItems },
  ];
}

function numericItems(line: TextLine): TextItem[] {
  return line.items.filter((item) => isSwissNumber(item.text));
}

// Joins the text runs of a label; pdf.js splits words at typographic apostrophes ("d" "’" "utilizzo")
function joinLabel(items: TextItem[]): string {
  return items
    .map((item) => item.text)
    .join(" ")
    .replace(/\s*’\s*/g, "’")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectStatementKind(lines: TextLine[]): StatementKind | null {
  const firstPageText = lines
    .filter((line) => line.page === 1)
    .map(lineText)
    .join("\n");
  if (
    /Schlussabrechnung Direktzahlungen|Conteggio finale pagamenti diretti/i.test(
      firstPageText,
    )
  )
    return "final";
  if (
    /Hauptabrechnung Direktzahlungen|Conteggio principale pagamenti diretti/i.test(
      firstPageText,
    )
  )
    return "main";
  return null;
}

export function parsePaymentStatement(
  documentLines: TextLine[],
): PaymentStatement {
  let lines = documentLines;
  const kind = detectStatementKind(lines);
  if (!kind) throw new DirectPaymentsError("statementNotRecognized");
  const allText = lines.map(lineText).join("\n");
  const language: StatementLanguage =
    /Dettagli del conteggio|Totale versamenti/.test(allText) ? "it" : "de";
  const yearMatch =
    /(?:Schlussabrechnung|Hauptabrechnung) Direktzahlungen (20\d{2})|pagamenti diretti (20\d{2})/i.exec(
      allText,
    );
  const farmNumberMatch = /(GR\d{4}\/\s*\d+\/\d+)/.exec(allText);

  // Drop margin marks (fold and sequence marks: single letters or digits at the left edge)
  lines = lines
    .map((line) => ({
      ...line,
      items: line.items.filter(
        (item) => !(item.left < 57 && item.text.length <= 2),
      ),
    }))
    .filter((line) => line.items.length > 0)
    .flatMap(splitCurrencyHeader);

  const summaryStart = lines.findIndex(isCurrencyHeader);
  const detailsStart = lines.findIndex((line) =>
    DETAILS_START.test(lineText(line)),
  );
  if (summaryStart < 0 || detailsStart < 0)
    throw new DirectPaymentsError("statementUnreadable");

  const { sections, grandTotals } = parseSummary(
    lines.slice(summaryStart, detailsStart),
  );
  const detailLines = lines.slice(detailsStart + 1);
  const facts = parseFacts(detailLines);
  const detailBlocks = parseDetailBlocks(detailLines);

  const findGrandTotal = (pattern: RegExp) =>
    grandTotals.find((line) => pattern.test(line.label)) ?? null;
  const totalPayments = findGrandTotal(
    /^(Total Zahlungen Bund und Kanton|Totale versamenti Confederazione e Cantone)/i,
  );
  const alreadyPaid = findGrandTotal(
    /^(Bereits erfolgte Zahlungen|Versamenti già effettuati)/i,
  );
  // the line after "already paid" is the amount of this payment, whatever its label
  const currentPayment = alreadyPaid
    ? (grandTotals[grandTotals.indexOf(alreadyPaid) + 1] ?? null)
    : null;

  return {
    kind,
    language,
    year: yearMatch ? Number(yearMatch[1] ?? yearMatch[2]) : null,
    farmNumber: farmNumberMatch?.[1]?.replace(/\s+/g, " ") ?? null,
    sections,
    grandTotals,
    totalPayments: totalPayments?.amount ?? null,
    alreadyPaid: alreadyPaid?.amount ?? null,
    currentPayment: currentPayment?.amount ?? null,
    facts,
    detailBlocks,
  };
}

function parseSummary(lines: TextLine[]): {
  sections: SummarySection[];
  grandTotals: AmountLine[];
} {
  const sections: SummarySection[] = [];
  const grandTotals: AmountLine[] = [];
  let openSection: SummarySection | null = null;
  let lastClosedSection: SummarySection | null = null;
  let previousWasCurrencyHeader = false;
  // An amount printed on its own line belongs to the title on the next line (e.g. "0.00" above "Contributo di transizione")
  let pendingAmount: number | null = null;

  for (const line of lines) {
    if (isCurrencyHeader(line)) {
      previousWasCurrencyHeader = true;
      continue;
    }
    const numbers = numericItems(line);
    const labelItems = line.items.filter((item) => !isSwissNumber(item.text));
    const label = joinLabel(labelItems);
    const lastNumber = numbers[numbers.length - 1];

    if (lastNumber && label === "") {
      pendingAmount = parseSwissNumber(lastNumber.text);
    } else if (lastNumber) {
      const amount = parseSwissNumber(lastNumber.text) ?? 0;
      if (openSection && /^(Total|Totale)\b/i.test(label)) {
        openSection.total = amount;
        lastClosedSection = openSection;
        openSection = null;
      } else if (openSection && lastNumber.right <= ITEM_AMOUNT_MAX_RIGHT) {
        openSection.items.push({ label, amount });
      } else if (GRAND_TOTAL_LABEL.test(label) || grandTotals.length > 0) {
        // after the grand total only totals follow (already paid, balance, clawback), never another section
        grandTotals.push({ label, amount });
      } else {
        // a section consisting of its title and amount only
        const section: SummarySection = {
          title: label,
          items: [],
          total: amount,
          notes: [],
        };
        sections.push(section);
        lastClosedSection = section;
      }
    } else if (label !== "") {
      if (pendingAmount !== null) {
        const section: SummarySection = {
          title: label,
          items: [],
          total: pendingAmount,
          notes: [],
        };
        sections.push(section);
        lastClosedSection = section;
        pendingAmount = null;
      } else if (
        !previousWasCurrencyHeader &&
        !openSection &&
        grandTotals.length > 0
      ) {
        // payment instructions below the grand totals
      } else if (previousWasCurrencyHeader || !lastClosedSection) {
        openSection = { title: label, items: [], total: null, notes: [] };
        sections.push(openSection);
      } else if (openSection) {
        const lastItem = openSection.items[openSection.items.length - 1];
        if (lastItem) lastItem.label = `${lastItem.label} ${label}`;
        else openSection.title = `${openSection.title} ${label}`;
      } else {
        lastClosedSection.notes.push(label);
      }
    }
    previousWasCurrencyHeader = false;
  }
  return { sections, grandTotals };
}

function parseFacts(lines: TextLine[]): FarmFact[] {
  const start = lines.findIndex(
    (line) =>
      line.items.length === 1 && FACTS_TITLE.test(line.items[0]?.text ?? ""),
  );
  if (start < 0) return [];
  const facts: FarmFact[] = [];
  let lastLeftFact: FarmFact | null = null;
  for (const line of lines.slice(start + 1)) {
    if (isCurrencyHeader(line)) break;
    const text = lineText(line);
    if (text.startsWith("*")) continue;
    // The facts are printed in two columns: label at the margin with value around x 250, label at x 320 with value at x 525
    const leftItems = line.items.filter((item) => item.left < 300);
    const rightItems = line.items.filter((item) => item.left >= 300);
    const leftLabel = leftItems.filter((item) => item.left < 200);
    const leftValue = leftItems.filter((item) => item.left >= 200);
    if (leftLabel.length > 0 && leftValue.length > 0) {
      lastLeftFact = {
        label: joinLabel(leftLabel),
        value: joinLabel(leftValue),
      };
      facts.push(lastLeftFact);
    } else if (
      leftLabel.length > 0 &&
      rightItems.length === 0 &&
      lastLeftFact
    ) {
      // label wraps onto the next line
      lastLeftFact.label = `${lastLeftFact.label} ${joinLabel(leftLabel)}`;
    }
    const rightLabel = rightItems.filter((item) => item.left < 470);
    const rightValue = rightItems.filter((item) => item.left >= 470);
    if (rightLabel.length > 0 && rightValue.length > 0) {
      facts.push({
        label: joinLabel(rightLabel),
        value: joinLabel(rightValue),
      });
    }
  }
  return facts;
}

function parseDetailBlocks(lines: TextLine[]): DetailBlock[] {
  const blocks: DetailBlock[] = [];
  let category = "";
  let block: DetailBlock | null = null;
  let blockClosed = true;
  let nextIsCategory = false;
  let unitNumber: string | null = null;
  let unitName: string | null = null;
  let inFacts = false;

  const startBlock = (title: string, columnLabels: string[]): DetailBlock => {
    const newBlock: DetailBlock = {
      category,
      title,
      columnLabels,
      rows: [],
      total: null,
    };
    blocks.push(newBlock);
    blockClosed = false;
    unitNumber = null;
    unitName = null;
    return newBlock;
  };

  for (const line of lines) {
    if (isCurrencyHeader(line)) {
      nextIsCategory = true;
      inFacts = false;
      continue;
    }
    const firstItem = line.items[0];
    if (!firstItem) continue;
    if (line.items.length === 1 && FACTS_TITLE.test(firstItem.text)) {
      inFacts = true;
      continue;
    }
    if (inFacts) continue;

    const numbers = numericItems(line);
    const labelItems = line.items.filter(
      (item) => !isSwissNumber(item.text) && item.left < LABEL_MAX_LEFT,
    );
    const otherTexts = line.items.filter(
      (item) => !isSwissNumber(item.text) && item.left >= LABEL_MAX_LEFT,
    );
    const label = joinLabel(labelItems);

    if (numbers.length === 0 && otherTexts.length === 0) {
      // a line with nothing but text at the margin
      if (nextIsCategory) {
        category = label;
        nextIsCategory = false;
        blockClosed = true;
        continue;
      }
      const unitMatch = UNIT_HEADER.exec(label);
      if (unitMatch && block && !blockClosed) {
        unitNumber = unitMatch[1] ?? null;
        unitName = unitMatch[2]?.trim() ?? null;
        continue;
      }
      const lastRow =
        block && !blockClosed ? block.rows[block.rows.length - 1] : undefined;
      if (block && !blockClosed && lastRow) {
        lastRow.label = `${lastRow.label} ${label}`;
        updateRowCodes(lastRow);
      } else if (block && !blockClosed) {
        block.title = block.title === "" ? label : `${block.title} ${label}`;
      } else {
        block = startBlock(label, []);
      }
      continue;
    }
    nextIsCategory = false;

    if (numbers.length === 0) {
      // column header line, with or without the block title in front
      const columnLabels = otherTexts.map((item) => item.text);
      if (
        block &&
        !blockClosed &&
        block.rows.length === 0 &&
        block.columnLabels.length === 0
      ) {
        block.columnLabels =
          label === "" ? columnLabels : [label, ...columnLabels];
      } else {
        block = startBlock(label, columnLabels);
      }
      continue;
    }

    const values = numbers.map((item) => parseSwissNumber(item.text) ?? 0);
    if (TOTAL_LABEL.test(label) && block && !blockClosed) {
      block.total = values[values.length - 1] ?? null;
      blockClosed = true;
      continue;
    }
    if (!block || blockClosed) block = startBlock("", []);
    const row: DetailRow = {
      label,
      values,
      units: otherTexts.map((item) => item.text),
      cells: line.items
        .filter((item) => item.left >= LABEL_MAX_LEFT)
        .map((item) => parseSwissNumber(item.text) ?? item.text),
      unitNumber,
      unitName,
      usageCode: null,
      zoneCode: null,
    };
    updateRowCodes(row);
    block.rows.push(row);
  }
  return blocks;
}

// Rows of the per-parcel blocks look like "611 Extensiv genutzte Wiesen (ohne Weiden) (53)"
function updateRowCodes(row: DetailRow) {
  if (!row.unitNumber) return;
  const codeMatch = /^(\d{3,4})\s/.exec(row.label);
  const zoneMatch = /\((\d{2})\)\s*$/.exec(row.label);
  row.usageCode = codeMatch?.[1]?.padStart(4, "0") ?? null;
  row.zoneCode = zoneMatch ? Number(zoneMatch[1]) : null;
}
