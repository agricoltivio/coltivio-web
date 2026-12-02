import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, CloudRainIcon, HomeIcon, LeafIcon, PawPrintIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { animalsQueryOptions } from "@/api/animals.queries";
import { plotsQueryOptions } from "@/api/plots.queries";
import { meQueryOptions } from "@/api/user.queries";
import { PageContent } from "@/components/PageContent";
import { EntityPickerDialog } from "@/components/journal/EntityPickerDialog";
import { JournalEntriesTab } from "@/components/journal/JournalEntriesTab";
import { JournalExportDialog } from "@/components/journal/JournalExportDialog";
import { PrecipitationDialog } from "@/components/journal/PrecipitationDialog";
import { PrecipitationTab } from "@/components/journal/PrecipitationTab";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFeatureAccess } from "@/lib/useFeatureAccess";

export const Route = createFileRoute("/_authed/journal/")({
  component: DiaryPage,
});

/**
 * The diary: farm, plot and animal journal entries in one list, and the precipitation with its
 * chart. "Neuer Eintrag" adds any of them.
 */
function DiaryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useQuery(meQueryOptions()).data;
  const isOwner = me?.farmRole === "owner";
  const fieldCalendar = useFeatureAccess("field_calendar");
  const animalAccess = useFeatureAccess("animals");

  // the farm journal is owner-only, plot journals need the field calendar, animal journals the animals
  const canSeeEntries = isOwner || fieldCalendar.canRead || animalAccess.canRead;
  const canSeePrecipitation = fieldCalendar.canRead;
  const [picking, setPicking] = useState<"plot" | "animal" | null>(null);
  const [precipitationOpen, setPrecipitationOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const plotsQuery = useQuery({ ...plotsQueryOptions(), enabled: picking === "plot" });
  const animalsQuery = useQuery({ ...animalsQueryOptions(true), enabled: picking === "animal" });

  type NewEntryKey = "farm" | "plot" | "animal" | "precipitation";
  const newEntryOptions: { key: NewEntryKey; label: string; icon: typeof HomeIcon }[] = [];
  if (isOwner) newEntryOptions.push({ key: "farm", label: t("journal.newEntryFarm"), icon: HomeIcon });
  if (fieldCalendar.canWrite) newEntryOptions.push({ key: "plot", label: t("journal.newEntryPlot"), icon: LeafIcon });
  if (animalAccess.canWrite) {
    newEntryOptions.push({ key: "animal", label: t("journal.newEntryAnimal"), icon: PawPrintIcon });
  }
  if (fieldCalendar.canWrite) {
    newEntryOptions.push({ key: "precipitation", label: t("journal.newEntryPrecipitation"), icon: CloudRainIcon });
  }

  function chooseNewEntry(key: NewEntryKey) {
    if (key === "farm") navigate({ to: "/journal/create" });
    else if (key === "precipitation") setPrecipitationOpen(true);
    else setPicking(key);
  }

  const actions = (
    <div className="flex gap-2">
      {canSeeEntries && (
        <Button variant="outline" onClick={() => setExportOpen(true)}>
          {t("journal.export")}
        </Button>
      )}
      {newEntryOptions.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button>
              {t("journal.newEntry")}
              <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {newEntryOptions.map((option) => (
              <DropdownMenuItem key={option.key} onClick={() => chooseNewEntry(option.key)}>
                <option.icon className="size-4" />
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <PageContent title={t("journal.diaryTitle")} actions={actions}>
      {!canSeeEntries && !canSeePrecipitation ? (
        <div className="py-8 text-center text-muted-foreground">{t("journal.noAccess")}</div>
      ) : canSeeEntries && canSeePrecipitation ? (
        <Tabs defaultValue="entries">
          <TabsList>
            <TabsTrigger value="entries">{t("journal.tabEntries")}</TabsTrigger>
            <TabsTrigger value="precipitation">{t("journal.tabPrecipitation")}</TabsTrigger>
          </TabsList>
          <TabsContent value="entries" className="mt-4">
            <JournalEntriesTab />
          </TabsContent>
          <TabsContent value="precipitation" className="mt-4">
            <PrecipitationTab canEdit={fieldCalendar.canWrite} />
          </TabsContent>
        </Tabs>
      ) : canSeeEntries ? (
        <JournalEntriesTab />
      ) : (
        <PrecipitationTab canEdit={fieldCalendar.canWrite} />
      )}

      <EntityPickerDialog
        open={picking === "plot"}
        onOpenChange={(open) => !open && setPicking(null)}
        title={t("journal.choosePlot")}
        isLoading={plotsQuery.isLoading}
        items={(plotsQuery.data?.result ?? []).map((plot) => ({
          id: plot.id,
          label: plot.name,
          description: plot.localId ?? undefined,
        }))}
        onPick={(plotId) => {
          setPicking(null);
          navigate({
            to: "/field-calendar/plots/$plotId/journal/create",
            params: { plotId },
            search: { from: "diary" },
          });
        }}
      />
      <EntityPickerDialog
        open={picking === "animal"}
        onOpenChange={(open) => !open && setPicking(null)}
        title={t("journal.chooseAnimal")}
        isLoading={animalsQuery.isLoading}
        items={(animalsQuery.data?.result ?? []).map((animal) => ({
          id: animal.id,
          label: animal.name,
          description: animal.earTag?.number ?? undefined,
        }))}
        onPick={(animalId) => {
          setPicking(null);
          navigate({ to: "/animals/$animalId/journal/create", params: { animalId }, search: { from: "diary" } });
        }}
      />
      <PrecipitationDialog open={precipitationOpen} onOpenChange={setPrecipitationOpen} measurement={null} />
      <JournalExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </PageContent>
  );
}
