import type { FertilizerApplication, FertilizerType } from "@/api/types";

export type FertilizerMethod = NonNullable<FertilizerApplication["method"]>;

const SLURRY_METHODS: FertilizerMethod[] = [
  "drag_hose",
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

// Slurry techniques make no sense for mineral fertilizers. Saved or selected
// methods stay visible so editing never silently drops them.
export function fertilizerMethodsFor(
  fertilizerType: FertilizerType | undefined,
  keepMethods: (FertilizerMethod | "" | null | undefined)[] = [],
): FertilizerMethod[] {
  if (fertilizerType !== "mineral") return FERTILIZER_METHODS;
  return FERTILIZER_METHODS.filter(
    (method) => !SLURRY_METHODS.includes(method) || keepMethods.includes(method),
  );
}
