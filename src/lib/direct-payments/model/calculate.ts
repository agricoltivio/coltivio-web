import type { MultiPolygonGeometry } from "../geometry/geojson";
import type { UnitGeometry, UsageGeometry } from "../geometry/formats";
import type { AdvancePayment } from "../parse/gr/advance-payment";
import type { CultureList, CultureListUsage } from "../parse/gr/culture-list";
import type {
  SlopeAreas,
  SlopeList,
  SlopeListUsage,
} from "../parse/gr/slope-list";
import type {
  DetailBlock,
  DetailRow,
  PaymentStatement,
} from "../parse/gr/statement";
import { roundToCents } from "../parse/numbers";
import {
  hasReducedBaseContribution,
  isEligibleArea,
  isPasture,
  isPermanentGrassland,
  isTree,
  zoneCodeFromLabel,
} from "./usage-codes";

export type ContributionKey =
  | "openLandscape"
  | "slope"
  | "steepSlope"
  | "base"
  | "productionDifficulty"
  | "organic"
  | "grasslandProduction"
  | "qualityLevelOne"
  | "qualityLevelTwo"
  | "network";

export type ContributionGroup =
  | "culturalLandscape"
  | "supplySecurity"
  | "biodiversity"
  | "productionSystems";

// Labels are translated in the UI (directPayments.contributions.<key>, directPayments.groups.<group>)
export interface ContributionDefinition {
  key: ContributionKey;
  group: ContributionGroup;
  // label of the item in the statement summary (DE / IT)
  summaryPattern: RegExp;
  // title of the detail block (DE / IT)
  blockPattern: RegExp;
}

export const CONTRIBUTIONS: ContributionDefinition[] = [
  {
    key: "openLandscape",
    group: "culturalLandscape",
    summaryPattern:
      /^Offenhaltungsbeitrag$|preservazione dell'apertura del paesaggio$/i,
    blockPattern:
      /^Offenhaltungsbeitrag$|^Contributo per la preservazione dell'apertura del paesaggio$/i,
  },
  {
    key: "slope",
    group: "culturalLandscape",
    summaryPattern: /^Hangbeitrag$|^Contributo di declività$/i,
    blockPattern: /^Hangbeitrag \(ohne|^Contributo di declività \(senza/i,
  },
  {
    key: "steepSlope",
    group: "culturalLandscape",
    summaryPattern:
      /^Steillagenbeitrag$|^Contributo per le zone in forte pendenza$/i,
    blockPattern:
      /^Steillagenbeitrag$|^Contributo per le zone in forte pendenza$/i,
  },
  {
    key: "base",
    group: "supplySecurity",
    summaryPattern: /^Basisbeitrag$|^Contributo di base$/i,
    blockPattern: /^Basisbeitrag$|^Contributo di base$/i,
  },
  {
    key: "productionDifficulty",
    group: "supplySecurity",
    summaryPattern:
      /^Produktionserschwernisbeitrag$|^Contributo per le difficoltà di produzione$/i,
    blockPattern:
      /^Produktionserschwernisbeitrag$|^Contributo per le difficoltà di produzione$/i,
  },
  {
    key: "qualityLevelOne",
    group: "biodiversity",
    summaryPattern:
      /^Qualitätsbeitrag Stufe I$|^Contributo per il livello qualitativo I$/i,
    blockPattern:
      /^Qualitätsbeitrag Stufe I$|^Contributo per il livello qualitativo I$/i,
  },
  {
    key: "qualityLevelTwo",
    group: "biodiversity",
    summaryPattern:
      /^Qualitätsbeitrag Stufe II$|^Contributo per il livello qualitativo II$/i,
    blockPattern:
      /^Qualitätsbeitrag Stufe II$|^Contributo per il livello qualitativo II$/i,
  },
  {
    key: "network",
    group: "biodiversity",
    summaryPattern: /^Vernetzungsbeitrag$|^Contributo per l'interconnessione$/i,
    blockPattern: /^Beitrag Vernetzung$|^Contributo per l'interconnessione$/i,
  },
  {
    key: "organic",
    group: "productionSystems",
    summaryPattern: /Biologischen Landbau|agricoltura biologica/i,
    blockPattern: /^Biobeitrag$|^Contributo per l'agricoltura biologica$/i,
  },
  {
    key: "grasslandProduction",
    group: "productionSystems",
    summaryPattern: /\(GMF\)|\(PLCSI\)/i,
    blockPattern: /^GMF Beitrag$|^Contributo PLCSI$/i,
  },
];

export type Contributions = Record<ContributionKey, number>;

export function emptyContributions(): Contributions {
  return {
    openLandscape: 0,
    slope: 0,
    steepSlope: 0,
    base: 0,
    productionDifficulty: 0,
    organic: 0,
    grasslandProduction: 0,
    qualityLevelOne: 0,
    qualityLevelTwo: 0,
    network: 0,
  };
}

export interface UsageResult {
  // GeoID, or a generated key for statement rows that no listed usage matched
  id: string;
  geoId: string | null;
  unitNumber: string;
  unitName: string;
  municipality: string;
  landRegisterParcels: string[];
  zoneCode: number | null;
  usageCode: string;
  usageName: string;
  areaTotal: number;
  areaManaged: number;
  treeCount: number | null;
  slope: SlopeAreas | null;
  culture: CultureListUsage | null;
  contributions: Contributions;
  total: number;
  // share of the farm level payments, distributed by managed eligible area
  farmLevelShare: number;
  geometry: MultiPolygonGeometry | null;
  matchedFromStatementOnly: boolean;
}

export interface UnitResult {
  unitNumber: string;
  unitName: string;
  municipality: string;
  usages: UsageResult[];
  areaManaged: number;
  contributions: Contributions;
  total: number;
  farmLevelShare: number;
  geometry: MultiPolygonGeometry | null;
}

export interface ReconciliationLine {
  key: ContributionKey;
  computed: number;
  official: number;
}

export interface FarmLevelPayment {
  category: string;
  label: string;
  amount: number;
  // area based contribution that could not be split (missing document or unknown layout)
  unallocated: boolean;
}

export type PaymentTimelineKind =
  | "advance"
  | "main"
  | "alreadyPaid"
  | "otherPayments"
  | "final";

export interface PaymentTimelineEntry {
  kind: PaymentTimelineKind;
  amount: number;
}

export interface CalculationResult {
  usages: UsageResult[];
  units: UnitResult[];
  reconciliation: ReconciliationLine[];
  farmLevelPayments: FarmLevelPayment[];
  allocatedTotal: number;
  farmLevelTotal: number;
  totalPayments: number | null;
  timeline: PaymentTimelineEntry[];
  warnings: CalculationWarning[];
}

// Translated in the UI as directPayments.warnings.<code>, params are interpolated
export type CalculationWarning =
  | { code: "missingCultureList" }
  | { code: "missingAreaList" }
  | {
      code: "statementRowWithoutUsage";
      block: string;
      unitNumber: string;
      label: string;
      quantity: number;
    }
  | { code: "missingSlopeList"; contribution: ContributionKey }
  | { code: "organicSplitByArea" }
  | { code: "totalMismatch"; computed: number; official: number }
  | { code: "usagesWithoutGeometry"; count: number; geoIds: string }
  | { code: "geometriesWithoutUsage"; count: number }
  | {
      code: "geometryYearMismatch";
      exportYears: string;
      statementYear: number;
    };

export interface CalculationInput {
  statement: PaymentStatement;
  mainStatement: PaymentStatement | null;
  advancePayment: AdvancePayment | null;
  slopeList: SlopeList | null;
  cultureList: CultureList | null;
  usageGeometries: UsageGeometry[];
  unitGeometries: UnitGeometry[];
}

function rowRate(row: DetailRow): number | null {
  return row.values.length >= 3
    ? (row.values[row.values.length - 2] ?? null)
    : null;
}

function managedSlope(usage: UsageResult): SlopeAreas {
  return (
    usage.slope ?? { below18: 0, from18to35: 0, from35to50: 0, above50: 0 }
  );
}

function buildUsages(
  input: CalculationInput,
  warnings: CalculationWarning[],
): UsageResult[] {
  const slopeByGeoId = new Map<string, SlopeListUsage>();
  for (const usage of input.slopeList?.usages ?? [])
    slopeByGeoId.set(usage.geoId, usage);
  const geometryByGeoId = new Map<string, UsageGeometry>();
  for (const geometry of input.usageGeometries)
    geometryByGeoId.set(geometry.geoId, geometry);

  const createUsage = (
    source: {
      geoId: string;
      unitNumber: string;
      unitName: string;
      municipality: string;
      landRegisterParcels: string[];
      zoneCode: number;
      usageCode: string;
      usageName: string;
      areaTotal: number;
    },
    areaManaged: number,
    culture: CultureListUsage | null,
  ): UsageResult => {
    const slopeUsage = slopeByGeoId.get(source.geoId);
    return {
      id: source.geoId,
      geoId: source.geoId,
      unitNumber: source.unitNumber,
      unitName: source.unitName,
      municipality: source.municipality,
      landRegisterParcels: source.landRegisterParcels,
      zoneCode: source.zoneCode,
      usageCode: source.usageCode,
      usageName: source.usageName,
      areaTotal: source.areaTotal,
      areaManaged,
      treeCount: culture?.treeCount ?? null,
      slope: slopeUsage?.managed ?? null,
      culture,
      contributions: emptyContributions(),
      total: 0,
      farmLevelShare: 0,
      geometry: geometryByGeoId.get(source.geoId)?.geometry ?? null,
      matchedFromStatementOnly: false,
    };
  };

  if (input.cultureList) {
    return input.cultureList.usages.map((usage) =>
      createUsage(usage, usage.areaManaged, usage),
    );
  }
  if (input.slopeList) {
    warnings.push({ code: "missingCultureList" });
    return input.slopeList.usages.map((usage) => {
      const unmanaged =
        usage.unmanaged.below18 +
        usage.unmanaged.from18to35 +
        usage.unmanaged.from35to50 +
        usage.unmanaged.above50;
      return createUsage(
        usage,
        roundToCents(usage.areaTotal - unmanaged),
        null,
      );
    });
  }
  return [];
}

// Assigns each per-parcel row of a biodiversity block to the usage with the same unit, code and quantity
function assignParcelRows(
  block: DetailBlock,
  key: ContributionKey,
  usages: UsageResult[],
  warnings: CalculationWarning[],
) {
  const assigned = new Set<string>();
  const contractQuantity = (usage: UsageResult): number | null => {
    if (!usage.culture) return null;
    if (key === "qualityLevelOne")
      return usage.culture.qualityLevelOne.quantity;
    if (key === "qualityLevelTwo")
      return usage.culture.qualityLevelTwo.quantity;
    return usage.culture.network.quantity;
  };
  block.rows.forEach((row, rowIndex) => {
    const quantity = row.values[0] ?? 0;
    const amount = row.values[row.values.length - 1] ?? 0;
    if (!row.unitNumber || !row.usageCode) return;
    let bestUsage: UsageResult | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const usage of usages) {
      if (
        usage.unitNumber !== row.unitNumber ||
        usage.usageCode !== row.usageCode ||
        assigned.has(usage.id)
      )
        continue;
      const candidates = [
        contractQuantity(usage),
        usage.areaManaged,
        usage.areaTotal,
        usage.treeCount,
      ].filter((value): value is number => value !== null);
      const distance = Math.min(
        ...candidates.map((candidate) => Math.abs(candidate - quantity)),
      );
      if (distance < bestDistance) {
        bestDistance = distance;
        bestUsage = usage;
      }
    }
    if (bestUsage && bestDistance <= Math.max(0.05, quantity * 0.01)) {
      assigned.add(bestUsage.id);
      bestUsage.contributions[key] += amount;
      return;
    }
    // A statement row without a listed usage (missing area list or changed areas): keep it visible on its unit
    const syntheticUsage: UsageResult = {
      id: `${row.unitNumber}:${row.usageCode}:${key}:${rowIndex}`,
      geoId: null,
      unitNumber: row.unitNumber,
      unitName: row.unitName ?? "",
      municipality: "",
      landRegisterParcels: [],
      zoneCode: row.zoneCode,
      usageCode: row.usageCode,
      usageName: row.label
        .replace(/^\d{3,4}\s+/, "")
        .replace(/\s*\(\d{2}\)\s*$/, ""),
      areaTotal: isTree(row.usageCode) ? 0 : quantity,
      areaManaged: isTree(row.usageCode) ? 0 : quantity,
      treeCount: isTree(row.usageCode) ? quantity : null,
      slope: null,
      culture: null,
      contributions: emptyContributions(),
      total: 0,
      farmLevelShare: 0,
      geometry: null,
      matchedFromStatementOnly: true,
    };
    syntheticUsage.contributions[key] = amount;
    usages.push(syntheticUsage);
    assigned.add(syntheticUsage.id);
    if (!isTree(row.usageCode)) {
      warnings.push({
        code: "statementRowWithoutUsage",
        block: block.title,
        unitNumber: row.unitNumber,
        label: row.label,
        quantity,
      });
    }
  });
}

export function calculate(input: CalculationInput): CalculationResult {
  const warnings: CalculationWarning[] = [];
  const { statement } = input;
  const usages = buildUsages(input, warnings);
  if (usages.length === 0) warnings.push({ code: "missingAreaList" });

  const blockFor = (definition: ContributionDefinition) =>
    statement.detailBlocks.find((block) =>
      definition.blockPattern.test(block.title),
    ) ?? null;
  const allocatedKeys = new Set<ContributionKey>();
  const officialTotals = new Map<ContributionKey, number>();
  const eligibleAreaUsages = usages.filter(
    (usage) => isEligibleArea(usage.usageCode) && usage.areaManaged > 0,
  );

  for (const definition of CONTRIBUTIONS) {
    const block = blockFor(definition);
    if (!block) continue;
    officialTotals.set(definition.key, block.total ?? 0);
    if (usages.length === 0) continue;
    const { key } = definition;

    if (key === "openLandscape") {
      const rateByZone = new Map<number, number>();
      for (const row of block.rows) {
        const zoneCode = zoneCodeFromLabel(row.label);
        const rate = rowRate(row);
        if (zoneCode !== null && rate !== null) rateByZone.set(zoneCode, rate);
      }
      for (const usage of eligibleAreaUsages) {
        usage.contributions.openLandscape =
          usage.areaManaged * (rateByZone.get(usage.zoneCode ?? 0) ?? 0);
      }
    } else if (key === "slope" || key === "steepSlope") {
      if (!input.slopeList) {
        warnings.push({
          code: "missingSlopeList",
          contribution: definition.key,
        });
        continue;
      }
      const slopeUsages = eligibleAreaUsages.filter(
        (usage) => !isPasture(usage.usageCode),
      );
      if (key === "slope") {
        const rateOf = (pattern: RegExp) => {
          const row = block.rows.find((candidate) =>
            pattern.test(candidate.label),
          );
          return row ? (rowRate(row) ?? 0) : 0;
        };
        const rate18 = rateOf(/^18\s*-\s*35\s*%/);
        const rate35 = rateOf(/^35\s*-\s*50\s*%/);
        const rate50 = rateOf(/^>\s*50\s*%/);
        for (const usage of slopeUsages) {
          const slope = managedSlope(usage);
          usage.contributions.slope =
            slope.from18to35 * rate18 +
            slope.from35to50 * rate35 +
            slope.above50 * rate50;
        }
      } else {
        const rate = block.rows[0] ? (rowRate(block.rows[0]) ?? 0) : 0;
        for (const usage of slopeUsages) {
          const slope = managedSlope(usage);
          usage.contributions.steepSlope =
            (slope.from35to50 + slope.above50) * rate;
        }
      }
    } else if (key === "base" || key === "grasslandProduction") {
      // two rows: grassland managed as biodiversity area and grassland without ("ohne BFF" / "senza SPB")
      let reducedRate = 0;
      let fullRate = 0;
      for (const row of block.rows) {
        const rate = rowRate(row) ?? 0;
        if (/ohne|senza/i.test(row.label)) fullRate = rate;
        // other rows (e.g. open arable land on mixed farms) must not overwrite the biodiversity grassland rate
        else if (/\b(BFF|SPB)\b/i.test(row.label)) reducedRate = rate;
      }
      for (const usage of eligibleAreaUsages) {
        if (!isPermanentGrassland(usage.usageCode)) continue;
        const rate = hasReducedBaseContribution(usage.usageCode)
          ? reducedRate
          : fullRate;
        usage.contributions[key] = usage.areaManaged * rate;
      }
    } else if (key === "productionDifficulty") {
      const rates = new Map<string, number>();
      for (const row of block.rows) {
        const zoneCode = zoneCodeFromLabel(row.label);
        const rate = rowRate(row);
        if (zoneCode === null || rate === null) continue;
        // as for the base contribution: only grassland rows with or without biodiversity areas count
        if (/ohne|senza/i.test(row.label)) rates.set(`${zoneCode}:full`, rate);
        else if (/\b(BFF|SPB)\b/i.test(row.label))
          rates.set(`${zoneCode}:reduced`, rate);
      }
      for (const usage of eligibleAreaUsages) {
        if (!isPermanentGrassland(usage.usageCode)) continue;
        const kind = hasReducedBaseContribution(usage.usageCode)
          ? "reduced"
          : "full";
        usage.contributions.productionDifficulty =
          usage.areaManaged * (rates.get(`${usage.zoneCode}:${kind}`) ?? 0);
      }
    } else if (key === "organic") {
      const onlyRow = block.rows.length === 1 ? block.rows[0] : undefined;
      const rate = onlyRow ? rowRate(onlyRow) : null;
      if (rate !== null) {
        for (const usage of eligibleAreaUsages)
          usage.contributions.organic = usage.areaManaged * rate;
      } else {
        // several crop categories with different rates: split the total by area
        const totalArea = eligibleAreaUsages.reduce(
          (sum, usage) => sum + usage.areaManaged,
          0,
        );
        for (const usage of eligibleAreaUsages)
          usage.contributions.organic =
            ((block.total ?? 0) * usage.areaManaged) / totalArea;
        warnings.push({ code: "organicSplitByArea" });
      }
    } else {
      assignParcelRows(block, key, usages, warnings);
    }
    allocatedKeys.add(key);
  }

  for (const usage of usages) {
    usage.total = Object.values(usage.contributions).reduce(
      (sum, amount) => sum + amount,
      0,
    );
  }

  const reconciliation: ReconciliationLine[] = CONTRIBUTIONS.filter(
    (definition) => allocatedKeys.has(definition.key),
  ).map((definition) => ({
    key: definition.key,
    computed: roundToCents(
      usages.reduce(
        (sum, usage) => sum + usage.contributions[definition.key],
        0,
      ),
    ),
    official: officialTotals.get(definition.key) ?? 0,
  }));

  // Everything in the statement summary that is not split onto areas stays on farm level
  const farmLevelPayments: FarmLevelPayment[] = [];
  for (const section of statement.sections) {
    if (section.items.length === 0) {
      if ((section.total ?? 0) !== 0) {
        farmLevelPayments.push({
          category: section.title,
          label: section.title,
          amount: section.total ?? 0,
          unallocated: false,
        });
      }
      continue;
    }
    for (const item of section.items) {
      const definition = CONTRIBUTIONS.find((candidate) =>
        candidate.summaryPattern.test(item.label),
      );
      if (definition && allocatedKeys.has(definition.key)) continue;
      if (item.amount === 0) continue;
      farmLevelPayments.push({
        category: section.title,
        label: item.label,
        amount: item.amount,
        unallocated: definition !== undefined,
      });
    }
  }
  const allocatedTotal = roundToCents(
    reconciliation.reduce((sum, line) => sum + line.official, 0),
  );
  const farmLevelTotal = roundToCents(
    farmLevelPayments.reduce((sum, payment) => sum + payment.amount, 0),
  );
  if (
    statement.totalPayments !== null &&
    Math.abs(allocatedTotal + farmLevelTotal - statement.totalPayments) > 0.05
  ) {
    warnings.push({
      code: "totalMismatch",
      computed: roundToCents(allocatedTotal + farmLevelTotal),
      official: statement.totalPayments,
    });
  }

  const shareArea = eligibleAreaUsages.reduce(
    (sum, usage) => sum + usage.areaManaged,
    0,
  );
  for (const usage of eligibleAreaUsages)
    usage.farmLevelShare =
      shareArea > 0 ? (farmLevelTotal * usage.areaManaged) / shareArea : 0;

  const unitGeometryByNumber = new Map(
    input.unitGeometries.map((unit) => [unit.unitNumber, unit]),
  );
  const unitsByNumber = new Map<string, UnitResult>();
  for (const usage of usages) {
    const unit = unitsByNumber.get(usage.unitNumber) ?? {
      unitNumber: usage.unitNumber,
      unitName: usage.unitName,
      municipality: usage.municipality,
      usages: [],
      areaManaged: 0,
      contributions: emptyContributions(),
      total: 0,
      farmLevelShare: 0,
      geometry: unitGeometryByNumber.get(usage.unitNumber)?.geometry ?? null,
    };
    unit.usages.push(usage);
    if (isEligibleArea(usage.usageCode)) unit.areaManaged += usage.areaManaged;
    for (const definition of CONTRIBUTIONS)
      unit.contributions[definition.key] += usage.contributions[definition.key];
    unit.total += usage.total;
    unit.farmLevelShare += usage.farmLevelShare;
    if (!unit.municipality) unit.municipality = usage.municipality;
    unitsByNumber.set(usage.unitNumber, unit);
  }

  if (input.usageGeometries.length > 0) {
    const listedGeoIds = new Set(usages.map((usage) => usage.geoId));
    // areas outside the agricultural land (e.g. forest) are not part of the export
    const withoutGeometry = usages.filter(
      (usage) =>
        usage.geoId &&
        !usage.geometry &&
        !isTree(usage.usageCode) &&
        usage.areaTotal > 0,
    );
    const geometriesWithoutUsage = input.usageGeometries.filter(
      (geometry) => !listedGeoIds.has(geometry.geoId),
    );
    if (withoutGeometry.length > 0) {
      warnings.push({
        code: "usagesWithoutGeometry",
        count: withoutGeometry.length,
        geoIds: `${withoutGeometry
          .slice(0, 8)
          .map((usage) => usage.geoId)
          .join(", ")}${withoutGeometry.length > 8 ? " …" : ""}`,
      });
    }
    if (geometriesWithoutUsage.length > 0) {
      warnings.push({
        code: "geometriesWithoutUsage",
        count: geometriesWithoutUsage.length,
      });
    }
    const exportYears = new Set(
      input.usageGeometries
        .map((geometry) => geometry.year)
        .filter((year) => year !== null),
    );
    if (
      statement.year !== null &&
      exportYears.size > 0 &&
      !exportYears.has(statement.year)
    ) {
      warnings.push({
        code: "geometryYearMismatch",
        exportYears: [...exportYears].join(", "),
        statementYear: statement.year,
      });
    }
  }

  return {
    usages,
    units: [...unitsByNumber.values()].sort(
      (first, second) => second.total - first.total,
    ),
    reconciliation,
    farmLevelPayments,
    allocatedTotal,
    farmLevelTotal,
    totalPayments: statement.totalPayments,
    timeline: buildTimeline(input),
    warnings,
  };
}

function buildTimeline(input: CalculationInput): PaymentTimelineEntry[] {
  const { statement, mainStatement, advancePayment } = input;
  const entries: PaymentTimelineEntry[] = [];
  const main = statement.kind === "main" ? statement : mainStatement;
  const advanceAmount = advancePayment?.amount ?? main?.alreadyPaid ?? null;
  if (advanceAmount !== null)
    entries.push({ kind: "advance", amount: advanceAmount });
  if (main?.currentPayment != null)
    entries.push({ kind: "main", amount: main.currentPayment });
  if (statement.kind === "final") {
    const paidBefore = entries.reduce((sum, entry) => sum + entry.amount, 0);
    if (entries.length === 0 && statement.alreadyPaid !== null)
      entries.push({ kind: "alreadyPaid", amount: statement.alreadyPaid });
    else if (
      statement.alreadyPaid !== null &&
      Math.abs(paidBefore - statement.alreadyPaid) > 0.05
    ) {
      entries.push({
        kind: "otherPayments",
        amount: roundToCents(statement.alreadyPaid - paidBefore),
      });
    }
    if (statement.currentPayment !== null)
      entries.push({ kind: "final", amount: statement.currentPayment });
  }
  return entries;
}
