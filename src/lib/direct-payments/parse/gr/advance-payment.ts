import { lineText, type TextLine } from "../../pdf/text-lines";
import { parseSwissNumber } from "../numbers";
import { DirectPaymentsError } from "../../errors";

export interface AdvancePayment {
  year: number | null;
  amount: number;
}

export function parseAdvancePayment(lines: TextLine[]): AdvancePayment {
  for (const line of lines) {
    const match =
      /(?:^|\s)(?:Akontozahlung|Acconto)\s+(20\d{2})\s+Fr\.\s*([\d'’.]+)$/i.exec(
        lineText(line),
      );
    if (!match) continue;
    const amount = parseSwissNumber(match[2] ?? "");
    if (amount !== null) return { year: Number(match[1]), amount };
  }
  throw new DirectPaymentsError("advancePaymentUnreadable");
}
