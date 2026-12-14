import { describe, expect, it } from "vitest";
import { periodContaining, selectablePeriods } from "./sponsorshipPeriods";

describe("periodContaining", () => {
  const juneStart = { startDate: "2026-06-01T00:00:00.000Z", endDate: null };

  it("runs from the start date to the day before the next anniversary", () => {
    expect(periodContaining(juneStart, "2027-01-01")).toEqual({ start: "2026-06-01", end: "2027-05-31" });
    expect(periodContaining(juneStart, "2027-06-01")).toEqual({ start: "2027-06-01", end: "2028-05-31" });
  });

  it("is cut off at the end date and null outside the sponsorship", () => {
    const ended = { startDate: "2026-06-01", endDate: "2027-09-15" };
    expect(periodContaining(ended, "2027-08-01")).toEqual({ start: "2027-06-01", end: "2027-09-15" });
    expect(periodContaining(ended, "2027-09-16")).toBeNull();
    expect(periodContaining(ended, "2026-05-31")).toBeNull();
  });

  it("falls on Feb 28 for a Feb 29 start in non-leap years", () => {
    const leapStart = { startDate: "2024-02-29", endDate: null };
    expect(periodContaining(leapStart, "2025-03-01")).toEqual({ start: "2025-02-28", end: "2026-02-27" });
  });
});

describe("selectablePeriods", () => {
  const sponsorship = { startDate: "2026-06-01", endDate: null };

  it("returns previous, current and next period around today", () => {
    expect(selectablePeriods(sponsorship, "2027-12-09")).toEqual({
      previous: { start: "2026-06-01", end: "2027-05-31" },
      current: { start: "2027-06-01", end: "2028-05-31" },
      next: { start: "2028-06-01", end: "2029-05-31" },
    });
  });

  it("uses the first period as current before the start", () => {
    expect(selectablePeriods(sponsorship, "2026-01-01")).toEqual({
      previous: null,
      current: { start: "2026-06-01", end: "2027-05-31" },
      next: { start: "2027-06-01", end: "2028-05-31" },
    });
  });

  it("uses the last period as current after the end", () => {
    const ended = { startDate: "2026-06-01", endDate: "2027-09-15" };
    expect(selectablePeriods(ended, "2028-01-01")).toEqual({
      previous: { start: "2026-06-01", end: "2027-05-31" },
      current: { start: "2027-06-01", end: "2027-09-15" },
      next: null,
    });
  });
});
