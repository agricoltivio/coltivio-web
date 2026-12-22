import { describe, expect, it } from "vitest";
import { expandArchives } from "../geometry/archive";
import { readGeometryDatasets } from "../geometry/formats";
import { readDbf, readShapefiles, readShp } from "../geometry/shapefile";
import { DirectPaymentsError } from "../errors";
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

    const sampleUsage = usageImport.usages.find(
      (usage) => usage.geoId === "ANU7480436",
    );
    expect(sampleUsage).toMatchObject({
      unitNumber: "9395.4047.0",
      usageCode: "0851",
      areaAres: 114.9,
      municipality: "Musterdorf B",
    });
    // the drawn polygon matches the declared area within a few percent
    expect((sampleUsage?.areaSquareMeters ?? 0) / 100).toBeGreaterThan(
      114.9 * 0.95,
    );
    expect((sampleUsage?.areaSquareMeters ?? 0) / 100).toBeLessThan(
      114.9 * 1.05,
    );
    const [longitude, latitude] = sampleUsage?.geometry
      .coordinates[0]?.[0]?.[0] ?? [0, 0];
    expect(longitude).toBeGreaterThan(9.3);
    expect(longitude).toBeLessThan(9.8);
    expect(latitude).toBeGreaterThan(46.6);
    expect(latitude).toBeLessThan(46.9);
  });
});

describe("broken shapefiles", () => {
  function shpHeader(totalBytes: number): Uint8Array {
    const bytes = new Uint8Array(totalBytes);
    const view = new DataView(bytes.buffer);
    view.setInt32(0, 9994, false);
    view.setInt32(24, totalBytes / 2, false);
    return bytes;
  }

  it("rejects a file shorter than the header", () => {
    expect(() => readShp(new Uint8Array(40))).toThrow(DirectPaymentsError);
  });

  it("rejects a negative record length instead of looping forever", () => {
    const bytes = shpHeader(112);
    const view = new DataView(bytes.buffer);
    view.setInt32(100, 1, false);
    view.setInt32(104, -4, false);
    expect(() => readShp(bytes)).toThrow(DirectPaymentsError);
  });

  it("rejects a polygon claiming more points than the record holds", () => {
    const bytes = shpHeader(100 + 8 + 128);
    const view = new DataView(bytes.buffer);
    view.setInt32(100, 1, false);
    view.setInt32(104, 64, false);
    view.setInt32(108, 5, true);
    view.setInt32(108 + 36, 1, true);
    view.setInt32(108 + 40, 5000, true);
    expect(() => readShp(bytes)).toThrow(DirectPaymentsError);
  });

  it("rejects a dbf claiming more records than the file holds", () => {
    const bytes = new Uint8Array(64);
    const view = new DataView(bytes.buffer);
    view.setUint32(4, 50_000_000, true);
    view.setUint16(8, 33, true);
    view.setUint16(10, 1, true);
    bytes[32] = 0x0d;
    expect(() => readDbf(bytes, null)).toThrow(DirectPaymentsError);
  });
});
