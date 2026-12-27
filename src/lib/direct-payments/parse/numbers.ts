// Swiss number format as printed by the canton: 1'234.56, sometimes with a typographic apostrophe, minus for deductions
const SWISS_NUMBER = /^-?\d{1,3}(?:['’]\d{3})*(?:\.\d+)?$|^-?\d+(?:\.\d+)?$/;

export function isSwissNumber(text: string): boolean {
  return SWISS_NUMBER.test(text.trim());
}

export function parseSwissNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!SWISS_NUMBER.test(trimmed)) return null;
  return Number(trimmed.replace(/['’]/g, ""));
}

export function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}
