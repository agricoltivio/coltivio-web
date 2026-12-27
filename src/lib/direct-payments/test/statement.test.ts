import { describe, expect, it } from "vitest";
import { parsePaymentStatement } from "../parse/gr/statement";
import { loadFixtureLines } from "./load-fixture";

describe("payment statement", () => {
  it("reads the German final statement", () => {
    const statement = parsePaymentStatement(
      loadFixtureLines("schlusszahlung.json"),
    );
    expect(statement).toMatchObject({
      kind: "final",
      language: "de",
      year: 2026,
      farmNumber: "GR9999/ 1/001",
    });
    expect(statement.totalPayments).toBe(218420.7);
    expect(statement.alreadyPaid).toBe(211771.8);
    expect(statement.currentPayment).toBe(6648.9);

    expect(
      statement.sections.map((section) => [section.title, section.total]),
    ).toEqual([
      ["Kulturlandschaftsbeiträge", 68916],
      ["Versorgungssicherheitsbeiträge", 45994.5],
      ["Biodiversitätsbeiträge", 55492.35],
      ["Landschaftsqualitätsbeiträge", 21877.5],
      ["Produktionssystembeiträge", 23148.3],
      ["Einzelkulturbeiträge", 0],
      ["Übergangsbeitrag", 4073.1],
      ["Getreidezulage", 0],
      ["Korrekturen und Kürzungen Bundesprogramme (DZV + EKBV + GZ + IN)", 0],
      ["Kantonale Programme", 0],
      ["Kant. Programme / Verrechnungen / Korrekturen", -1081.05],
    ]);
    const productionSystems = statement.sections[4];
    expect(productionSystems?.items).toHaveLength(10);
    expect(productionSystems?.items[8]?.label).toContain("(Weidebeitrag)");
    for (const section of statement.sections) {
      const itemSum = section.items.reduce((sum, item) => sum + item.amount, 0);
      if (section.items.length > 0)
        expect(itemSum).toBeCloseTo(section.total ?? 0, 2);
    }

    expect(statement.facts).toContainEqual({
      label: "Landwirtschaftliche Nutzfläche",
      value: "4'920.63 a",
    });
    expect(statement.facts).toContainEqual({ label: "ÖLN", value: "erfüllt" });

    const blockTotals = new Map(
      statement.detailBlocks.map((block) => [block.title, block.total]),
    );
    expect(blockTotals.get("Offenhaltungsbeitrag")).toBe(18680.7);
    expect(
      blockTotals.get(
        "Hangbeitrag (ohne Dauerweiden, Reben, Hecken/Feldgehölze)",
      ),
    ).toBe(27590.1);
    expect(blockTotals.get("Alpungsbeitrag")).toBe(10356.6);
    expect(blockTotals.get("Qualitätsbeitrag Stufe I")).toBe(10364.1);
    expect(blockTotals.get("Qualitätsbeitrag Stufe II")).toBe(27294.3);
    expect(blockTotals.get("Beitrag Vernetzung")).toBe(17833.95);

    for (const block of statement.detailBlocks) {
      if (block.total === null || block.rows.length === 0) continue;
      const rowSum = block.rows.reduce(
        (sum, row) => sum + (row.values[row.values.length - 1] ?? 0),
        0,
      );
      expect(rowSum, block.title).toBeCloseTo(block.total, 1);
    }

    const network = statement.detailBlocks.find(
      (block) => block.title === "Beitrag Vernetzung",
    );
    const tree = network?.rows.find((row) => row.usageCode === "0924");
    expect(tree).toMatchObject({
      unitNumber: "9303.891.0",
      zoneCode: 53,
      values: [3, 5, 15],
    });
    expect(
      network?.rows.every(
        (row) =>
          row.unitNumber !== null &&
          row.usageCode !== null &&
          row.zoneCode !== null,
      ),
    ).toBe(true);
  });

  it("reads the Italian main statement", () => {
    const statement = parsePaymentStatement(
      loadFixtureLines("hauptzahlung.json"),
    );
    expect(statement).toMatchObject({
      kind: "main",
      language: "it",
      year: 2026,
    });
    expect([
      statement.totalPayments,
      statement.alreadyPaid,
      statement.currentPayment,
    ]).toEqual([211771.8, 100500, 111271.8]);
    expect(
      statement.sections.find(
        (section) => section.title === "Contributo di transizione",
      )?.total,
    ).toBe(0);
    const blockTotals = new Map(
      statement.detailBlocks.map((block) => [block.title, block.total]),
    );
    expect(blockTotals.get("Contributo per il livello qualitativo II")).toBe(
      27294.3,
    );
    expect(blockTotals.get("Contributo per l'interconnessione")).toBe(17833.95);
    for (const block of statement.detailBlocks) {
      if (block.total === null || block.rows.length === 0) continue;
      const rowSum = block.rows.reduce(
        (sum, row) => sum + (row.values[row.values.length - 1] ?? 0),
        0,
      );
      expect(rowSum, block.title).toBeCloseTo(block.total, 1);
    }
  });
});
