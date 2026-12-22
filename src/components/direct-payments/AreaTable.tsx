import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  CONTRIBUTIONS,
  type CalculationResult,
  type ContributionGroup,
  type Contributions,
  type UnitResult,
} from "@/lib/direct-payments/model/calculate";
import { downloadCsv, unitsCsv, usagesCsv } from "@/lib/direct-payments/csv";
import {
  formatAmount,
  formatAres,
  shortUnitNumber,
} from "@/lib/direct-payments/format";
import { usageAmountText } from "./AreaDetails";

// Contribution groups as columns; the single contributions are in the CSV and the detail panel
const GROUPS: ContributionGroup[] = [
  ...new Set(CONTRIBUTIONS.map((definition) => definition.group)),
];

function groupAmount(
  contributions: Contributions,
  group: ContributionGroup,
): number {
  return CONTRIBUTIONS.filter(
    (definition) => definition.group === group,
  ).reduce((sum, definition) => sum + contributions[definition.key], 0);
}

type SortKey =
  | "unitNumber"
  | "unitName"
  | "area"
  | "total"
  | "perAre"
  | ContributionGroup;

export function AreaTable({
  result,
  includeFarmLevel,
  selectedUnitNumber,
  fileNamePrefix,
  onOpenUnit,
  onShowOnMap,
}: {
  result: CalculationResult;
  includeFarmLevel: boolean;
  selectedUnitNumber: string | null;
  fileNamePrefix: string;
  onOpenUnit: (unitNumber: string) => void;
  onShowOnMap: (unitNumber: string) => void;
}) {
  const { t } = useTranslation();
  const [sortKey, setSortKey] = useState<SortKey>("total");
  const [descending, setDescending] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const sortedUnits = useMemo(() => {
    const totalOf = (unit: UnitResult) =>
      unit.total + (includeFarmLevel ? unit.farmLevelShare : 0);
    const valueOf = (unit: UnitResult): number | string => {
      if (sortKey === "unitNumber") return unit.unitNumber;
      if (sortKey === "unitName") return unit.unitName;
      if (sortKey === "area") return unit.areaManaged;
      if (sortKey === "total") return totalOf(unit);
      if (sortKey === "perAre")
        return unit.areaManaged > 0 ? totalOf(unit) / unit.areaManaged : 0;
      return groupAmount(unit.contributions, sortKey);
    };
    return [...result.units].sort((first, second) => {
      const firstValue = valueOf(first);
      const secondValue = valueOf(second);
      const order =
        typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue).localeCompare(String(secondValue), "de-CH", {
              numeric: true,
            });
      return descending ? -order : order;
    });
  }, [result.units, sortKey, descending, includeFarmLevel]);

  const totalOf = (unit: UnitResult) =>
    unit.total + (includeFarmLevel ? unit.farmLevelShare : 0);
  const sortBy = (key: SortKey) => {
    if (key === sortKey) setDescending(!descending);
    else {
      setSortKey(key);
      setDescending(key !== "unitNumber" && key !== "unitName");
    }
  };
  const header = (key: SortKey, label: string, numeric = true) => (
    <TableHead
      className={numeric ? "text-right" : undefined}
      aria-sort={
        sortKey === key ? (descending ? "descending" : "ascending") : "none"
      }
    >
      <button type="button" className="font-medium" onClick={() => sortBy(key)}>
        {label}
        {sortKey === key ? (descending ? " ↓" : " ↑") : ""}
      </button>
    </TableHead>
  );
  const toggle = (unitNumber: string) => {
    const next = new Set(expanded);
    if (next.has(unitNumber)) next.delete(unitNumber);
    else next.add(unitNumber);
    setExpanded(next);
  };

  const totalArea = result.units.reduce(
    (sum, unit) => sum + unit.areaManaged,
    0,
  );
  const totalAmount = result.units.reduce(
    (sum, unit) => sum + totalOf(unit),
    0,
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t("directPayments.table.summary", {
            units: result.units.length,
            usages: result.usages.length,
          })}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv(`${fileNamePrefix}-units.csv`, unitsCsv(result, t))
            }
          >
            <Download className="size-4" />
            {t("directPayments.table.csvUnits")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv(`${fileNamePrefix}-usages.csv`, usagesCsv(result, t))
            }
          >
            <Download className="size-4" />
            {t("directPayments.table.csvUsages")}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              {header("unitNumber", t("directPayments.table.unit"), false)}
              {header("unitName", t("directPayments.table.localName"), false)}
              {header("area", t("directPayments.table.area"))}
              {GROUPS.map((group) => (
                <Fragment key={group}>
                  {header(group, t(`directPayments.groups.${group}`))}
                </Fragment>
              ))}
              {header(
                "total",
                includeFarmLevel
                  ? t("directPayments.table.totalWithShare")
                  : t("directPayments.total"),
              )}
              {header("perAre", t("directPayments.table.perAreUnit"))}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedUnits.map((unit) => (
              <Fragment key={unit.unitNumber}>
                <TableRow
                  className={cn(
                    "cursor-pointer",
                    unit.unitNumber === selectedUnitNumber && "bg-muted",
                  )}
                  onClick={() => onOpenUnit(unit.unitNumber)}
                >
                  <TableCell>
                    <button
                      type="button"
                      className="flex items-center"
                      aria-expanded={expanded.has(unit.unitNumber)}
                      aria-label={t("directPayments.table.toggleUsages", {
                        unit: unit.unitNumber,
                      })}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggle(unit.unitNumber);
                      }}
                    >
                      {expanded.has(unit.unitNumber) ? (
                        <ChevronDown className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </button>
                  </TableCell>
                  <TableCell title={unit.unitNumber}>
                    {shortUnitNumber(unit.unitNumber)}
                  </TableCell>
                  <TableCell>{unit.unitName}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAres(unit.areaManaged)}
                  </TableCell>
                  {GROUPS.map((group) => (
                    <TableCell key={group} className="text-right tabular-nums">
                      {formatAmount(groupAmount(unit.contributions, group))}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatAmount(totalOf(unit))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {unit.areaManaged > 0
                      ? formatAmount(totalOf(unit) / unit.areaManaged)
                      : "–"}
                  </TableCell>
                  <TableCell>
                    {(unit.geometry ||
                      unit.usages.some((usage) => usage.geometry)) && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title={t("directPayments.showOnMap")}
                        onClick={(event) => {
                          event.stopPropagation();
                          onShowOnMap(unit.unitNumber);
                        }}
                      >
                        <MapPin className="size-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
                {expanded.has(unit.unitNumber) &&
                  unit.usages.map((usage) => {
                    const usageTotal =
                      usage.total +
                      (includeFarmLevel ? usage.farmLevelShare : 0);
                    return (
                      <TableRow
                        key={usage.id}
                        className="text-muted-foreground"
                      >
                        <TableCell />
                        <TableCell>{usage.usageCode}</TableCell>
                        <TableCell>{usage.usageName}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {usageAmountText(t, usage)}
                        </TableCell>
                        {GROUPS.map((group) => (
                          <TableCell
                            key={group}
                            className="text-right tabular-nums"
                          >
                            {formatAmount(
                              groupAmount(usage.contributions, group),
                            )}
                          </TableCell>
                        ))}
                        <TableCell className="text-right tabular-nums">
                          {formatAmount(usageTotal)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {usage.areaManaged > 0
                            ? formatAmount(usageTotal / usage.areaManaged)
                            : "–"}
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    );
                  })}
              </Fragment>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell />
              <TableCell colSpan={2} className="font-medium">
                {t("directPayments.total")}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatAres(totalArea)}
              </TableCell>
              {GROUPS.map((group) => (
                <TableCell key={group} className="text-right tabular-nums">
                  {formatAmount(
                    result.units.reduce(
                      (sum, unit) =>
                        sum + groupAmount(unit.contributions, group),
                      0,
                    ),
                  )}
                </TableCell>
              ))}
              <TableCell className="text-right font-medium tabular-nums">
                {formatAmount(totalAmount)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {totalArea > 0 ? formatAmount(totalAmount / totalArea) : "–"}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
