import { lineText, type TextLine } from "../pdf/text-lines";

// The documents a farm receives from the canton (ALG Graubünden). Detection looks at the title on the first page.
export type PdfDocumentKind =
  | "finalStatement"
  | "mainStatement"
  | "advancePayment"
  | "slopeList"
  | "cultureList"
  | "farmDataSheet";

export function detectPdfKind(lines: TextLine[]): PdfDocumentKind | null {
  const firstPage = lines
    .filter((line) => line.page === 1)
    .slice(0, 40)
    .map(lineText)
    .join("\n");
  if (/Flächenverzeichnis: Hang- und Steillagen/.test(firstPage))
    return "slopeList";
  if (/Flächenverzeichnis: Kulturen/.test(firstPage)) return "cultureList";
  if (
    /Schlussabrechnung Direktzahlungen|Conteggio finale pagamenti diretti/i.test(
      firstPage,
    )
  )
    return "finalStatement";
  if (
    /Hauptabrechnung Direktzahlungen|Conteggio principale pagamenti diretti/i.test(
      firstPage,
    )
  )
    return "mainStatement";
  if (/^(Akontozahlung|Acconto) 20\d{2}$/im.test(firstPage))
    return "advancePayment";
  if (/^Betriebsdaten 20\d{2}$/m.test(firstPage)) return "farmDataSheet";
  return null;
}
