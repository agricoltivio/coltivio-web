import {
  CONTRIBUTIONS,
  type ContributionKey,
  type UnitResult,
  type UsageResult,
} from "./model/calculate";
import { formatCompactNumber, formatPerAre, formatWholeFrancs } from "./format";

export type MapEntity =
  | { level: "unit"; unit: UnitResult }
  | { level: "usage"; usage: UsageResult };

// Labels are translated in the UI: directPayments.metrics.<id>, or per contribution with its name
export interface Metric {
  id: string;
  contribution: ContributionKey | null;
  scale: "sequential" | "ordinal";
  valueOf(entity: MapEntity, includeFarmLevel: boolean): number | null;
  format(value: number): string;
  // the number alone, for the legend where the unit is shown once
  formatShort(value: number): string;
  unit: "francsPerAre" | "francs" | null;
}

function areaAndAmounts(entity: MapEntity) {
  return entity.level === "unit" ? entity.unit : entity.usage;
}

function nextContractEnd(usages: UsageResult[]): number | null {
  const years = usages.flatMap((usage) =>
    usage.culture
      ? [
          usage.culture.qualityLevelOne.endYear,
          usage.culture.qualityLevelTwo.endYear,
          usage.culture.network.endYear,
        ].filter((year): year is number => year !== null)
      : [],
  );
  return years.length > 0 ? Math.min(...years) : null;
}

export const METRICS: Metric[] = [
  {
    id: "perAre",
    contribution: null,
    scale: "sequential",
    valueOf: (entity, includeFarmLevel) => {
      const values = areaAndAmounts(entity);
      if (values.areaManaged <= 0) return null;
      return (
        (values.total + (includeFarmLevel ? values.farmLevelShare : 0)) /
        values.areaManaged
      );
    },
    format: formatPerAre,
    formatShort: formatCompactNumber,
    unit: "francsPerAre",
  },
  {
    id: "total",
    contribution: null,
    scale: "sequential",
    valueOf: (entity, includeFarmLevel) => {
      const values = areaAndAmounts(entity);
      return values.total + (includeFarmLevel ? values.farmLevelShare : 0);
    },
    format: formatWholeFrancs,
    formatShort: formatCompactNumber,
    unit: "francs",
  },
  ...CONTRIBUTIONS.map(
    (definition): Metric => ({
      id: definition.key,
      contribution: definition.key,
      scale: "sequential",
      valueOf: (entity) => {
        const values = areaAndAmounts(entity);
        const amount = values.contributions[definition.key];
        if (values.areaManaged <= 0 || amount === 0) return null;
        return amount / values.areaManaged;
      },
      format: formatPerAre,
      formatShort: formatCompactNumber,
      unit: "francsPerAre",
    }),
  ),
  {
    id: "contractEnd",
    contribution: null,
    scale: "ordinal",
    valueOf: (entity) =>
      nextContractEnd(
        entity.level === "unit" ? entity.unit.usages : [entity.usage],
      ),
    format: (value) => String(value),
    formatShort: (value) => String(value),
    unit: null,
  },
];
