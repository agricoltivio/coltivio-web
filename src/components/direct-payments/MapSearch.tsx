import Fuse from "fuse.js";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import type {
  UnitResult,
  UsageResult,
} from "@/lib/direct-payments/model/calculate";
import {
  formatAres,
  formatFrancs,
  shortUnitNumber,
} from "@/lib/direct-payments/format";

export type SearchSelection =
  | { level: "unit"; unitNumber: string }
  | { level: "usage"; usageId: string };

interface SearchEntry {
  selection: SearchSelection;
  title: string;
  subtitle: string;
  name: string;
  numbers: string[];
}

const MAX_RESULTS_PER_GROUP = 8;

// Fuzzy search over management units and usage areas, like the plot search (fuse.js, threshold 0.4)
export function MapSearch({
  units,
  usages,
  onSelect,
}: {
  units: UnitResult[];
  usages: UsageResult[];
  onSelect: (selection: SearchSelection) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  const { unitFuse, usageFuse } = useMemo(() => {
    const unitEntries: SearchEntry[] = units
      .filter(
        (unit) => unit.geometry || unit.usages.some((usage) => usage.geometry),
      )
      .map((unit) => ({
        selection: { level: "unit", unitNumber: unit.unitNumber },
        title: `${shortUnitNumber(unit.unitNumber)} ${unit.unitName}`,
        subtitle: `${formatAres(unit.areaManaged)} · ${formatFrancs(unit.total)}`,
        name: unit.unitName,
        numbers: [
          shortUnitNumber(unit.unitNumber),
          unit.unitNumber,
          ...unit.usages.flatMap((usage) => usage.landRegisterParcels),
        ],
      }));
    const usageEntries: SearchEntry[] = usages
      .filter((usage) => usage.geometry)
      .map((usage) => ({
        selection: { level: "usage", usageId: usage.id },
        title: `${usage.usageCode} ${usage.usageName}`,
        subtitle: `${shortUnitNumber(usage.unitNumber)} ${usage.unitName} · ${formatAres(usage.areaManaged)} · ${formatFrancs(usage.total)}`,
        name: `${usage.usageName} ${usage.unitName}`,
        numbers: [
          usage.usageCode,
          usage.usageCode.replace(/^0/, ""),
          usage.geoId ?? "",
          shortUnitNumber(usage.unitNumber),
        ],
      }));
    const options = {
      keys: ["name", "numbers"],
      threshold: 0.4,
      ignoreLocation: true,
    };
    return {
      unitFuse: new Fuse(unitEntries, options),
      usageFuse: new Fuse(usageEntries, options),
    };
  }, [units, usages]);

  const trimmed = query.trim();
  const unitResults = trimmed
    ? unitFuse
        .search(trimmed, { limit: MAX_RESULTS_PER_GROUP })
        .map((match) => match.item)
    : [];
  const usageResults = trimmed
    ? usageFuse
        .search(trimmed, { limit: MAX_RESULTS_PER_GROUP })
        .map((match) => match.item)
    : [];
  const firstResult = unitResults[0] ?? usageResults[0];

  const choose = (entry: SearchEntry) => {
    onSelect(entry.selection);
    setQuery("");
  };

  const renderGroup = (label: string, entries: SearchEntry[]) =>
    entries.length > 0 && (
      <>
        <li className="px-3 pb-1 pt-2 text-xs font-medium uppercase text-muted-foreground">
          {label}
        </li>
        {entries.map((entry) => (
          <li
            key={
              entry.selection.level === "unit"
                ? entry.selection.unitNumber
                : entry.selection.usageId
            }
          >
            <button
              type="button"
              className="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-muted"
              onClick={() => choose(entry)}
            >
              <span className="text-sm">{entry.title}</span>
              <span className="text-xs text-muted-foreground">
                {entry.subtitle}
              </span>
            </button>
          </li>
        ))}
      </>
    );

  return (
    <div className="absolute left-2 top-2 z-10 w-80 max-w-[calc(100%-4rem)]">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input
          type="search"
          className="bg-background pl-8 shadow-md"
          placeholder={t("directPayments.search.placeholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && firstResult) choose(firstResult);
            if (event.key === "Escape") setQuery("");
          }}
        />
      </div>
      {trimmed && (
        <ul className="mt-1 max-h-80 overflow-y-auto rounded-md border bg-background py-1 shadow-md">
          {renderGroup(t("directPayments.level.units"), unitResults)}
          {renderGroup(t("directPayments.level.usages"), usageResults)}
          {unitResults.length === 0 && usageResults.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              {t("directPayments.search.noResults")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
