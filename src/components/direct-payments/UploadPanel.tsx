import { useRef } from "react";
import { Check, Circle, CircleCheck, Info, Lock, Upload } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type {
  ImportedDocument,
  ImportProblem,
} from "@/lib/direct-payments/import-documents";
import { problemText } from "./labels";
import type { DataProvider } from "@/lib/direct-payments/session-store";

// Agricultural information systems the documents come from. Only LAWIS can be read so far.
const PROVIDERS: Array<{ id: DataProvider; available: boolean }> = [
  { id: "lawis", available: true },
  { id: "gelan", available: false },
  { id: "agis", available: false },
];

// What LAWIS delivers; labels and hints in directPayments.upload.requirements.<key>
const LAWIS_REQUIREMENTS: Array<{
  key: string;
  slots: string[];
  required: boolean;
}> = [
  {
    key: "statement",
    slots: ["finalStatement", "mainStatement"],
    required: true,
  },
  { key: "slopeList", slots: ["slopeList"], required: true },
  { key: "cultureList", slots: ["cultureList"], required: false },
  { key: "usageGeometry", slots: ["geometry:lawis-kul"], required: false },
  { key: "unitGeometry", slots: ["geometry:lawis-bwe"], required: false },
  { key: "farmDataSheet", slots: ["farmDataSheet"], required: false },
  { key: "advancePayment", slots: ["advancePayment"], required: false },
];

export const ACCEPTED_FILES = ".pdf,.zip,.shp,.dbf,.prj,.cpg,.shx";

export function UploadPanel({
  provider,
  onProviderChange,
  documents,
  problems,
  busy,
  dragging,
  onFiles,
}: {
  provider: DataProvider;
  onProviderChange: (provider: DataProvider) => void;
  documents: ImportedDocument[];
  problems: ImportProblem[];
  busy: boolean;
  dragging: boolean;
  onFiles: (files: File[]) => void;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadedSlots = new Set(documents.map((document) => document.slot));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <p className="text-muted-foreground">
        {t("directPayments.upload.intro")}
      </p>

      <Alert>
        <Lock className="size-4" />
        <AlertDescription>
          <span>
            <strong>{t("directPayments.upload.privacyTitle")}</strong>{" "}
            {t("directPayments.upload.privacyText")}
          </span>
        </AlertDescription>
      </Alert>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">
          {t("directPayments.upload.providerTitle")}
        </h2>
        <div
          role="radiogroup"
          aria-label={t("directPayments.upload.providerTitle")}
          className="grid gap-2 sm:grid-cols-3"
        >
          {PROVIDERS.map((candidate) => {
            const selected = candidate.id === provider;
            return (
              <button
                key={candidate.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!candidate.available}
                onClick={() => onProviderChange(candidate.id)}
                className={cn(
                  "flex items-start gap-3 rounded-lg border-2 p-3 text-left transition-colors",
                  selected ? "border-primary bg-primary/5" : "border-border",
                  candidate.available
                    ? "hover:border-primary/60"
                    : "cursor-not-allowed opacity-60",
                )}
              >
                {selected ? (
                  <CircleCheck className="mt-0.5 size-5 shrink-0 text-primary" />
                ) : (
                  <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                )}
                {/* name and badge stacked, so longer names like "AGIS / Agate" don't wrap next to the badge */}
                <span className="flex flex-col items-start gap-1.5">
                  <span className="font-medium">
                    {t(`directPayments.upload.providers.${candidate.id}.name`)}
                  </span>
                  <span className="flex">
                    {selected && (
                      <Badge>{t("directPayments.upload.selected")}</Badge>
                    )}
                    {!candidate.available && (
                      <Badge variant="outline">
                        {t("directPayments.upload.comingSoon")}
                      </Badge>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* the readers are built on the documents of the canton of Grisons; help is wanted for other systems */}
      <div className="flex gap-2 rounded-md bg-primary/10 p-3 text-sm text-primary">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          <Trans
            i18nKey="directPayments.upload.testedHint"
            components={{
              mail: (
                <a
                  href="mailto:support@coltivio.ch"
                  className="font-medium underline underline-offset-2"
                />
              ),
            }}
          />
        </span>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors hover:border-primary/60",
          dragging && "border-primary bg-primary/5",
        )}
      >
        {busy ? (
          <Spinner />
        ) : (
          <Upload className="size-8 text-muted-foreground" />
        )}
        <span className="font-medium">
          {busy
            ? t("directPayments.upload.reading")
            : t("directPayments.upload.dropTitle", {
                provider: t(`directPayments.upload.providers.${provider}.name`),
              })}
        </span>
        <span className="text-sm text-muted-foreground">
          {t("directPayments.upload.dropHint")}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        className="hidden"
        onChange={(event) => {
          const files = event.target.files ? [...event.target.files] : [];
          if (files.length > 0) onFiles(files);
          event.target.value = "";
        }}
      />

      <Card>
        <CardContent className="flex flex-col gap-1">
          <h2 className="mb-2 font-medium">
            {t("directPayments.upload.requirementsTitle", {
              provider: t(`directPayments.upload.providers.${provider}.name`),
            })}
          </h2>
          <ul className="flex flex-col gap-2">
            {LAWIS_REQUIREMENTS.map((requirement) => {
              const loaded = requirement.slots.some((slot) =>
                loadedSlots.has(slot),
              );
              return (
                <li
                  key={requirement.key}
                  className="flex items-start gap-3 text-sm"
                >
                  {loaded ? (
                    <Check className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
                  ) : (
                    <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span>
                    <span className="font-medium">
                      {t(
                        `directPayments.upload.requirements.${requirement.key}.label`,
                      )}
                    </span>
                    {!requirement.required && (
                      <span className="text-muted-foreground">
                        {" "}
                        {t("directPayments.upload.optional")}
                      </span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {t(
                        `directPayments.upload.requirements.${requirement.key}.hint`,
                      )}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {problems.length > 0 && (
        <div className="flex flex-col gap-2">
          {problems.map((problem) => (
            <Alert
              key={`${problem.fileName}-${problem.code}`}
              variant="destructive"
            >
              <AlertDescription>
                <span>
                  <strong>{problem.fileName}:</strong> {problemText(t, problem)}
                </span>
              </AlertDescription>
            </Alert>
          ))}
        </div>
      )}
    </div>
  );
}
