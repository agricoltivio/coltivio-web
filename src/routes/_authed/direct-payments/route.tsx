import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
} from "@tanstack/react-router";
import { AlertTriangle, FilePlus, Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PageContent } from "@/components/PageContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import {
  DirectPaymentsContext,
  type DirectPaymentsState,
} from "@/components/direct-payments/DirectPaymentsContext";
import {
  ACCEPTED_FILES,
  UploadPanel,
} from "@/components/direct-payments/UploadPanel";
import { calculate } from "@/lib/direct-payments/model/calculate";
import {
  buildCalculationInput,
  importFiles,
} from "@/lib/direct-payments/import-documents";
import {
  updateDirectPaymentsSession,
  useDirectPaymentsSession,
} from "@/lib/direct-payments/session-store";
import { formatFrancs, formatPerAre } from "@/lib/direct-payments/format";

export const Route = createFileRoute("/_authed/direct-payments")({
  component: DirectPaymentsLayout,
});

// Everything is read and calculated in the browser; nothing is sent or stored. The files stay in memory
// (session-store.ts) until a reload or logout.
function DirectPaymentsLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const session = useDirectPaymentsSession();
  const {
    provider,
    documents,
    problems,
    level,
    metricId,
    basemap,
    includeFarmLevel,
    selection,
    mapView,
    focusRequest,
    handledFocusRequest,
  } = session;
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = useCallback(async (files: File[]) => {
    setBusy(true);
    try {
      const imported = await importFiles(files);
      // a document added again replaces the earlier one of the same kind
      updateDirectPaymentsSession((current) => {
        const replacedSlots = new Set(
          imported.documents.map((document) => document.slot),
        );
        return {
          documents: [
            ...current.documents.filter(
              (document) => !replacedSlots.has(document.slot),
            ),
            ...imported.documents,
          ],
          problems: imported.problems,
        };
      });
    } finally {
      setBusy(false);
    }
  }, []);

  // every page of the section accepts dropped files
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      if (event.dataTransfer) void handleFiles([...event.dataTransfer.files]);
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [handleFiles]);

  const input = useMemo(() => buildCalculationInput(documents), [documents]);
  const result = useMemo(() => (input ? calculate(input) : null), [input]);
  const hasAreaList =
    input !== null && (input.slopeList !== null || input.cultureList !== null);
  const providerName = t(`directPayments.upload.providers.${provider}.name`);

  const state: DirectPaymentsState | null = useMemo(() => {
    if (!input || !result || !hasAreaList) return null;
    const statement = input.statement;
    return {
      documents,
      problems,
      input,
      result,
      farmDataSheet:
        documents.flatMap((document) =>
          document.content.kind === "farmDataSheet"
            ? [document.content.farmDataSheet]
            : [],
        )[0] ?? null,
      hasGeometry:
        input.usageGeometries.length > 0 || input.unitGeometries.length > 0,
      fileNamePrefix: `direct-payments-${statement.year ?? ""}-${(statement.farmNumber ?? "farm").replace(/[^\w]+/g, "-")}`,
      includeFarmLevel,
      basemap,
      setBasemap: (nextBasemap) =>
        updateDirectPaymentsSession({ basemap: nextBasemap }),
      level,
      setLevel: (nextLevel) =>
        updateDirectPaymentsSession({ level: nextLevel }),
      metricId,
      setMetricId: (nextMetricId) =>
        updateDirectPaymentsSession({ metricId: nextMetricId }),
      selectedUnitNumber: selection.unitNumber,
      selectedUsageId: selection.usageId,
      select: (nextSelection) =>
        updateDirectPaymentsSession({ selection: nextSelection }),
      mapView,
      setMapView: (view) => updateDirectPaymentsSession({ mapView: view }),
      focusRequest,
      handledFocusRequest,
      setHandledFocusRequest: (request) =>
        updateDirectPaymentsSession({ handledFocusRequest: request }),
      requestFocus: () =>
        updateDirectPaymentsSession((current) => ({
          focusRequest: current.focusRequest + 1,
        })),
      resetAll: () => {
        // the provider and display settings stay, the files and everything tied to them go
        updateDirectPaymentsSession({
          documents: [],
          problems: [],
          selection: { unitNumber: null, usageId: null },
          mapView: null,
        });
        void navigate({ to: "/direct-payments" });
      },
    };
  }, [
    input,
    result,
    hasAreaList,
    documents,
    problems,
    includeFarmLevel,
    basemap,
    level,
    metricId,
    selection,
    mapView,
    focusRequest,
    handledFocusRequest,
    navigate,
  ]);

  // until a statement and an area list are added, every page of the section shows the upload
  if (!state) {
    return (
      <PageContent title={t("directPayments.title")}>
        <UploadPanel
          provider={provider}
          onProviderChange={(nextProvider) =>
            updateDirectPaymentsSession({ provider: nextProvider })
          }
          documents={documents}
          problems={problems}
          busy={busy}
          dragging={dragging}
          onFiles={(files) => void handleFiles(files)}
        />
      </PageContent>
    );
  }

  const statement = state.input.statement;
  const noticeCount = state.result.warnings.length + problems.length;
  const managedArea = state.result.units.reduce(
    (sum, unit) => sum + unit.areaManaged,
    0,
  );

  return (
    <PageContent
      title={t("directPayments.titleWithYear", { year: statement.year ?? "" })}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {t("directPayments.source", { provider: providerName })}
          </Badge>
          {[
            statement.farmNumber,
            statement.kind === "final"
              ? t("directPayments.documents.finalStatement")
              : t("directPayments.documents.mainStatement"),
            formatFrancs(state.result.totalPayments ?? 0),
          ]
            .filter(Boolean)
            .join(" · ")}
          {noticeCount > 0 && (
            <Link
              to="/direct-payments/check"
              className="inline-flex items-center gap-1 text-amber-700 hover:underline dark:text-amber-400"
            >
              <AlertTriangle className="size-3.5" />
              {t("directPayments.noticeCount", { count: noticeCount })}
            </Link>
          )}
        </span>
      }
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch
              id="include-farm-level"
              checked={includeFarmLevel}
              onCheckedChange={(checked) =>
                updateDirectPaymentsSession({ includeFarmLevel: checked })
              }
            />
            <Label htmlFor="include-farm-level">
              {t("directPayments.farmLevel.toggle")}
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("directPayments.farmLevel.toggle")}
                >
                  <Info className="size-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="flex w-80 flex-col gap-2 text-sm">
                <p>
                  {t("directPayments.farmLevel.intro", {
                    amount: formatFrancs(state.result.farmLevelTotal),
                  })}
                </p>
                <p>
                  <strong>{t("directPayments.farmLevel.offTitle")}</strong>{" "}
                  {t("directPayments.farmLevel.off")}
                </p>
                <p>
                  <strong>{t("directPayments.farmLevel.onTitle")}</strong>{" "}
                  {t("directPayments.farmLevel.on", {
                    perAre:
                      managedArea > 0
                        ? formatPerAre(
                            state.result.farmLevelTotal / managedArea,
                          )
                        : "–",
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("directPayments.farmLevel.assumption")}
                </p>
              </PopoverContent>
            </Popover>
          </div>
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
          >
            <FilePlus className="size-4" />
            {t("directPayments.addFiles")}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILES}
            className="hidden"
            onChange={(event) => {
              const files = event.target.files ? [...event.target.files] : [];
              if (files.length > 0) void handleFiles(files);
              event.target.value = "";
            }}
          />
        </div>
      }
    >
      <DirectPaymentsContext.Provider value={state}>
        <Outlet />
      </DirectPaymentsContext.Provider>
    </PageContent>
  );
}
