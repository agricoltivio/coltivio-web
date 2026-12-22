import { lineText, type TextItem, type TextLine } from "../../pdf/text-lines";
import { isSwissNumber, parseSwissNumber } from "../numbers";

// "Betriebsdatenblatt" of the ALG Grisons: registered programs, livestock (TVD and self declared) and key figures

export interface AnimalStock {
  code: string;
  name: string;
  source: "tvd" | "selfDeclared";
  // head count on 1 January
  count: number | null;
  // livestock units (GVE), average of the previous year, after cantonal corrections
  livestockUnits: number | null;
  // livestock units spent on summer pastures in Switzerland
  summeringLivestockUnits: number | null;
}

export interface ProgramApplication {
  label: string;
  requested: boolean;
}

export interface KeyFigure {
  section: string;
  label: string;
  value: number;
}

export interface FarmDataSheet {
  year: number | null;
  applications: ProgramApplication[];
  animals: AnimalStock[];
  keyFigures: KeyFigure[];
}

const ANIMAL_ROW = /^(\d{4})\s+-\s+(.+)$/;
const LABEL_MAX_LEFT = 160;

interface Column {
  key: "count" | "livestockUnits" | "summeringLivestockUnits" | "ignored";
  right: number;
}

function assignNumbers(
  items: TextItem[],
  columns: Column[],
): Map<Column["key"], number> {
  const values = new Map<Column["key"], number>();
  for (const item of items) {
    const value = parseSwissNumber(item.text);
    if (value === null || item.left < LABEL_MAX_LEFT) continue;
    let best: Column | null = null;
    for (const column of columns) {
      if (
        !best ||
        Math.abs(column.right - item.right) < Math.abs(best.right - item.right)
      )
        best = column;
    }
    if (best && Math.abs(best.right - item.right) < 14)
      values.set(best.key, value);
  }
  return values;
}

// Reads one animal table: rows "1461 - Milchziegen" with numbers, names may wrap onto the next lines
function readAnimalTable(
  lines: TextLine[],
  columns: Column[],
  source: AnimalStock["source"],
): AnimalStock[] {
  const animals: AnimalStock[] = [];
  let current: AnimalStock | null = null;
  for (const line of lines) {
    const first = line.items[0];
    if (!first) continue;
    const rowMatch =
      first.left < LABEL_MAX_LEFT ? ANIMAL_ROW.exec(first.text) : null;
    if (rowMatch) {
      const values = assignNumbers(line.items.slice(1), columns);
      current = {
        code: rowMatch[1] ?? "",
        name: (rowMatch[2] ?? "").trim(),
        source,
        count: values.get("count") ?? null,
        livestockUnits: values.get("livestockUnits") ?? null,
        summeringLivestockUnits: values.get("summeringLivestockUnits") ?? null,
      };
      animals.push(current);
    } else if (
      current &&
      line.items.length === 1 &&
      first.left < LABEL_MAX_LEFT &&
      !isSwissNumber(first.text)
    ) {
      current.name = `${current.name} ${first.text}`;
    } else {
      current = null;
    }
  }
  return animals;
}

function headerRight(
  lines: TextLine[],
  text: string,
  occurrence = 0,
): number | null {
  const matches = lines.flatMap((line) =>
    line.items.filter((item) => item.text === text),
  );
  return matches[occurrence]?.right ?? null;
}

export function parseFarmDataSheet(lines: TextLine[]): FarmDataSheet {
  const titleLine = lines.find((line) =>
    /^Betriebsdaten 20\d{2}$/.test(lineText(line)),
  );
  const year = titleLine ? Number(lineText(titleLine).slice(-4)) : null;

  // Registered programs: label and "Ja"/"Nein" until the livestock part starts
  const applications: ProgramApplication[] = [];
  const applicationsStart = lines.findIndex(
    (line) => lineText(line) === "Beitragsgesuche",
  );
  if (applicationsStart >= 0) {
    for (const line of lines.slice(applicationsStart + 1)) {
      const answer = line.items[line.items.length - 1];
      if (
        line.items.length !== 2 ||
        !answer ||
        (answer.text !== "Ja" && answer.text !== "Nein")
      )
        break;
      applications.push({
        label: line.items[0]?.text ?? "",
        requested: answer.text === "Ja",
      });
    }
  }

  const selfStart = lines.findIndex(
    (line) => lineText(line) === "Tiere Selbstdeklaration",
  );
  const tvdStart = lines.findIndex((line) => lineText(line) === "Tiere TVD");
  const totalsStart = lines.findIndex((line) =>
    lineText(line).startsWith("Total GVE"),
  );

  const animals: AnimalStock[] = [];
  if (selfStart >= 0) {
    const tableLines = lines.slice(
      selfStart + 1,
      tvdStart >= 0 ? tvdStart : undefined,
    );
    const columns: Column[] = [];
    const countRight = headerRight(tableLines, "[Stk.]");
    const unitsRight = headerRight(tableLines, "[GVE] Betrieb");
    if (countRight !== null) columns.push({ key: "count", right: countRight });
    if (unitsRight !== null)
      columns.push({ key: "livestockUnits", right: unitsRight });
    const januaryUnits = headerRight(tableLines, "[GVE]");
    const averageCount = headerRight(tableLines, "[Stk.] Betrieb");
    if (januaryUnits !== null)
      columns.push({ key: "ignored", right: januaryUnits });
    if (averageCount !== null)
      columns.push({ key: "ignored", right: averageCount });
    animals.push(...readAnimalTable(tableLines, columns, "selfDeclared"));
  }
  if (tvdStart >= 0) {
    const tableLines = lines.slice(
      tvdStart + 1,
      totalsStart >= 0 ? totalsStart : undefined,
    );
    const columns: Column[] = [];
    const countRight = headerRight(tableLines, "Jan [Stk.]");
    const correctedRight = headerRight(tableLines, "Betrieb-Korr.");
    const summeringRight = headerRight(tableLines, "[GVE]");
    const averageRight = headerRight(tableLines, "Betrieb");
    const correctionRight = headerRight(tableLines, "Korr. KT GVE");
    if (countRight !== null) columns.push({ key: "count", right: countRight });
    if (correctedRight !== null)
      columns.push({ key: "livestockUnits", right: correctedRight });
    if (summeringRight !== null)
      columns.push({ key: "summeringLivestockUnits", right: summeringRight });
    if (averageRight !== null)
      columns.push({ key: "ignored", right: averageRight });
    if (correctionRight !== null)
      columns.push({ key: "ignored", right: correctionRight });
    animals.push(...readAnimalTable(tableLines, columns, "tvd"));
  }

  // Key figures: sections with label/value pairs ("Rinder 0.0000 Ziegen 5.5724 ..."); the area table is skipped
  const keyFigures: KeyFigure[] = [];
  if (totalsStart >= 0) {
    let section = "";
    let inAreaTable = false;
    // labels of the previous line by position, to join labels that wrap ("standortgerechte" / "Einzelbäume")
    let previousLabels: Array<{ left: number; figure: KeyFigure }> = [];
    for (const line of lines.slice(totalsStart)) {
      const first = line.items[0];
      if (!first) continue;
      const hasNumbers = line.items.some((item) => isSwissNumber(item.text));
      if (
        !hasNumbers &&
        line.items.length === 1 &&
        first.left < LABEL_MAX_LEFT
      ) {
        // the area table (already read from the area lists) runs from "Flächen iLN" to "Bäume"
        if (first.text === "Flächen iLN") inAreaTable = true;
        else if (first.text === "Bäume") inAreaTable = false;
        if (!inAreaTable) section = first.text;
        previousLabels = [];
        continue;
      }
      if (inAreaTable) continue;
      if (!hasNumbers) {
        for (const item of line.items) {
          const wrapped = previousLabels.find(
            (label) => Math.abs(label.left - item.left) < 4,
          );
          if (wrapped)
            wrapped.figure.label = `${wrapped.figure.label} ${item.text}`;
        }
        continue;
      }
      const labels: Array<{ left: number; figure: KeyFigure }> = [];
      line.items.forEach((item, index) => {
        const next = line.items[index + 1];
        if (isSwissNumber(item.text) || !next) return;
        const value = parseSwissNumber(next.text);
        if (value === null) return;
        const figure: KeyFigure = { section, label: item.text, value };
        keyFigures.push(figure);
        labels.push({ left: item.left, figure });
      });
      previousLabels = labels;
    }
  }

  return { year, applications, animals, keyFigures };
}
