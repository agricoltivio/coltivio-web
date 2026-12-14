import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  deletePrecipitation,
  setPrecipitation,
  type PrecipitationMeasurement,
  weatherStationQueryOptions,
} from "@/api/precipitation.queries";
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
import { useConfirmDelete } from "@/components/useConfirmDelete";
import { toLocalDateString } from "@/lib/utils";

// the API's limit for one day
const MAX_AMOUNT_MM = 1000;

function todayString() {
  return toLocalDateString(new Date());
}

/** Enter the precipitation of a day, or change / delete an existing value. One value per day. */
export function PrecipitationDialog({
  open,
  onOpenChange,
  measurement,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // the value being changed; null for a new one
  measurement: PrecipitationMeasurement | null;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { confirmDelete, confirmDeleteDialog } = useConfirmDelete();
  // A value entered by hand can always be deleted. An imported one only when it isn't from the current import
  // station (import off or another station): the next import would bring it back.
  const stationQuery = useQuery(weatherStationQueryOptions());
  const canDelete =
    measurement?.source === "manual" ||
    (measurement?.source === "meteoswiss" &&
      stationQuery.isSuccess &&
      measurement.stationAbbr !== (stationQuery.data?.abbr ?? null));
  const [date, setDate] = useState(todayString());
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");


  const onSaved = () => {
    queryClient.invalidateQueries({ queryKey: ["precipitation"] });
    onOpenChange(false);
  };
  const saveMutation = useMutation({
    mutationFn: () =>
      setPrecipitation(date, {
        amountMm: Number(amount.replace(",", ".")),
        note: note.trim() || null,
      }),
    onSuccess: onSaved,
  });
  const deleteMutation = useMutation({
    mutationFn: () => deletePrecipitation(date),
    onSuccess: onSaved,
  });

  // Start from the edited value (or empty) each time the dialog opens
  useEffect(() => {
    if (!open) return;
    setDate(measurement ? measurement.date.slice(0, 10) : todayString());
    setAmount(measurement ? String(measurement.amountMm) : "");
    setNote(measurement?.note ?? "");
    saveMutation.reset();
    deleteMutation.reset();
    // only when opening, the mutations are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, measurement]);

  const amountNumber = Number(amount.replace(",", "."));
  const amountValid = amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber >= 0 && amountNumber <= MAX_AMOUNT_MM;
  // a typed date isn't limited by the picker's max
  const dateValid = date !== "" && date <= todayString();
  const canSave = dateValid && amountValid;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {measurement ? t("journal.precipitation.edit") : t("journal.precipitation.add")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="precipitation-date">{t("journal.precipitation.date")}</Label>
            <Input
              id="precipitation-date"
              type="date"
              value={date}
              max={todayString()}
              // the day of an existing value is fixed, another day is a new value
              disabled={measurement !== null}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="precipitation-amount">{t("journal.precipitation.amount")}</Label>
            <Input
              id="precipitation-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="precipitation-note" optional>{t("journal.precipitation.note")}</Label>
            <Input id="precipitation-note" value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          {amount.trim() !== "" && !amountValid && (
            <p className="text-sm text-destructive">
              {t("journal.precipitation.amountInvalid", { max: MAX_AMOUNT_MM })}
            </p>
          )}
          {measurement === null && (
            <p className="text-xs text-muted-foreground">{t("journal.precipitation.overwriteInfo")}</p>
          )}
          {(saveMutation.isError || deleteMutation.isError) && (
            <p className="text-sm text-destructive">{t("journal.precipitation.saveFailed")}</p>
          )}
          {measurement?.source === "meteoswiss" && (
            <p className="text-xs text-muted-foreground">{t("journal.precipitation.stationSource")}</p>
          )}
        </div>
        <DialogFooter className="gap-2">
          {/* values of the current station aren't deleted (the import would bring them back); entering a value
              replaces them */}
          {canDelete && (
            <Button
              variant="destructive"
              className="sm:mr-auto"
              disabled={deleteMutation.isPending}
              onClick={() =>
                confirmDelete(() => deleteMutation.mutate(), t("journal.precipitation.deleteConfirm"))
              }
            >
              {t("common.delete")}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!canSave || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            {t("common.save")}
          </Button>
        </DialogFooter>
        {confirmDeleteDialog}
      </DialogContent>
    </Dialog>
  );
}
