// A positioned text run as pdf.js delivers it. In the cantonal PDFs one run is one table cell.
export interface RawTextItem {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface TextItem {
  text: string;
  left: number;
  right: number;
}

export interface TextLine {
  page: number;
  // baseline in PDF units, measured from the bottom of the page
  y: number;
  items: TextItem[];
}

// Page footers (page number, address, barcodes) sit below this baseline on every ALG document
const FOOTER_BASELINE = 45;
const SAME_LINE_TOLERANCE = 1.5;

export function groupIntoLines(rawItems: RawTextItem[]): TextLine[] {
  const visibleItems = rawItems.filter(
    (item) => item.text.trim() !== "" && item.y > FOOTER_BASELINE,
  );
  visibleItems.sort(
    (first, second) =>
      first.page - second.page || second.y - first.y || first.x - second.x,
  );

  const lines: TextLine[] = [];
  for (const item of visibleItems) {
    const textItem: TextItem = {
      text: item.text.trim(),
      left: item.x,
      right: item.x + item.width,
    };
    const lastLine = lines[lines.length - 1];
    if (
      lastLine &&
      lastLine.page === item.page &&
      Math.abs(lastLine.y - item.y) <= SAME_LINE_TOLERANCE
    ) {
      lastLine.items.push(textItem);
    } else {
      lines.push({ page: item.page, y: item.y, items: [textItem] });
    }
  }
  for (const line of lines)
    line.items.sort((first, second) => first.left - second.left);
  return lines;
}

export function lineText(line: TextLine): string {
  return line.items.map((item) => item.text).join(" ");
}
