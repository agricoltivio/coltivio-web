import { describe, expect, it } from "vitest";
import { parseFarmDataSheet } from "../parse/gr/farm-data-sheet";
import { loadFixtureLines } from "./load-fixture";

describe("farm data sheet", () => {
  it("reads programs, livestock and key figures", () => {
    const sheet = parseFarmDataSheet(
      loadFixtureLines("betriebsdatenblatt.json"),
    );
    expect(sheet.year).toBe(2026);
    expect(sheet.applications).toHaveLength(26);
    expect(
      sheet.applications
        .filter((application) => application.requested)
        .map((application) => application.label),
    ).toEqual([
      "Kulturlandschaft",
      "Versorgungssicherheit",
      "Biodiversität",
      "Biolandbau",
      "Landschaftsqualität",
      "GMF",
      "Längere Nutzungsdauer von Kühen",
      "Übergangsbeitrag",
      "BTS",
      "RAUS",
    ]);

    expect(sheet.animals).toHaveLength(12);
    expect(sheet.animals.find((animal) => animal.code === "1461")).toEqual({
      code: "1461",
      name: "Milchziegen",
      source: "tvd",
      count: 23,
      livestockUnits: 2.451,
      summeringLivestockUnits: 2.0099,
    });
    expect(
      sheet.animals.find((animal) => animal.code === "1262"),
    ).toMatchObject({
      name: "Pferdegattung: weibliche und kastrierte männliche Tiere, über 900 Tage alt, Widerristhöhe bis 148 cm",
      count: 3,
      livestockUnits: 1.3281,
      summeringLivestockUnits: null,
    });
    expect(
      sheet.animals.find((animal) => animal.code === "1356"),
    ).toMatchObject({ count: null, livestockUnits: 0.0311 });
    expect(
      sheet.animals.find((animal) => animal.code === "1753"),
    ).toMatchObject({
      source: "selfDeclared",
      count: 7,
      livestockUnits: 0.06,
    });

    const figure = (label: string) =>
      sheet.keyFigures.find((keyFigure) => keyFigure.label === label)?.value;
    expect(figure("Ziegen")).toBe(5.5724);
    expect(figure("Ist GVE total")).toBe(7.4027);
    expect(figure("GVE / ha düngbare Fläche")).toBe(0.7231);
    expect(figure("MTB GMF (RGVE)")).toBe(3.436);
    expect(figure("Düngbare Fläche")).toBe(2010.6);
    expect(figure("standortgerechte Einzelbäume")).toBe(13);
    expect(
      sheet.keyFigures.some((keyFigure) => keyFigure.label.startsWith("0611")),
    ).toBe(false);
  });
});
