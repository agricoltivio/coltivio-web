// Classification of the federal usage codes (LNF-Codes) as far as the area based direct payments need it.
// Unknown codes fall back to "not permanent grassland"; the reconciliation view then shows a difference.

// Permanent grassland (Dauergrünfläche): supply security, production difficulty and GMF contributions
const PERMANENT_GRASSLAND = new Set([
  "0611",
  "0612",
  "0613",
  "0616",
  "0617",
  "0618",
  "0622",
  "0623",
  "0625",
  "0631",
  "0632",
  "0634",
  "0635",
  "0694",
  "0697",
  "0698",
]);

// Grassland managed as biodiversity area under DZV Art. 55 (a, b, c, d, g): reduced base contribution.
// Region specific biodiversity areas (0694, 0697, 0698) get the full base contribution.
const BIODIVERSITY_GRASSLAND_REDUCED_BASE = new Set([
  "0611",
  "0612",
  "0617",
  "0618",
  "0634",
]);

// Permanent pastures get no slope contribution ("ohne Dauerweiden")
const PASTURES = new Set(["0616", "0617", "0618", "0625", "0697"]);

// Areas inside the agricultural land that carry no contribution at all
const NOT_ELIGIBLE = new Set(["0898"]);

// Point objects (trees) laid over real usage areas
const TREE_CODES = /^09(2[1-8])$/;

export function isPermanentGrassland(usageCode: string): boolean {
  return PERMANENT_GRASSLAND.has(usageCode);
}

export function hasReducedBaseContribution(usageCode: string): boolean {
  return BIODIVERSITY_GRASSLAND_REDUCED_BASE.has(usageCode);
}

export function isPasture(usageCode: string): boolean {
  return PASTURES.has(usageCode);
}

export function isEligibleArea(usageCode: string): boolean {
  return !NOT_ELIGIBLE.has(usageCode) && !isTree(usageCode);
}

export function isTree(usageCode: string): boolean {
  return TREE_CODES.test(usageCode);
}

// "Bergzone III", "Zona di montagna IV", "Dauergrünfläche mit BFF (Bergzone III)", "Talzone", ...
export function zoneCodeFromLabel(label: string): number | null {
  const mountainMatch = /(?:Bergzone|montagna)\s+(IV|III|II|I)\b/i.exec(label);
  if (mountainMatch) {
    const roman: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
    return 50 + (roman[(mountainMatch[1] ?? "").toUpperCase()] ?? 0);
  }
  if (/Hügelzone|collinare/i.test(label)) return 41;
  if (/Talzone|pianura/i.test(label)) return 31;
  return null;
}
