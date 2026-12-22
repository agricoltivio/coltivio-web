import { useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { ArrowLeft, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type {
  UnitResult,
  UsageResult,
} from "@/lib/direct-payments/model/calculate";
import type { ColorClass } from "@/lib/direct-payments/color-scale";
import {
  formatAres,
  formatFrancs,
  formatPerAre,
  shortUnitNumber,
} from "@/lib/direct-payments/format";
import {
  ContributionBreakdown,
  contractText,
  usageAmountText,
} from "./AreaDetails";
import { DirectPaymentsMap, type MapArea } from "./DirectPaymentsMap";
import { contributionLabel, zoneLabel } from "./labels";
import type { Basemap } from "@/lib/direct-payments/session-store";

function usageTotal(usage: UsageResult, includeFarmLevel: boolean): number {
  return usage.total + (includeFarmLevel ? usage.farmLevelShare : 0);
}

function contractSummary(t: TFunction, usage: UsageResult): string {
  if (!usage.culture) return "–";
  const parts: Array<[string, string | null]> = [
    [
      t("directPayments.contract.qualityLevelOneShort"),
      contractText(
        t,
        usage.culture.qualityLevelOne.endYear,
        usage.culture.qualityLevelOne.quantity,
      ),
    ],
    [
      t("directPayments.contract.qualityLevelTwoShort"),
      contractText(
        t,
        usage.culture.qualityLevelTwo.endYear,
        usage.culture.qualityLevelTwo.quantity,
      ),
    ],
    [
      contributionLabel(t, "network"),
      contractText(
        t,
        usage.culture.network.endYear,
        usage.culture.network.quantity,
      ),
    ],
  ];
  const present = parts.filter(
    (part): part is [string, string] => part[1] !== null,
  );
  return present.length > 0
    ? present.map(([label, text]) => `${label} ${text}`).join(", ")
    : "–";
}

export function UnitDetailPage({
  unit,
  includeFarmLevel,
  colorClasses,
  basemap,
  onBasemapChange,
  onBack,
  onShowOnMap,
}: {
  unit: UnitResult;
  includeFarmLevel: boolean;
  // classes over all usage areas of the farm, so colors compare across parcels
  colorClasses: ColorClass[];
  basemap: Basemap;
  onBasemapChange: (basemap: Basemap) => void;
  onBack: () => void;
  onShowOnMap: () => void;
}) {
  const { t } = useTranslation();
  const [selectedUsageId, setSelectedUsageId] = useState<string | null>(null);
  const total = unit.total + (includeFarmLevel ? unit.farmLevelShare : 0);
  const parcels = [
    ...new Set(unit.usages.flatMap((usage) => usage.landRegisterParcels)),
  ];
  const zones = [
    ...new Set(
      unit.usages
        .map((usage) => usage.zoneCode)
        .filter((zone): zone is number => zone !== null),
    ),
  ];

  // the usage areas of this unit, or its outline when the usage layer is missing
  const areas: MapArea[] = useMemo(() => {
    const usageAreas = unit.usages.flatMap((usage): MapArea[] => {
      if (!usage.geometry) return [];
      const amount = usageTotal(usage, includeFarmLevel);
      const perAre = usage.areaManaged > 0 ? amount / usage.areaManaged : null;
      return [
        {
          id: usage.id,
          title: `${usage.usageCode} ${usage.usageName}`,
          subtitle: formatAres(usage.areaManaged),
          value: perAre,
          valueText:
            perAre === null
              ? t("directPayments.noValue")
              : formatPerAre(perAre),
          totalText: `${t("directPayments.total")} ${formatFrancs(amount)}`,
          geometry: usage.geometry,
        },
      ];
    });
    if (usageAreas.length > 0 || !unit.geometry) return usageAreas;
    return [
      {
        id: unit.unitNumber,
        title: unit.unitName,
        subtitle: t("directPayments.unitNumber", {
          number: shortUnitNumber(unit.unitNumber),
        }),
        value: unit.areaManaged > 0 ? total / unit.areaManaged : null,
        valueText:
          unit.areaManaged > 0
            ? formatPerAre(total / unit.areaManaged)
            : t("directPayments.noValue"),
        totalText: `${t("directPayments.total")} ${formatFrancs(total)}`,
        geometry: unit.geometry,
      },
    ];
  }, [unit, includeFarmLevel, total, t]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" />
          {t("directPayments.allUnits")}
        </Button>
        {areas.length > 0 && (
          <Button variant="outline" size="sm" onClick={onShowOnMap}>
            <MapPin className="size-4" />
            {t("directPayments.showOnMap")}
          </Button>
        )}
      </div>

      {areas.length > 0 && (
        <div className="h-72">
          <DirectPaymentsMap
            areas={areas}
            colorClasses={colorClasses}
            selectedId={selectedUsageId}
            basemap={basemap}
            onBasemapChange={onBasemapChange}
            onSelect={setSelectedUsageId}
          />
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase text-muted-foreground">
            {t("directPayments.unitNumber", {
              number: shortUnitNumber(unit.unitNumber),
            })}
          </p>
          <h2 className="text-2xl font-semibold">
            {unit.unitName || shortUnitNumber(unit.unitNumber)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {[
              unit.municipality,
              t("directPayments.managementUnit", { number: unit.unitNumber }),
              parcels.length > 0
                ? t("directPayments.landRegisterParcels", {
                    count: parcels.length,
                    parcels: parcels.join(", "),
                  })
                : null,
              zones.map((zone) => zoneLabel(t, zone)).join(", "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex gap-6">
          {[
            [t("directPayments.total"), formatFrancs(total)],
            [t("directPayments.area"), formatAres(unit.areaManaged)],
            [
              t("directPayments.perAre"),
              unit.areaManaged > 0
                ? formatPerAre(total / unit.areaManaged)
                : "–",
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="text-xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t("directPayments.contributionsTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ContributionBreakdown
              contributions={unit.contributions}
              farmLevelShare={unit.farmLevelShare}
              includeFarmLevel={includeFarmLevel}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("directPayments.level.usages")}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("directPayments.usage")}</TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.area")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.slope.above35")}
                  </TableHead>
                  <TableHead>{t("directPayments.contract.title")}</TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.total")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.table.perAreUnit")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unit.usages.map((usage) => {
                  const amount = usageTotal(usage, includeFarmLevel);
                  const steep = usage.slope
                    ? usage.slope.from35to50 + usage.slope.above50
                    : null;
                  return (
                    <TableRow
                      key={usage.id}
                      className={cn(
                        "cursor-pointer",
                        usage.id === selectedUsageId && "bg-muted",
                      )}
                      onClick={() =>
                        setSelectedUsageId(
                          usage.id === selectedUsageId ? null : usage.id,
                        )
                      }
                    >
                      <TableCell className="min-w-64 whitespace-normal">
                        {usage.usageCode} {usage.usageName}
                        {usage.geoId && (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            {usage.geoId}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {usageAmountText(t, usage)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {steep === null ? "–" : formatAres(steep)}
                      </TableCell>
                      <TableCell className="whitespace-normal text-xs">
                        {contractSummary(t, usage)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatFrancs(amount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {usage.areaManaged > 0
                          ? formatPerAre(amount / usage.areaManaged)
                          : "–"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
