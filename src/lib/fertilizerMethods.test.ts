import { describe, expect, test } from "vitest";
import { FERTILIZER_METHODS, fertilizerMethodsFor } from "./fertilizerMethods";

describe("fertilizerMethodsFor", () => {
  test("offers every method for organic or unknown fertilizers", () => {
    expect(fertilizerMethodsFor("organic")).toEqual(FERTILIZER_METHODS);
    expect(fertilizerMethodsFor(undefined)).toEqual(FERTILIZER_METHODS);
  });

  test("hides slurry methods for mineral fertilizers", () => {
    expect(fertilizerMethodsFor("mineral")).toEqual(["spread", "spray", "other"]);
  });

  test("keeps an already selected slurry method for mineral fertilizers", () => {
    expect(fertilizerMethodsFor("mineral", ["drag_hose", ""])).toEqual([
      "spread",
      "spray",
      "drag_hose",
      "other",
    ]);
  });
});
