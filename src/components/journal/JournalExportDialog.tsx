import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { downloadJournalReport } from "@/api/journal.queries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useFeatureAccess } from "@/lib/useFeatureAccess";

/** The diary of a period as PDF: all journals the user can read, plus precipitation. */
export function JournalExportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  const [fromDate, setFromDate] = useState(`${year}-01-01`);
  const [toDate, setToDate] = useState(`${year}-12-31`);
  const [includeImages, setIncludeImages] = useState(true);
  const [includePrecipitation, setIncludePrecipitation] = useState(true);
  // precipitation (chart and table) needs field calendar access
  const canReadPrecipitation = useFeatureAccess("field_calendar").canRead;
  const MAX_EXPORT_YEARS = 5;
  const maxToDate = fromDate ? `${Number(fromDate.slice(0, 4)) + MAX_EXPORT_YEARS}${fromDate.slice(4)}` : "";
  const periodError = !fromDate || !toDate
    ? null
    : toDate < fromDate
      ? t("journal.exportPeriodReversed")
      : toDate >= maxToDate
        ? t("journal.exportPeriodTooLong", { years: MAX_EXPORT_YEARS })
        : null;
  const exportMutation = useMutation({
    mutationFn: () =>
      downloadJournalReport({
        fromDate,
        toDate,
        includeImages,
        includePrecipitation: canReadPrecipitation && includePrecipitation,
      }),
    onSuccess: () => onOpenChange(false),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        // a failed export isn't shown again when the dialog is reopened
        if (nextOpen) exportMutation.reset();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("journal.exportTitle")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="journal-export-from">{t("common.fromDate")}</Label>
              <Input
                id="journal-export-from"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="journal-export-to">{t("common.toDate")}</Label>
              <Input
                id="journal-export-to"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="journal-export-images">{t("journal.exportIncludeImages")}</Label>
            <Switch id="journal-export-images" checked={includeImages} onCheckedChange={setIncludeImages} />
          </div>
          <p className="text-xs text-muted-foreground">{t("journal.exportIncludeImagesInfo")}</p>
          {canReadPrecipitation && (
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="journal-export-precipitation">{t("journal.exportIncludePrecipitation")}</Label>
              <Switch
                id="journal-export-precipitation"
                checked={includePrecipitation}
                onCheckedChange={setIncludePrecipitation}
              />
            </div>
          )}
          {periodError && <p className="text-sm text-destructive">{periodError}</p>}
          {exportMutation.isError && (
            <p className="text-sm text-destructive">{t("journal.exportFailed")}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!fromDate || !toDate || periodError !== null || exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            {t("journal.export")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
