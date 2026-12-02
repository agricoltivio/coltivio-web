import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRightIcon, CloudRainIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  precipitationQueryOptions,
  weatherStationQueryOptions,
  type PrecipitationMeasurement,
} from "@/api/precipitation.queries";
import { MonthlyComparisonChart, type YearData } from "@/components/charts/MonthlyStackedChart";
import { assignYearColors, computeCumulative, getMonthLabels } from "@/components/charts/chartUtils";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PrecipitationDialog } from "./PrecipitationDialog";
import { WeatherStationDialog } from "./WeatherStationDialog";

// Years loaded for the chart and the list; the latest ones start selected
const LOADED_YEAR_COUNT = 5;
const INITIAL_YEAR_COUNT = 2;

function formatMm(amountMm: number, locale: string) {
  return `${amountMm.toLocaleString(locale, { maximumFractionDigits: 1 })} mm`;
}

/** Precipitation per month (years compared), the MeteoSwiss station, and the daily values. */
export function PrecipitationTab({ canEdit }: { canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const currentYear = new Date().getFullYear();
  const query = useQuery(
    precipitationQueryOptions(`${currentYear - LOADED_YEAR_COUNT + 1}-01-01`, `${currentYear}-12-31`),
  );
  const stationQuery = useQuery(weatherStationQueryOptions());
  const [stationDialogOpen, setStationDialogOpen] = useState(false);
  const [editedMeasurement, setEditedMeasurement] = useState<PrecipitationMeasurement | null>(null);

  const measurements = useMemo(() => query.data?.measurements ?? [], [query.data]);
  const monthlyTotals = useMemo(() => query.data?.monthlyTotals ?? [], [query.data]);
  const availableYears = useMemo(
    () => [...new Set(monthlyTotals.map((total) => total.year))].sort((first, second) => first - second),
    [monthlyTotals],
  );
  const [chosenYears, setSelectedYears] = useState<number[] | null>(null);
  // The latest years until the user picks; years without values (any more) drop out
  const selectedYears = useMemo(() => {
    const years = (chosenYears ?? availableYears.slice(-INITIAL_YEAR_COUNT)).filter((year) =>
      availableYears.includes(year),
    );
    return years.length > 0 ? years : availableYears.slice(-INITIAL_YEAR_COUNT);
  }, [chosenYears, availableYears]);

  const yearColors = useMemo(() => assignYearColors(availableYears), [availableYears]);
  const yearData: YearData[] = useMemo(
    () =>
      selectedYears.map((year) => {
        const monthly = new Array<number>(12).fill(0);
        for (const total of monthlyTotals) {
          if (total.year === year) monthly[total.month - 1] = total.amountMm;
        }
        return { year, color: yearColors[year], monthlyData: monthly, cumulativeData: computeCumulative(monthly) };
      }),
    [selectedYears, monthlyTotals, yearColors],
  );

  // Per year: total, days with precipitation, wettest day
  const yearStats = useMemo(() => {
    const stats: Record<number, { totalMm: number; rainDays: number; maxDay: PrecipitationMeasurement | null }> = {};
    for (const measurement of measurements) {
      const year = Number(measurement.date.slice(0, 4));
      stats[year] ??= { totalMm: 0, rainDays: 0, maxDay: null };
      stats[year].totalMm += measurement.amountMm;
      if (measurement.amountMm > 0) stats[year].rainDays += 1;
      if (!stats[year].maxDay || measurement.amountMm > stats[year].maxDay.amountMm) {
        stats[year].maxDay = measurement;
      }
    }
    return stats;
  }, [measurements]);

  // Daily values of the selected years, newest first, by month
  const months = useMemo(() => {
    const visible = measurements
      .filter((measurement) => selectedYears.includes(Number(measurement.date.slice(0, 4))))
      .reverse();
    const sections: { key: string; label: string; totalMm: number; measurements: PrecipitationMeasurement[] }[] = [];
    for (const measurement of visible) {
      const key = measurement.date.slice(0, 7);
      const last = sections[sections.length - 1];
      if (last?.key === key) {
        last.measurements.push(measurement);
        last.totalMm += measurement.amountMm;
      } else {
        const [year, month] = key.split("-").map(Number);
        sections.push({
          key,
          label: new Date(year, month - 1, 1).toLocaleDateString(i18n.language, { month: "long", year: "numeric" }),
          totalMm: measurement.amountMm,
          measurements: [measurement],
        });
      }
    }
    return sections;
  }, [measurements, selectedYears, i18n.language]);

  function toggleYear(year: number) {
    setSelectedYears(
      selectedYears.includes(year)
        ? selectedYears.length > 1
          ? selectedYears.filter((selected) => selected !== year)
          : selectedYears
        : [...selectedYears, year].sort((first, second) => first - second),
    );
  }

  const formatDay = (date: string, withYear = true) =>
    new Date(date).toLocaleDateString(i18n.language, {
      timeZone: "UTC",
      day: "2-digit",
      month: "2-digit",
      year: withYear ? "numeric" : undefined,
    });
  const station = stationQuery.data ?? null;

  return (
    <div className="space-y-4">
      {(station || canEdit) && (
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => setStationDialogOpen(true)}
          className="flex w-full items-center gap-3 rounded-lg border bg-card px-4 py-3 text-left text-sm enabled:hover:bg-muted/50"
        >
          <CloudRainIcon className="size-5 shrink-0 text-primary" />
          <span className="flex-1">
            {station
              ? t("journal.precipitation.stationActive", {
                  name: station.name,
                  distance: station.distanceKm ?? "–",
                })
              : t("journal.precipitation.stationNone")}
          </span>
          {canEdit && <ChevronRightIcon className="size-4 text-muted-foreground" />}
        </button>
      )}

      {query.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : availableYears.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground">
          {query.isError ? t("common.error") : t("journal.precipitation.noValues")}
        </div>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{t("journal.precipitation.chartTitle")}</h3>
                <div className="flex flex-wrap gap-1">
                  {availableYears.map((year) => (
                    <button
                      key={year}
                      type="button"
                      onClick={() => toggleYear(year)}
                      className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                        selectedYears.includes(year)
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {year}
                    </button>
                  ))}
                </div>
              </div>
              <MonthlyComparisonChart yearData={yearData} monthLabels={getMonthLabels(i18n.language)} unit="mm" />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead />
                    {selectedYears.map((year) => (
                      <TableHead key={year} className="text-right">
                        {year}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-muted-foreground">{t("journal.precipitation.total")}</TableCell>
                    {selectedYears.map((year) => (
                      <TableCell key={year} className="text-right font-medium">
                        {yearStats[year] ? formatMm(yearStats[year].totalMm, i18n.language) : "–"}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">{t("journal.precipitation.rainDays")}</TableCell>
                    {selectedYears.map((year) => (
                      <TableCell key={year} className="text-right">
                        {yearStats[year]?.rainDays ?? "–"}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">{t("journal.precipitation.maxDay")}</TableCell>
                    {selectedYears.map((year) => {
                      const maxDay = yearStats[year]?.maxDay;
                      return (
                        <TableCell key={year} className="text-right">
                          {maxDay
                            ? `${formatMm(maxDay.amountMm, i18n.language)} (${formatDay(maxDay.date, false)})`
                            : "–"}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {months.map((month) => (
            <section key={month.key} className="space-y-2">
              <div className="flex items-baseline justify-between px-1">
                <h3 className="text-sm font-semibold text-muted-foreground">{month.label}</h3>
                <span className="text-sm text-muted-foreground">{formatMm(month.totalMm, i18n.language)}</span>
              </div>
              <div className="divide-y overflow-hidden rounded-lg border bg-card">
                {month.measurements.map((measurement) => (
                  <button
                    key={measurement.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setEditedMeasurement(measurement)}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm enabled:hover:bg-muted/50"
                  >
                    <span className="w-24 shrink-0">{formatDay(measurement.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {[
                        measurement.source === "meteoswiss"
                          ? t("journal.precipitation.sourceMeteoswiss")
                          : t("journal.precipitation.sourceManual"),
                        measurement.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="font-medium">{formatMm(measurement.amountMm, i18n.language)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      <WeatherStationDialog open={stationDialogOpen} onOpenChange={setStationDialogOpen} />
      <PrecipitationDialog
        open={editedMeasurement !== null}
        onOpenChange={(open) => {
          if (!open) setEditedMeasurement(null);
        }}
        measurement={editedMeasurement}
      />
    </div>
  );
}
