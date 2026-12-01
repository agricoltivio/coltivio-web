import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  deletePrecipitation,
  setPrecipitation,
  type PrecipitationMeasurement,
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

// "YYYY-MM-DD" in local time
function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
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
  const [date, setDate] = useState(todayString());
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  // Start from the edited value (or empty) each time the dialog opens
  useEffect(() => {
    if (!open) return;
    setDate(measurement ? measurement.date.slice(0, 10) : todayString());
    setAmount(measurement ? String(measurement.amountMm) : "");
    setNote(measurement?.note ?? "");
  }, [open, measurement]);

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

  const amountNumber = Number(amount.replace(",", "."));
  const canSave = date !== "" && amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber >= 0;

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
            <Label htmlFor="precipitation-note">{t("journal.precipitation.note")}</Label>
            <Input id="precipitation-note" value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          {measurement === null && (
            <p className="text-xs text-muted-foreground">{t("journal.precipitation.overwriteInfo")}</p>
          )}
          {measurement?.source === "meteoswiss" && (
            <p className="text-xs text-muted-foreground">{t("journal.precipitation.stationSource")}</p>
          )}
        </div>
        <DialogFooter className="gap-2">
          {measurement && (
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
