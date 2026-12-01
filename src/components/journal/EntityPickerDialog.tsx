import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type PickerItem = { id: string; label: string; description?: string };

/** Pick a plot or an animal from a searchable list (for a new journal entry). */
export function EntityPickerDialog({
  open,
  onOpenChange,
  title,
  items,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  items: PickerItem[];
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(query) ||
        (item.description ?? "").toLowerCase().includes(query),
    );
  }, [items, search]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setSearch("");
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Input
          autoFocus
          placeholder={t("journal.pickerSearch")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="max-h-80 overflow-y-auto rounded-md border">
          {visibleItems.length === 0 ? (
            <p className="p-4 text-center text-sm text-muted-foreground">{t("common.noResults")}</p>
          ) : (
            visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onPick(item.id)}
                className="flex w-full flex-col items-start border-b px-3 py-2 text-left last:border-b-0 hover:bg-muted"
              >
                <span className="font-medium">{item.label}</span>
                {item.description && (
                  <span className="text-xs text-muted-foreground">{item.description}</span>
                )}
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
