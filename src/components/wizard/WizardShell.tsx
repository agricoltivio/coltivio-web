import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/**
 * Progress line ("Schritt 2 von 5 · Konfiguration") + a thin bar. `actions` (e.g. a compact
 * WizardNav) sit underneath it, so the buttons stay at the top on long steps.
 */
export function WizardProgress({
  stepIndex,
  total,
  label,
  actions,
}: {
  stepIndex: number;
  total: number;
  label: string;
  actions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          {t("common.wizardStepOf", { current: stepIndex + 1, total })}
          {" · "}
          <span className="text-foreground">{label}</span>
        </p>
        <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${((stepIndex + 1) / total) * 100}%` }}
          />
        </div>
      </div>
      {actions}
    </div>
  );
}

/**
 * Back / Cancel on the left, Next / Save on the right. `compact`: small buttons, for the
 * `actions` of WizardProgress.
 */
export function WizardNav({
  compact = false,
  isFirst,
  isLast,
  canAdvance,
  saving,
  onBack,
  onCancel,
  onNext,
  onSave,
}: {
  compact?: boolean;
  isFirst: boolean;
  isLast: boolean;
  canAdvance: boolean;
  saving: boolean;
  onBack: () => void;
  onCancel: () => void;
  onNext: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={
        compact
          ? "flex items-center justify-between gap-2"
          : "flex items-center justify-between gap-2 pt-2"
      }
    >
      {isFirst ? (
        <Button
          type="button"
          variant="outline"
          size={compact ? "sm" : "default"}
          onClick={onCancel}
        >
          {t("common.cancel")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size={compact ? "sm" : "default"}
          onClick={onBack}
        >
          {t("common.back")}
        </Button>
      )}
      {isLast ? (
        <Button
          type="button"
          size={compact ? "sm" : "default"}
          onClick={onSave}
          disabled={saving || !canAdvance}
        >
          {t("common.save")}
        </Button>
      ) : (
        <Button
          type="button"
          size={compact ? "sm" : "default"}
          onClick={onNext}
          disabled={!canAdvance}
        >
          {t("common.next")}
        </Button>
      )}
    </div>
  );
}

/** One label / value line of a wizard's summary step, inside a <dl>. */
export function SummaryRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
