import { createContext, useContext } from "react";
import type {
  CalculationInput,
  CalculationResult,
} from "@/lib/direct-payments/model/calculate";
import type {
  ImportedDocument,
  ImportProblem,
} from "@/lib/direct-payments/import-documents";
import type { FarmDataSheet } from "@/lib/direct-payments/parse/gr/farm-data-sheet";
import type {
  Basemap,
  MapLevel,
  MapView,
} from "@/lib/direct-payments/session-store";

// State shared by the direct payments pages, built by the section layout from the session store
// (session-store.ts) plus the calculation result.
export interface DirectPaymentsState {
  documents: ImportedDocument[];
  problems: ImportProblem[];
  input: CalculationInput;
  result: CalculationResult;
  farmDataSheet: FarmDataSheet | null;
  hasGeometry: boolean;
  fileNamePrefix: string;
  includeFarmLevel: boolean;
  basemap: Basemap;
  setBasemap: (basemap: Basemap) => void;
  level: MapLevel;
  setLevel: (level: MapLevel) => void;
  metricId: string;
  setMetricId: (metricId: string) => void;
  selectedUnitNumber: string | null;
  selectedUsageId: string | null;
  select: (selection: {
    unitNumber: string | null;
    usageId: string | null;
  }) => void;
  mapView: MapView | null;
  setMapView: (view: MapView) => void;
  // incremented to zoom the map to the selection even when it is in view
  focusRequest: number;
  handledFocusRequest: number;
  setHandledFocusRequest: (focusRequest: number) => void;
  requestFocus: () => void;
  resetAll: () => void;
}

export const DirectPaymentsContext = createContext<DirectPaymentsState | null>(
  null,
);

export function useDirectPayments(): DirectPaymentsState {
  const state = useContext(DirectPaymentsContext);
  if (!state)
    throw new Error(
      "useDirectPayments must be used inside the direct payments layout",
    );
  return state;
}
