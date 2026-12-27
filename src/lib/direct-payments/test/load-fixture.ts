import fs from "node:fs";
import path from "node:path";
import {
  groupIntoLines,
  type RawTextItem,
  type TextLine,
} from "../pdf/text-lines";

// Made-up documents: the text items of real cantonal PDFs with personal data replaced and amounts changed
const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");

export function readFixture(fileName: string): Uint8Array {
  return new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, fileName)));
}

export function loadFixtureLines(fileName: string): TextLine[] {
  const rawItems: RawTextItem[] = JSON.parse(
    fs.readFileSync(path.join(FIXTURES_DIR, fileName), "utf8"),
  );
  return groupIntoLines(rawItems);
}
