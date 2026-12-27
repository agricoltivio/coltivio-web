import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  UnitDetail,
  UsageDetail,
} from "@/components/direct-payments/AreaDetails";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";
import {
  DirectPaymentsMap,
  type MapArea,
} from "@/components/direct-payments/DirectPaymentsMap";
import {
  MapSearch,
  type SearchSelection,
} from "@/components/direct-payments/MapSearch";
import { contributionLabel } from "@/components/direct-payments/labels";
import {
  colorFor,
  niceClasses,
  ordinalClasses,
} from "@/lib/direct-payments/color-scale";
import { formatFrancs, shortUnitNumber } from "@/lib/direct-payments/format";
import {
  METRICS,
  type MapEntity,
  type Metric,
} from "@/lib/direct-payments/metrics";

export const Route = createFileRoute("/_authed/direct-payments/")({
  component: DirectPaymentsMapPage,
});

function DirectPaymentsMapPage() {
  const { t } = useTranslation();
  const {
    result,
    hasGeometry,
    includeFarmLevel,
    basemap,
    setBasemap,
    level,
    setLevel,
    metricId,
    setMetricId,
    selectedUnitNumber,
    selectedUsageId,
    select,
    focusRequest,
    requestFocus,
    mapView,
    setMapView,
    handledFocusRequest,
    setHandledFocusRequest,
  } = useDirectPayments();

  const metric: Metric =
    METRICS.find((candidate) => candidate.id === metricId) ?? METRICS[0];
  const metricLabel = (candidate: Metric) =>
    candidate.contribution
      ? t("directPayments.metrics.perAreOf", {
          contribution: contributionLabel(t, candidate.contribution),
        })
      : t(`directPayments.metrics.${candidate.id}`);
  const selectedUnit =
    result.units.find((unit) => unit.unitNumber === selectedUnitNumber) ?? null;
  const selectedUsage =
    selectedUnit?.usages.find((usage) => usage.id === selectedUsageId) ?? null;

  const { areas, colorClasses } = useMemo(() => {
    const entities: Array<{
      id: string;
      entity: MapEntity;
      title: string;
      subtitle: string;
      geometry: MapArea["geometry"];
    }> = [];
    if (level === "unit") {
      for (const unit of result.units) {
        const entity: MapEntity = { level: "unit", unit };
        const title = unit.unitName || shortUnitNumber(unit.unitNumber);
        const subtitle = t("directPayments.unitNumber", {
          number: shortUnitNumber(unit.unitNumber),
        });
        if (unit.geometry)
          entities.push({
            id: unit.unitNumber,
            entity,
            title,
            subtitle,
            geometry: unit.geometry,
          });
        // without the unit layer the usage polygons carry the value of their unit
        else
          for (const usage of unit.usages)
            if (usage.geometry)
              entities.push({
                id: unit.unitNumber,
                entity,
                title,
                subtitle,
                geometry: usage.geometry,
              });
      }
    } else {
      for (const usage of result.usages) {
        if (!usage.geometry) continue;
        entities.push({
          id: usage.id,
          entity: { level: "usage", usage },
          title: `${usage.usageCode} ${usage.usageName}`,
          subtitle: `${shortUnitNumber(usage.unitNumber)} ${usage.unitName}`,
          geometry: usage.geometry,
        });
      }
    }
    const mapAreas: MapArea[] = entities.map((candidate) => {
      const value = metric.valueOf(candidate.entity, includeFarmLevel);
      const amounts =
        candidate.entity.level === "unit"
          ? candidate.entity.unit
          : candidate.entity.usage;
      const total =
        amounts.total + (includeFarmLevel ? amounts.farmLevelShare : 0);
      return {
        id: candidate.id,
        title: candidate.title,
        subtitle: candidate.subtitle,
        value,
        valueText:
          value === null ? t("directPayments.noValue") : metric.format(value),
        // the total is always shown, unless the map is already colored by it
        totalText:
          metric.id === "total"
            ? null
            : `${t("directPayments.total")} ${formatFrancs(total)}`,
        geometry: candidate.geometry,
      };
    });
    const values = mapAreas
      .map((area) => area.value)
      .filter((value): value is number => value !== null);
    return {
      areas: mapAreas,
      colorClasses:
        metric.scale === "ordinal"
          ? ordinalClasses(values)
          : niceClasses(values),
    };
  }, [result, metric, level, includeFarmLevel, t]);

  const selectArea = (id: string | null) => {
    if (level === "unit") {
      select({ unitNumber: id, usageId: null });
    } else {
      const usage =
        result.usages.find((candidate) => candidate.id === id) ?? null;
      select({
        unitNumber: usage?.unitNumber ?? null,
        usageId: usage?.id ?? null,
      });
    }
  };
  const selectFromSearch = (selection: SearchSelection) => {
    if (selection.level === "unit") {
      setLevel("unit");
      select({ unitNumber: selection.unitNumber, usageId: null });
    } else {
      const usage = result.usages.find(
        (candidate) => candidate.id === selection.usageId,
      );
      setLevel("usage");
      select({
        unitNumber: usage?.unitNumber ?? null,
        usageId: selection.usageId,
      });
    }
    requestFocus();
  };

  if (!hasGeometry) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border p-6 text-center text-sm text-muted-foreground">
        {t("directPayments.map.geometryMissing")}
      </div>
    );
  }

  const legendText = (index: number) => {
    const colorClass = colorClasses[index];
    if (!colorClass) return "";
    if (metric.scale === "ordinal") return metric.formatShort(colorClass.from);
    const nextFrom = colorClasses[index + 1]?.from;
    if (index === 0 && nextFrom !== undefined)
      return t("directPayments.map.below", {
        value: metric.formatShort(nextFrom),
      });
    if (nextFrom === undefined)
      return t("directPayments.map.from", {
        value: metric.formatShort(colorClass.from),
      });
    return `${metric.formatShort(colorClass.from)} – ${metric.formatShort(nextFrom)}`;
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={level}
          onValueChange={(value) => {
            if (value === "unit" || value === "usage") setLevel(value);
          }}
        >
          <ToggleGroupItem value="unit">
            {t("directPayments.level.units")}
          </ToggleGroupItem>
          <ToggleGroupItem value="usage">
            {t("directPayments.level.usages")}
          </ToggleGroupItem>
        </ToggleGroup>
        <Select value={metricId} onValueChange={setMetricId}>
          <SelectTrigger
            className="w-56"
            aria-label={t("directPayments.map.colorBy")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METRICS.map((candidate) => (
              <SelectItem key={candidate.id} value={candidate.id}>
                {metricLabel(candidate)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="h-[75vh] min-h-[28rem]">
        <DirectPaymentsMap
          areas={areas}
          colorClasses={colorClasses}
          selectedId={level === "unit" ? selectedUnitNumber : selectedUsageId}
          basemap={basemap}
          onBasemapChange={setBasemap}
          onSelect={selectArea}
          focusRequest={focusRequest}
          handledFocusRequest={handledFocusRequest}
          onFocusHandled={setHandledFocusRequest}
          initialView={mapView}
          onViewChange={setMapView}
          overlay={
            <MapSearch
              units={result.units}
              usages={result.usages}
              onSelect={selectFromSearch}
            />
          }
          legend={
            colorClasses.length > 0 && (
              <div
                className="rounded-md border bg-background/90 px-2.5 py-2 text-xs shadow-md"
                aria-label={t("directPayments.map.legend")}
              >
                <div className="mb-1 font-medium">
                  {metricLabel(metric)}
                  {metric.unit && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      ({t(`directPayments.units.${metric.unit}`)})
                    </span>
                  )}
                </div>
                <ul className="flex flex-col gap-0.5">
                  {colorClasses.map((colorClass, index) => (
                    <li
                      key={`${colorClass.from}-${index}`}
                      className="flex items-center gap-1.5 tabular-nums"
                    >
                      <span
                        className="size-2.5 rounded-sm ring-1 ring-foreground/30"
                        style={{ background: colorClass.color }}
                      />
                      {legendText(index)}
                    </li>
                  ))}
                  <li className="flex items-center gap-1.5 text-muted-foreground">
                    <span
                      className="size-2.5 rounded-sm ring-1 ring-foreground/30"
                      style={{ background: colorFor(null, colorClasses) }}
                    />
                    {t("directPayments.noValue")}
                  </li>
                </ul>
              </div>
            )
          }
          panel={
            selectedUsage ? (
              <UsageDetail
                usage={selectedUsage}
                includeFarmLevel={includeFarmLevel}
                onBack={() =>
                  select({ unitNumber: selectedUnitNumber, usageId: null })
                }
              />
            ) : selectedUnit ? (
              <UnitDetail
                unit={selectedUnit}
                includeFarmLevel={includeFarmLevel}
                onSelectUsage={(usageId) =>
                  select({ unitNumber: selectedUnitNumber, usageId })
                }
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
