import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CameraIcon, HomeIcon, LeafIcon, PawPrintIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  journalEntriesQueryOptions,
  type CombinedJournalEntry,
  type JournalEntryType,
} from "@/api/journal.queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

// Waits for a pause in typing before searching
const SEARCH_DELAY_MS = 300;

const ENTRY_ICONS: Record<JournalEntryType, typeof HomeIcon> = {
  farm: HomeIcon,
  plot: LeafIcon,
  animal: PawPrintIcon,
};

/** Farm, plot and animal entries in one list, grouped by month, with journal chips and search. */
export function JournalEntriesTab() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [selectedTypes, setSelectedTypes] = useState<JournalEntryType[]>([]);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const query = useInfiniteQuery(
    journalEntriesQueryOptions({
      types: selectedTypes.length > 0 ? selectedTypes : undefined,
      search: search || undefined,
    }),
  );
  // An entry added between two page loads moves the offsets: one already shown can come again
  const entries = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages.flatMap((page) => page.entries) ?? []).filter((entry) => {
      const key = `${entry.type}-${entry.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [query.data]);
  const readableTypes = query.data?.pages[0]?.readableTypes ?? [];

  // Month sections, in the order the entries come (newest first)
  const months = useMemo(() => {
    const sections: { key: string; label: string; entries: CombinedJournalEntry[] }[] = [];
    for (const entry of entries) {
      const key = entry.date.slice(0, 7);
      const last = sections[sections.length - 1];
      if (last?.key === key) {
        last.entries.push(entry);
      } else {
        const [year, month] = key.split("-").map(Number);
        sections.push({
          key,
          label: new Date(year, month - 1, 1).toLocaleDateString(i18n.language, {
            month: "long",
            year: "numeric",
          }),
          entries: [entry],
        });
      }
    }
    return sections;
  }, [entries, i18n.language]);

  function toggleType(type: JournalEntryType) {
    setSelectedTypes((previous) =>
      previous.includes(type) ? previous.filter((selected) => selected !== type) : [...previous, type],
    );
  }

  function openEntry(entry: CombinedJournalEntry) {
    if (entry.type === "farm") {
      navigate({ to: "/journal/$entryId", params: { entryId: entry.id } });
    } else if (entry.type === "plot" && entry.plotId) {
      navigate({
        to: "/field-calendar/plots/$plotId/journal/$entryId",
        params: { plotId: entry.plotId, entryId: entry.id },
        search: { from: "diary" },
      });
    } else if (entry.type === "animal" && entry.animalId) {
      navigate({
        to: "/animals/$animalId/journal/$entryId",
        params: { animalId: entry.animalId, entryId: entry.id },
        search: { from: "diary" },
      });
    }
  }

  // What an entry belongs to: the farm, a plot, or an animal (its ear tag only without a name)
  function entryOrigin(entry: CombinedJournalEntry) {
    if (entry.type === "plot") return entry.plotName ?? "";
    if (entry.type === "animal") return entry.animalName || entry.earTagNumber || "";
    return t("journal.originFarm");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {readableTypes.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {readableTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                  selectedTypes.includes(type)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground"
                }`}
              >
                {t(`journal.types.${type}`)}
              </button>
            ))}
          </div>
        )}
        <Input
          className="sm:max-w-xs sm:ml-auto"
          placeholder={t("journal.searchPlaceholder")}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
      </div>

      {query.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : months.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground">
          {query.isError ? t("common.error") : t("journal.noEntries")}
        </div>
      ) : (
        months.map((month) => (
          <section key={month.key} className="space-y-2">
            <h3 className="px-1 text-sm font-semibold text-muted-foreground">{month.label}</h3>
            <div className="divide-y overflow-hidden rounded-lg border bg-card">
              {month.entries.map((entry) => {
                const Icon = ENTRY_ICONS[entry.type];
                return (
                  <button
                    key={`${entry.type}-${entry.id}`}
                    type="button"
                    onClick={() => openEntry(entry)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted/50"
                  >
                    <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{entry.title}</div>
                      <div className="truncate text-sm text-muted-foreground">
                        {[new Date(entry.date).toLocaleDateString(i18n.language, { timeZone: "UTC" }), entryOrigin(entry)]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {entry.content && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{entry.content}</p>
                      )}
                    </div>
                    {entry.imageCount > 0 && (
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <CameraIcon className="size-3.5" />
                        {entry.imageCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}

      {query.isFetchNextPageError && (
        <p className="text-center text-sm text-destructive">{t("common.error")}</p>
      )}
      {query.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            {query.isFetchingNextPage ? <Spinner /> : t("journal.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}
