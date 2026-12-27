import { useSyncExternalStore } from "react";
import type { ImportedDocument, ImportProblem } from "./import-documents";

export type DataProvider = "lawis" | "gelan" | "agis";
export type Basemap = "satellite" | "pixelkarte";
export type MapLevel = "unit" | "usage";
export interface MapView {
  longitude: number;
  latitude: number;
  zoom: number;
}

// The imported files and the page state of the direct payments section. Kept in memory only, outside the pages,
// so it survives navigating anywhere in the app; a reload or logging out (clearDirectPaymentsSession) drops it.
export interface DirectPaymentsSession {
  provider: DataProvider;
  documents: ImportedDocument[];
  problems: ImportProblem[];
  level: MapLevel;
  metricId: string;
  basemap: Basemap;
  includeFarmLevel: boolean;
  selection: { unitNumber: string | null; usageId: string | null };
  // last position of the main map, null until the map was shown once
  mapView: MapView | null;
  // zoom requests for the main map (search, "show on map"); handled ones are remembered so returning to the
  // map doesn't zoom again
  focusRequest: number;
  handledFocusRequest: number;
}

const INITIAL_SESSION: DirectPaymentsSession = {
  provider: "lawis",
  documents: [],
  problems: [],
  level: "usage",
  metricId: "perAre",
  basemap: "satellite",
  includeFarmLevel: false,
  selection: { unitNumber: null, usageId: null },
  mapView: null,
  focusRequest: 0,
  handledFocusRequest: 0,
};

let session = INITIAL_SESSION;
const listeners = new Set<() => void>();

export function updateDirectPaymentsSession(
  update:
    | Partial<DirectPaymentsSession>
    | ((current: DirectPaymentsSession) => Partial<DirectPaymentsSession>),
) {
  const changes = typeof update === "function" ? update(session) : update;
  session = { ...session, ...changes };
  for (const listener of listeners) listener();
}

export function clearDirectPaymentsSession() {
  session = INITIAL_SESSION;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDirectPaymentsSession(): DirectPaymentsSession {
  return useSyncExternalStore(subscribe, () => session);
}
