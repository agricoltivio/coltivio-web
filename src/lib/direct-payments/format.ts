const francsFormatter = new Intl.NumberFormat("de-CH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const wholeFrancsFormatter = new Intl.NumberFormat("de-CH", {
  maximumFractionDigits: 0,
});
const aresFormatter = new Intl.NumberFormat("de-CH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatFrancs(amount: number): string {
  return `Fr.\u00a0${francsFormatter.format(amount)}`;
}

export function formatWholeFrancs(amount: number): string {
  return `Fr.\u00a0${wholeFrancsFormatter.format(amount)}`;
}

// legend bounds: round numbers without trailing zeros (20, 22.5)
export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat("de-CH", { maximumFractionDigits: 2 }).format(
    value,
  );
}

export function formatAmount(amount: number): string {
  return francsFormatter.format(amount);
}

export function formatAres(area: number): string {
  return `${aresFormatter.format(area)} a`;
}

export function formatPerAre(amount: number): string {
  return `${francsFormatter.format(amount)} Fr./a`;
}

// Values of the statement tables: amounts and rates keep two decimals, factors like GVE up to four
export function formatNumber(value: number): string {
  return new Intl.NumberFormat("de-CH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

// livestock units (GVE) are printed with four decimals in all cantonal documents
export function formatLivestockUnits(value: number): string {
  return new Intl.NumberFormat("de-CH", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value);
}

// "9999.1080.0" (municipality, parcel, suffix) → "1080"; a non-zero suffix stays ("9999.1064.1" → "1064.1")
export function shortUnitNumber(unitNumber: string): string {
  const parts = unitNumber.split(".");
  if (parts.length !== 3) return unitNumber;
  const [, parcel, suffix] = parts;
  return suffix === "0" ? (parcel ?? unitNumber) : `${parcel}.${suffix}`;
}
