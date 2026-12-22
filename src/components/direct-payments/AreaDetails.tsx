import type { TFunction } from "i18next";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  CONTRIBUTIONS,
  type Contributions,
  type UnitResult,
  type UsageResult,
} from "@/lib/direct-payments/model/calculate";
import {
  formatAres,
  formatFrancs,
  formatPerAre,
  shortUnitNumber,
} from "@/lib/direct-payments/format";
import { contributionLabel, zoneLabel } from "./labels";

export function ContributionBreakdown({
  contributions,
  farmLevelShare,
  includeFarmLevel,
}: {
  contributions: Contributions;
  farmLevelShare: number;
  includeFarmLevel: boolean;
}) {
  const { t } = useTranslation();
  const lines = CONTRIBUTIONS.filter(
    (definition) => contributions[definition.key] !== 0,
  ).map((definition) => ({
    label: contributionLabel(t, definition.key),
    amount: contributions[definition.key],
  }));
  if (includeFarmLevel && farmLevelShare !== 0)
    lines.push({
      label: t("directPayments.farmLevelShare"),
      amount: farmLevelShare,
    });
  if (lines.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        {t("directPayments.noAreaContributions")}
      </p>
    );
  const maximum = Math.max(...lines.map((line) => Math.abs(line.amount)), 1);
  return (
    <table className="w-full text-sm">
      <tbody>
        {lines.map((line) => (
          <tr key={line.label}>
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {line.label}
            </th>
            <td className="w-1/3 py-1">
              <span
                className="block h-2 rounded-sm bg-primary/70"
                style={{ width: `${(Math.abs(line.amount) / maximum) * 100}%` }}
              />
            </td>
            <td className="whitespace-nowrap py-1 pl-2 text-right tabular-nums">
              {formatFrancs(line.amount)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function contractText(
  t: TFunction,
  endYear: number | null,
  quantity: number | null,
): string | null {
  if (endYear === null && quantity === null) return null;
  return endYear === null
    ? t("directPayments.contract.yes")
    : t("directPayments.contract.until", { year: endYear });
}

export function usageAmountText(t: TFunction, usage: UsageResult): string {
  return usage.treeCount !== null
    ? t("directPayments.trees", { count: usage.treeCount })
    : formatAres(usage.areaManaged);
}

function Figures({
  total,
  areaManaged,
}: {
  total: number;
  areaManaged: number;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <div className="text-xs text-muted-foreground">
          {t("directPayments.total")}
        </div>
        <div className="text-lg font-semibold tabular-nums">
          {formatFrancs(total)}
        </div>
      </div>
      <div>
        <div className="text-xs text-muted-foreground">
          {t("directPayments.perAre")}
        </div>
        <div className="text-lg font-semibold tabular-nums">
          {areaManaged > 0 ? formatPerAre(total / areaManaged) : "–"}
        </div>
      </div>
    </div>
  );
}

export function UnitDetail({
  unit,
  includeFarmLevel,
  onSelectUsage,
}: {
  unit: UnitResult;
  includeFarmLevel: boolean;
  onSelectUsage: (usageId: string) => void;
}) {
  const { t } = useTranslation();
  const total = unit.total + (includeFarmLevel ? unit.farmLevelShare : 0);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xs uppercase text-muted-foreground">
          {t("directPayments.unitNumber", {
            number: shortUnitNumber(unit.unitNumber),
          })}
        </p>
        <h2 className="text-lg font-semibold">
          {unit.unitName || shortUnitNumber(unit.unitNumber)}
        </h2>
        <p className="text-sm text-muted-foreground">
          {[unit.municipality, unit.unitNumber, formatAres(unit.areaManaged)]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <Figures total={total} areaManaged={unit.areaManaged} />
      <ContributionBreakdown
        contributions={unit.contributions}
        farmLevelShare={unit.farmLevelShare}
        includeFarmLevel={includeFarmLevel}
      />
      <div>
        <h3 className="mb-1 text-sm font-medium">
          {t("directPayments.level.usages")}
        </h3>
        <ul className="flex flex-col">
          {unit.usages.map((usage) => (
            <li key={usage.id}>
              <button
                type="button"
                className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => onSelectUsage(usage.id)}
              >
                <span>
                  {usage.usageCode} {usage.usageName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {usageAmountText(t, usage)} · {formatFrancs(usage.total)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function UsageDetail({
  usage,
  includeFarmLevel,
  onBack,
}: {
  usage: UsageResult;
  includeFarmLevel: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const total = usage.total + (includeFarmLevel ? usage.farmLevelShare : 0);
  const culture = usage.culture;
  const facts: Array<[string, string | null]> = [
    [t("directPayments.facts.unit"), usage.unitNumber],
    ["GeoID", usage.geoId],
    [
      t("directPayments.facts.landRegisterParcels"),
      usage.landRegisterParcels.join(", ") || null,
    ],
    [
      t("directPayments.facts.zone"),
      usage.zoneCode === null ? null : zoneLabel(t, usage.zoneCode),
    ],
    [
      t("directPayments.facts.area"),
      usage.treeCount !== null
        ? t("directPayments.trees", { count: usage.treeCount })
        : t("directPayments.facts.areaManagedOf", {
            managed: formatAres(usage.areaManaged),
            total: formatAres(usage.areaTotal),
          }),
    ],
    [
      t("directPayments.slope.from18to35"),
      usage.slope ? formatAres(usage.slope.from18to35) : null,
    ],
    [
      t("directPayments.slope.from35to50"),
      usage.slope ? formatAres(usage.slope.from35to50) : null,
    ],
    [
      t("directPayments.slope.above50"),
      usage.slope ? formatAres(usage.slope.above50) : null,
    ],
    [t("directPayments.facts.cuttingDate"), culture?.cuttingDate ?? null],
    [
      contributionLabel(t, "qualityLevelOne"),
      culture
        ? contractText(
            t,
            culture.qualityLevelOne.endYear,
            culture.qualityLevelOne.quantity,
          )
        : null,
    ],
    [
      contributionLabel(t, "qualityLevelTwo"),
      culture
        ? contractText(
            t,
            culture.qualityLevelTwo.endYear,
            culture.qualityLevelTwo.quantity,
          )
        : null,
    ],
    [
      contributionLabel(t, "network"),
      culture
        ? contractText(t, culture.network.endYear, culture.network.quantity)
        : null,
    ],
    [t("directPayments.facts.networkMeasures"), culture?.network.codes ?? null],
  ];
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" size="sm" className="self-start" onClick={onBack}>
        <ArrowLeft className="size-4" />
        {shortUnitNumber(usage.unitNumber)} {usage.unitName}
      </Button>
      <div>
        <p className="text-xs uppercase text-muted-foreground">
          {t("directPayments.usageKicker", { code: usage.usageCode })}
        </p>
        <h2 className="text-lg font-semibold">{usage.usageName}</h2>
      </div>
      <Figures total={total} areaManaged={usage.areaManaged} />
      <ContributionBreakdown
        contributions={usage.contributions}
        farmLevelShare={usage.farmLevelShare}
        includeFarmLevel={includeFarmLevel}
      />
      {/* label above value: the panel is narrow and labels like "Bewirtschaftungseinheit" are long */}
      <dl className="flex flex-col gap-2 text-sm">
        {facts
          .filter(
            (fact): fact is [string, string] =>
              fact[1] !== null && fact[1] !== "",
          )
          .map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {usage.matchedFromStatementOnly && (
        <p className="text-sm text-muted-foreground">
          {t("directPayments.matchedFromStatementOnly")}
        </p>
      )}
    </div>
  );
}
