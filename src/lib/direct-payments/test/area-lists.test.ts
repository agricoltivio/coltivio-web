import { describe, expect, it } from "vitest";
import { parseCultureList } from "../parse/gr/culture-list";
import { parseSlopeList } from "../parse/gr/slope-list";
import { loadFixtureLines } from "./load-fixture";

describe("LAWIS area lists", () => {
  it("reads every usage of the slope list with its slope classes", () => {
    const slopeList = parseSlopeList(
      loadFixtureLines("flaechenverzeichnis-hang.json"),
    );
    expect(slopeList.year).toBe(2026);
    expect(slopeList.usages).toHaveLength(142);
    const totalArea = slopeList.usages.reduce(
      (sum, usage) => sum + usage.areaTotal,
      0,
    );
    expect(totalArea).toBeCloseTo(4871.97, 2);

    const multiParcelUsage = slopeList.usages.find(
      (usage) => usage.geoId === "7033345",
    );
    expect(multiParcelUsage?.landRegisterParcels).toEqual([
      "952",
      "956",
      "294",
      "299",
    ]);
    expect(multiParcelUsage?.managed).toEqual({
      below18: 1.11,
      from18to35: 25.26,
      from35to50: 39.42,
      above50: 24.24,
    });

    const unmanagedUnit = slopeList.usages.find(
      (usage) => usage.unitNumber === "9303.898.0",
    );
    expect(unmanagedUnit?.unmanaged).toEqual({
      below18: 0,
      from18to35: 0,
      from35to50: 11.34,
      above50: 7.41,
    });
    const wrappedGeoId = slopeList.usages.find(
      (usage) => usage.unitNumber === "9395.4920.0",
    );
    expect(wrappedGeoId?.geoId).toBe("ANU7480971");
    expect(wrappedGeoId?.usageName).toContain("Biodiversitätsförderfläche");

    // slope classes of managed meadows (pastures excluded) as used by the payment statement
    const slopeEligible = slopeList.usages.filter(
      (usage) => !["0616", "0617", "0898"].includes(usage.usageCode),
    );
    const sum = (key: "from18to35" | "from35to50" | "above50") =>
      Math.round(
        slopeEligible.reduce((total, usage) => total + usage.managed[key], 0) *
          100,
      ) / 100;
    expect([sum("from18to35"), sum("from35to50"), sum("above50")]).toEqual([
      855.21, 1122.6, 1622.55,
    ]);
  });

  it("reads usages, trees and contract periods of the culture list", () => {
    const cultureList = parseCultureList(
      loadFixtureLines("flaechenverzeichnis-kulturen.json"),
    );
    expect(cultureList.year).toBe(2026);
    const areaUsages = cultureList.usages.filter(
      (usage) => usage.areaTotal > 0,
    );
    expect(areaUsages).toHaveLength(142);
    const trees = cultureList.usages.filter(
      (usage) => usage.treeCount !== null,
    );
    expect(trees.reduce((sum, tree) => sum + (tree.treeCount ?? 0), 0)).toBe(
      45,
    );

    const contractUsage = cultureList.usages.find(
      (usage) => usage.geoId === "9636929461",
    );
    expect(contractUsage).toMatchObject({
      unitNumber: "9303.956.0",
      zoneCode: 53,
      usageCode: "0611",
      areaManaged: 38.52,
      cuttingDate: "15.07.",
      qualityLevelOne: { quantity: 38.52, endYear: 2028 },
      qualityLevelTwo: { quantity: 38.52, endYear: 2030 },
      network: { quantity: 38.52, endYear: 2030, codes: "9, Z1.2" },
    });
    const multiParcelUsage = cultureList.usages.find(
      (usage) => usage.geoId === "7033345",
    );
    expect(multiParcelUsage?.landRegisterParcels).toEqual([
      "952",
      "956",
      "294",
      "299",
    ]);
    expect(
      cultureList.usages.every((usage) => /^[A-Za-z0-9]+$/.test(usage.geoId)),
    ).toBe(true);
    const forest = cultureList.usages.find(
      (usage) => usage.usageCode === "0901",
    );
    expect(forest).toMatchObject({
      geoId: "566374",
      areaOutsideAgriculturalLand: 2460,
    });
    const unmanagedUnit = cultureList.usages.find(
      (usage) => usage.unitNumber === "9303.898.0",
    );
    expect(unmanagedUnit).toMatchObject({
      areaManaged: 0,
      areaUnmanaged: 18.75,
    });
  });
});
