// Sequential one-hue ramp in the Coltivio teal (light = little, dark = much); #2a5159 is the brand primary
const SEQUENTIAL_RAMP = [
  "#d7e9ec",
  "#aed0d6",
  "#84b3bc",
  "#5b8a91",
  "#3f6d75",
  "#2a5159",
  "#183238",
];
// Ordinal classes (e.g. contract end years) skip the lightest step so it still stands out from the map
const ORDINAL_RAMP = [
  "#aed0d6",
  "#84b3bc",
  "#5b8a91",
  "#3f6d75",
  "#2a5159",
  "#183238",
];
export const NO_DATA_COLOR = "#b8b8b8";

export interface ColorClass {
  color: string;
  // lower bound of the class (inclusive)
  from: number;
  to: number;
}

// Classes with round, evenly spaced bounds (e.g. 20, 30, 40, 50). The step is the round number (1, 2, 2.5 or 5
// times a power of ten) that gives the class count closest to the wanted one. The range runs from the 10th to the
// 90th percentile so a few extreme areas don't stretch the scale; values outside fall into the first or last class.
export function niceClasses(values: number[], classCount = 5): ColorClass[] {
  const sorted = values
    .filter((value) => Number.isFinite(value))
    .sort((first, second) => first - second);
  if (sorted.length === 0) return [];
  const low = sorted[Math.floor((sorted.length - 1) * 0.1)] ?? 0;
  const high = sorted[Math.ceil((sorted.length - 1) * 0.9)] ?? low;
  const span = high - low;
  let best = { step: 1, start: Math.floor(low), count: 1 };
  if (span > 0) {
    const magnitude = 10 ** Math.floor(Math.log10(span / classCount));
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const scale of [magnitude / 10, magnitude, magnitude * 10]) {
      for (const factor of [1, 2, 2.5, 5]) {
        const step = factor * scale;
        const start = Math.floor(low / step) * step;
        const count = Math.max(1, Math.ceil((high - start) / step));
        const distance = Math.abs(count - classCount);
        if (count <= classCount + 1 && distance < bestDistance) {
          bestDistance = distance;
          best = { step, start, count };
        }
      }
    }
  }
  // rounding keeps steps like 2.5 free of floating point noise
  const breaks = Array.from(
    { length: best.count },
    (_, index) => Math.round((best.start + index * best.step) * 1000) / 1000,
  );
  const ramp = pickColors(SEQUENTIAL_RAMP, breaks.length);
  const maximum = sorted[sorted.length - 1] ?? 0;
  return breaks.map((from, index) => ({
    color: ramp[index] ?? "#000",
    from,
    to: breaks[index + 1] ?? maximum,
  }));
}

export function ordinalClasses(values: number[]): ColorClass[] {
  const distinct = [...new Set(values)]
    .sort((first, second) => first - second)
    .slice(0, ORDINAL_RAMP.length);
  const ramp = pickColors(ORDINAL_RAMP, distinct.length);
  return distinct.map((value, index) => ({
    color: ramp[index] ?? "#000",
    from: value,
    to: value,
  }));
}

// spread the classes over the whole ramp so few classes still span light to dark
function pickColors(ramp: string[], count: number): string[] {
  if (count <= 1) return [ramp[Math.floor(ramp.length / 2)] ?? "#000"];
  return Array.from(
    { length: count },
    (_, index) =>
      ramp[Math.round((index * (ramp.length - 1)) / (count - 1))] ?? "#000",
  );
}

export function colorFor(value: number | null, classes: ColorClass[]): string {
  if (value === null) return NO_DATA_COLOR;
  let color = classes[0]?.color ?? NO_DATA_COLOR;
  for (const colorClass of classes)
    if (value >= colorClass.from) color = colorClass.color;
  return color;
}
