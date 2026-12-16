import { describe, expect, test } from "vitest";
import { applySowingToRotations, type SowingForRotation, type SowingPlanEntry } from "./applySowing";

// Dates as the plan store holds them: API date strings read with new Date (UTC midnight)
const day = (isoDate: string) => new Date(isoDate);
const iso = (date: Date) => date.toISOString().slice(0, 10);

function sowing(date: string, cropId = "wheat"): SowingForRotation {
  return { cropId, date: day(date), usage: 513, sowingDate: day(date) };
}

function rotation(
  entryId: string,
  cropId: string,
  fromDate: string,
  toDate: string,
  recurrence?: SowingPlanEntry["recurrence"],
): SowingPlanEntry {
  return {
    entryId,
    cropId,
    fromDate: day(fromDate),
    toDate: day(toDate),
    usage: 611,
    recurrence,
    isNew: false,
  };
}

let idCounter = 0;
const createEntryId = () => `new-${++idCounter}`;

function summary(rotations: SowingPlanEntry[] | null) {
  return rotations?.map((entry) => ({
    cropId: entry.cropId,
    from: iso(entry.fromDate),
    to: iso(entry.toDate),
    until: entry.recurrence?.until
      ? iso(entry.recurrence.until)
      : entry.recurrence
        ? "none"
        : undefined,
  }));
}

describe("applySowingToRotations", () => {
  test("ends the active rotation the day before and adds the sown crop until the end of the year", () => {
    const result = applySowingToRotations(
      [rotation("a", "meadow", "2026-01-01", "2026-12-31")],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      {
        cropId: "meadow",
        from: "2026-01-01",
        to: "2026-05-09",
        until: undefined,
      },
      {
        cropId: "wheat",
        from: "2026-05-10",
        to: "2026-12-31",
        until: undefined,
      },
    ]);
    expect(result?.[1].usage).toBe(513);
  });

  test("a yearly repeat stops before the sowing year, that year's part becomes its own rotation", () => {
    const result = applySowingToRotations(
      [rotation("a", "meadow", "2024-01-01", "2024-12-31", { interval: 1 })],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      {
        cropId: "meadow",
        from: "2024-01-01",
        to: "2024-12-31",
        until: "2025-12-31",
      },
      {
        cropId: "meadow",
        from: "2026-01-01",
        to: "2026-05-09",
        until: undefined,
      },
      {
        cropId: "wheat",
        from: "2026-05-10",
        to: "2026-12-31",
        until: undefined,
      },
    ]);
  });

  test("ends before the next planned rotation", () => {
    const result = applySowingToRotations(
      [
        rotation("a", "meadow", "2026-01-01", "2026-06-30"),
        rotation("b", "rape", "2026-09-01", "2027-07-15"),
      ],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(summary(result)?.at(-1)).toEqual({
      cropId: "wheat",
      from: "2026-05-10",
      to: "2026-08-31",
      until: undefined,
    });
  });

  test("replaces a rotation sown on its first day completely", () => {
    const result = applySowingToRotations(
      [rotation("a", "meadow", "2026-05-10", "2026-12-31")],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      {
        cropId: "wheat",
        from: "2026-05-10",
        to: "2026-12-31",
        until: undefined,
      },
    ]);
  });

  test("adds the crop on a plot without rotations", () => {
    const result = applySowingToRotations(
      [],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      {
        cropId: "wheat",
        from: "2026-05-10",
        to: "2026-12-31",
        until: undefined,
      },
    ]);
  });

  test("changes nothing when the sown crop already grows there", () => {
    const result = applySowingToRotations(
      [rotation("a", "wheat", "2025-10-01", "2026-07-31")],
      sowing("2026-05-10"),
      createEntryId,
    );
    expect(result).toBeNull();
  });
  test("finds the active repeat on its last day across a leap day", () => {
    // 305 days including 29.02.2024: the 2025 repeat lasts until 01.08.2026
    const result = applySowingToRotations(
      [rotation("a", "meadow", "2023-10-01", "2024-07-31", { interval: 1 })],
      sowing("2026-08-01"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      { cropId: "meadow", from: "2023-10-01", to: "2024-07-31", until: "2025-09-30" },
      { cropId: "meadow", from: "2025-10-01", to: "2026-07-31", until: undefined },
      { cropId: "wheat", from: "2026-08-01", to: "2026-12-31", until: undefined },
    ]);
  });

  test("finds the active repeat on its last day across a daylight saving change", () => {
    const result = applySowingToRotations(
      [rotation("a", "meadow", "2025-01-01", "2025-03-30", { interval: 1 })],
      sowing("2026-03-30"),
      createEntryId,
    );
    expect(summary(result)).toEqual([
      { cropId: "meadow", from: "2025-01-01", to: "2025-03-30", until: "2025-12-31" },
      { cropId: "meadow", from: "2026-01-01", to: "2026-03-29", until: undefined },
      { cropId: "wheat", from: "2026-03-30", to: "2026-12-31", until: undefined },
    ]);
  });
});
