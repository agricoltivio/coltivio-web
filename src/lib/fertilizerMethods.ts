import type { FertilizerApplication, FertilizerType } from "@/api/types";

export type FertilizerMethod = NonNullable<FertilizerApplication["method"]>;

const SLURRY_METHODS: FertilizerMethod[] = [
  "trailing_hose",
  "trailing_shoe",
  "injection",
  "splash_plate",
];

export const FERTILIZER_METHODS: FertilizerMethod[] = [
  "spread",
  "spray",
  ...SLURRY_METHODS,
  "other",
];

// Slurry techniques make no sense for mineral fertilizers. The current method
// stays selectable so a saved value is never silently dropped on load.
export function fertilizerMethodsFor(
  fertilizerType: FertilizerType | undefined,
  currentMethod?: FertilizerMethod | "" | null,
): FertilizerMethod[] {
  if (fertilizerType !== "mineral") return FERTILIZER_METHODS;
  return FERTILIZER_METHODS.filter(
    (method) => !SLURRY_METHODS.includes(method) || method === currentMethod,
  );
}

// Checked when the user picks another fertilizer, so a slurry method is
// cleared instead of kept on a mineral fertilizer.
export function methodFitsFertilizer(
  fertilizerType: FertilizerType | undefined,
  method: FertilizerMethod,
): boolean {
  return !(fertilizerType === "mineral" && SLURRY_METHODS.includes(method));
}
