import { describe, expect, test } from "vitest";
import {
  FERTILIZER_METHODS,
  fertilizerMethodsFor,
  methodFitsFertilizer,
} from "./fertilizerMethods";

describe("fertilizerMethodsFor", () => {
  test("offers every method for organic or unknown fertilizers", () => {
    expect(fertilizerMethodsFor("organic")).toEqual(FERTILIZER_METHODS);
    expect(fertilizerMethodsFor(undefined)).toEqual(FERTILIZER_METHODS);
  });

  test("hides slurry methods for mineral fertilizers", () => {
    expect(fertilizerMethodsFor("mineral")).toEqual(["spread", "spray", "other"]);
    expect(fertilizerMethodsFor("mineral", "")).toEqual(["spread", "spray", "other"]);
  });

  test("keeps the current slurry method for mineral fertilizers", () => {
    expect(fertilizerMethodsFor("mineral", "trailing_hose")).toEqual([
      "spread",
      "spray",
      "trailing_hose",
      "other",
    ]);
  });
});

describe("methodFitsFertilizer", () => {
  test("rejects slurry methods on mineral fertilizers", () => {
    expect(methodFitsFertilizer("mineral", "trailing_hose")).toBe(false);
    expect(methodFitsFertilizer("mineral", "injection")).toBe(false);
  });

  test("accepts other combinations", () => {
    expect(methodFitsFertilizer("mineral", "spread")).toBe(true);
    expect(methodFitsFertilizer("organic", "trailing_shoe")).toBe(true);
    expect(methodFitsFertilizer(undefined, "splash_plate")).toBe(true);
  });
});
