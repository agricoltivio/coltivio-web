import { describe, expect, it } from "vitest";
import { expandArchives } from "../geometry/archive";
import {
  readGeometryDatasets,
  type UnitGeometry,
  type UsageGeometry,
} from "../geometry/formats";
import { readShapefiles } from "../geometry/shapefile";
import { calculate } from "../model/calculate";
import { parseAdvancePayment } from "../parse/gr/advance-payment";
import { parseCultureList } from "../parse/gr/culture-list";
import { parseSlopeList } from "../parse/gr/slope-list";
import { parsePaymentStatement } from "../parse/gr/statement";
import { loadFixtureLines, readFixture } from "./load-fixture";

describe("allocation onto usage areas", () => {
  it("splits the final statement onto usages and reconciles with the official totals", () => {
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
    const usageGeometries: UsageGeometry[] = [];
    const unitGeometries: UnitGeometry[] = [];
    for (const entry of readGeometryDatasets(readShapefiles(files)).imports) {
      if (entry.kind === "usages") usageGeometries.push(...entry.usages);
      else unitGeometries.push(...entry.units);
    }

    const result = calculate({
      statement: parsePaymentStatement(loadFixtureLines("schlusszahlung.json")),
      mainStatement: parsePaymentStatement(
        loadFixtureLines("hauptzahlung.json"),
      ),
      advancePayment: parseAdvancePayment(loadFixtureLines("akonto.json")),
      slopeList: parseSlopeList(
        loadFixtureLines("flaechenverzeichnis-hang.json"),
      ),
      cultureList: parseCultureList(
        loadFixtureLines("flaechenverzeichnis-kulturen.json"),
      ),
      usageGeometries,
      unitGeometries,
    });

    for (const line of result.reconciliation) {
      expect(Math.abs(line.computed - line.official), line.key).toBeLessThan(
        0.3,
      );
    }
    expect(result.reconciliation).toHaveLength(10);
    expect(result.allocatedTotal).toBe(179008.95);
    expect(result.farmLevelTotal).toBe(39411.75);
    expect(result.allocatedTotal + result.farmLevelTotal).toBeCloseTo(
      218420.7,
      2,
    );
    expect(result.farmLevelPayments.map((payment) => payment.label)).toEqual([
      "Alpungsbeitrag",
      "Landschaftsqualitätsbeitrag",
      "Beitrag für Besonders Tierfreundliche Stallhaltung (BTS)",
      "Beitrag für Regelmässigen Auslauf im Freien (RAUS)",
      "Übergangsbeitrag",
      "Mitgliedbeiträge (manuell)",
      "Kontrollkosten (manuell)",
      "Kantonale Zahlungen",
    ]);
    expect(
      result.usages.filter((usage) => usage.matchedFromStatementOnly),
    ).toEqual([]);
    expect(result.units).toHaveLength(83);
    expect(result.units[0]?.unitNumber).toBe("9395.4047.0");
    expect(result.units[0]?.total).toBeCloseTo(8442.3, 1);
    expect(
      result.usages.filter((usage) => usage.geometry !== null),
    ).toHaveLength(142);
    expect(result.units.every((unit) => unit.geometry !== null)).toBe(true);
    expect(result.timeline).toEqual([
      { kind: "advance", amount: 100500 },
      { kind: "main", amount: 111271.8 },
      { kind: "final", amount: 6648.9 },
    ]);
    // the export is for 2027, the statement for 2026; nothing else to report
    expect(result.warnings).toEqual([
      {
        code: "geometryYearMismatch",
        exportYears: "2027",
        statementYear: 2026,
      },
    ]);
  });
});
