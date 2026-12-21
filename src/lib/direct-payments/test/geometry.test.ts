import { describe, expect, it } from "vitest";
import { expandArchives } from "../geometry/archive";
import { readGeometryDatasets } from "../geometry/formats";
import { readShapefiles } from "../geometry/shapefile";
import { swissGridToWgs84 } from "../geometry/swiss-projection";
import { readFixture } from "./load-fixture";

describe("swiss projection", () => {
  it("converts LV95 and LV03 to WGS84 within a meter", () => {
    // reference point of swisstopo: Bern old observatory region
    const [longitude, latitude] = swissGridToWgs84(2_600_000, 1_200_000);
    expect(longitude).toBeCloseTo(7.438632, 4);
    expect(latitude).toBeCloseTo(46.951082, 4);
    expect(swissGridToWgs84(600_000, 200_000)).toEqual(
      swissGridToWgs84(2_600_000, 1_200_000),
    );
  });
});

describe("LAWIS geometry export", () => {
  it("reads usage areas and management units from the zips", () => {
    const files = expandArchives([
      {
        name: "betriebsansicht-kul.zip",
        bytes: readFixture("betriebsansicht-kul.zip"),
      },
      {
        name: "betriebsansicht-bwe.zip",
        bytes: readFixture("betriebsansicht-bwe.zip"),
      },
    ]);
    const { imports, unknown } = readGeometryDatasets(readShapefiles(files));
    expect(unknown).toEqual([]);
    const usageImport = imports.find((entry) => entry.kind === "usages");
    const unitImport = imports.find((entry) => entry.kind === "units");
    if (usageImport?.kind !== "usages" || unitImport?.kind !== "units")
      throw new Error("missing layers");
    expect(usageImport.usages).toHaveLength(142);
    expect(unitImport.units).toHaveLength(83);

    const motascia = usageImport.usages.find(
      (usage) => usage.geoId === "ANU7480436",
    );
    expect(motascia).toMatchObject({
      unitNumber: "9395.4047.0",
      usageCode: "0851",
      areaAres: 114.9,
      municipality: "Musterdorf B",
    });
    // the drawn polygon matches the declared area within a few percent
    expect((motascia?.areaSquareMeters ?? 0) / 100).toBeGreaterThan(
      114.9 * 0.95,
    );
    expect((motascia?.areaSquareMeters ?? 0) / 100).toBeLessThan(114.9 * 1.05);
    const [longitude, latitude] = motascia?.geometry
      .coordinates[0]?.[0]?.[0] ?? [0, 0];
    expect(longitude).toBeGreaterThan(9.3);
    expect(longitude).toBeLessThan(9.8);
    expect(latitude).toBeGreaterThan(46.6);
    expect(latitude).toBeLessThan(46.9);
  });
});
