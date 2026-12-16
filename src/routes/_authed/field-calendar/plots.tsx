import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import * as turf from "@turf/turf";
import Fuse from "fuse.js";
import { Archive, ChevronDown, ChevronRight, Home, Layers, List, Plus, Trash2, X } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Map, { AttributionControl, Marker, NavigationControl, Popup } from "react-map-gl/maplibre";
import type { MapRef } from "react-map-gl/maplibre";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { farmQueryOptions } from "@/api/farm.queries";
import {
  plotsQueryOptions,
  useCreatePlotMutation,
  useDeletePlotMutation,
  useMergePlotsMutation,
  useSplitPlotMutation,
  useUpdatePlotMutation,
} from "@/api/plots.queries";
import type { MergePlotsBody, SplitPlotBody } from "@/api/plots.queries";
import { ApiError } from "@/api/apiError";
import { CROP_CATEGORIES } from "@/api/types";
import type { CropCategory, Meadow, Plot } from "@/api/types";
import { apiClient } from "@/api/client";
import { cropsQueryOptions } from "@/api/crops.queries";
import { useRotationDateOrder } from "@/lib/useRotationDateOrder";
import {
  meadowsQueryOptions,
  useUpdateMeadowMutation,
} from "@/api/meadows.queries";
import {
  findMeadowGeometryError,
  mergePlotsIntoMeadowGeometry,
  type MeadowGeometryError,
} from "@/lib/meadowGeometry";
import { Switch } from "@/components/ui/switch";
import { MidpointMarkers } from "@/components/MidpointMarker";
import { insertVertexAfter } from "@/lib/ringMidpoints";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { z } from "zod";
import { PageContent } from "@/components/PageContent";
import { UsageCombobox } from "@/components/UsageCombobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PlotColorModeToggle } from "@/components/PlotColorModeToggle";
import {
  plotIdToColor,
  resolvePlotColor,
  type PlotColorMode,
} from "@/lib/plotColor";
import { mapAttribution } from "@/lib/mapAttribution";
import { useFeatureAccess } from "@/lib/useFeatureAccess";
import { ArchivedAreaPanel } from "@/components/ArchivedAreaPanel";
import { MeadowDetailPanel, MeadowFormDialog } from "@/components/MeadowMapPanels";
import {
  addArchivedAreaLabelLayer,
  addArchivedAreaLayers,
  ARCHIVED_AREA_FILL_LAYER_ID,
  ARCHIVED_AREA_LABELS_SOURCE_ID,
  ARCHIVED_AREA_LAYER_IDS,
  ARCHIVED_AREAS_SOURCE_ID,
  buildArchivedAreaLabelsGeojson,
  buildArchivedAreasGeojson,
} from "@/lib/archivedAreasLayer";

const EMPTY_MAP_STYLE: maplibregl.StyleSpecification = { version: 8, sources: {}, layers: [] };
const VIEWPORT_STORAGE_KEY = "plots-map-viewport";

const EMPTY_GEOJSON: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const SPLIT_PIECE_COLORS = ["#4ade80", "#60a5fa", "#f97316", "#a78bfa"];

type SavedViewport = { lng: number; lat: number; zoom: number };

// --- Mode state machine ---

type SplitTool = "line" | "polygon";

type ViewMode = { type: "view"; selectedPlotId: string | null };
type SplitMode = {
  type: "split";
  plotId: string;
  tool: SplitTool;
  drawnVertices: [number, number][];
  polygonClosed: boolean; // for polygon tool
  splitPolygons: GeoJSON.MultiPolygon[];
};
type MergeMode = { type: "merge"; primaryPlotId: string; selectedPlotIds: string[] };
// What the create/edit modes work on
type ShapeTarget = "plot" | "meadow";
type CreateMode = {
  type: "create";
  target: ShapeTarget;
  drawnVertices: [number, number][];
  closed: boolean;
};
// Meadow from existing plots: tapped plots are merged into one meadow geometry
type MeadowPlotsMode = { type: "meadowPlots"; selectedPlotIds: string[] };
// EditMode stores the exterior ring of each polygon in the MultiPolygon as mutable vertex arrays.
type EditMode = {
  type: "edit";
  target: ShapeTarget;
  targetId: string;
  rings: number[][][];
  geometryChanged: boolean;
};
type MapMode =
  | ViewMode
  | SplitMode
  | MergeMode
  | CreateMode
  | MeadowPlotsMode
  | EditMode;

type MapAction =
  | { type: "SELECT_PLOT"; plotId: string | null }
  | { type: "ENTER_MERGE"; primaryPlotId: string }
  | { type: "TOGGLE_MERGE_PLOT"; plotId: string }
  | { type: "ENTER_SPLIT"; plotId: string }
  | { type: "SET_SPLIT_TOOL"; tool: SplitTool }
  | { type: "ADD_VERTEX"; lngLat: [number, number] } // used in split-line, split-polygon, create
  | { type: "UNDO_VERTEX" }
  | { type: "CLOSE_POLYGON" } // closes the polygon in split-polygon or create mode
  | { type: "SET_SPLIT_POLYGONS"; polygons: GeoJSON.MultiPolygon[] }
  | { type: "ENTER_CREATE"; target: ShapeTarget }
  // Meadow creation: switch between drawing and picking existing plots
  | { type: "SET_MEADOW_SOURCE"; source: "draw" | "plots" }
  | { type: "TOGGLE_MEADOW_PLOT"; plotId: string }
  | { type: "ENTER_EDIT"; target: ShapeTarget; targetId: string; rings: number[][][] }
  | { type: "MOVE_EDIT_VERTEX"; ringIndex: number; vertexIndex: number; lngLat: [number, number] }
  | { type: "MOVE_POLYGON_VERTEX"; index: number; lngLat: [number, number] }
  // midpoint handles insert a point after afterIndex
  | { type: "INSERT_EDIT_VERTEX"; ringIndex: number; afterIndex: number; lngLat: [number, number] }
  | { type: "INSERT_POLYGON_VERTEX"; afterIndex: number; lngLat: [number, number] }
  // selectPlotId: plot to select afterwards, e.g. a new plot when the one the mode started from has no area left
  | { type: "EXIT_MODE"; selectPlotId?: string };

function mapReducer(state: MapMode, action: MapAction): MapMode {
  switch (action.type) {
    case "SELECT_PLOT":
      if (state.type !== "view") return state;
      return { ...state, selectedPlotId: action.plotId };
    case "ENTER_MERGE":
      return { type: "merge", primaryPlotId: action.primaryPlotId, selectedPlotIds: [action.primaryPlotId] };
    case "TOGGLE_MERGE_PLOT":
      if (state.type !== "merge" || action.plotId === state.primaryPlotId) return state;
      return {
        ...state,
        selectedPlotIds: state.selectedPlotIds.includes(action.plotId)
          ? state.selectedPlotIds.filter((id) => id !== action.plotId)
          : [...state.selectedPlotIds, action.plotId],
      };
    case "ENTER_SPLIT":
      return { type: "split", plotId: action.plotId, tool: "line", drawnVertices: [], polygonClosed: false, splitPolygons: [] };
    case "SET_SPLIT_TOOL":
      if (state.type !== "split") return state;
      return { ...state, tool: action.tool, drawnVertices: [], polygonClosed: false };
    case "ADD_VERTEX": {
      if (state.type === "split") {
        // Polygon tool: don't add more vertices once closed
        if (state.tool === "polygon" && state.polygonClosed) return state;
        // Don't clear splitPolygons — pieces stay visible while drawing the next cut
        return { ...state, drawnVertices: [...state.drawnVertices, action.lngLat] };
      }
      if (state.type === "create") {
        if (state.closed) return state;
        return { ...state, drawnVertices: [...state.drawnVertices, action.lngLat] };
      }
      return state;
    }
    case "UNDO_VERTEX": {
      if (state.type === "split") {
        return { ...state, drawnVertices: state.drawnVertices.slice(0, -1), polygonClosed: false, splitPolygons: [] };
      }
      if (state.type === "create") {
        return { ...state, drawnVertices: state.drawnVertices.slice(0, -1), closed: false };
      }
      return state;
    }
    case "CLOSE_POLYGON": {
      if (state.type === "split" && state.tool === "polygon" && state.drawnVertices.length >= 3) {
        return { ...state, polygonClosed: true };
      }
      if (state.type === "create" && state.drawnVertices.length >= 3) {
        return { ...state, closed: true };
      }
      return state;
    }
    case "SET_SPLIT_POLYGONS":
      if (state.type !== "split") return state;
      // Reset drawing state so the user can immediately draw another cut
      return { ...state, splitPolygons: action.polygons, drawnVertices: [], polygonClosed: false };
    case "ENTER_CREATE":
      return { type: "create", target: action.target, drawnVertices: [], closed: false };
    case "SET_MEADOW_SOURCE":
      return action.source === "plots"
        ? { type: "meadowPlots", selectedPlotIds: [] }
        : { type: "create", target: "meadow", drawnVertices: [], closed: false };
    case "TOGGLE_MEADOW_PLOT":
      if (state.type !== "meadowPlots") return state;
      return {
        ...state,
        selectedPlotIds: state.selectedPlotIds.includes(action.plotId)
          ? state.selectedPlotIds.filter((id) => id !== action.plotId)
          : [...state.selectedPlotIds, action.plotId],
      };
    case "ENTER_EDIT":
      return {
        type: "edit",
        target: action.target,
        targetId: action.targetId,
        rings: action.rings,
        geometryChanged: false,
      };
    case "MOVE_EDIT_VERTEX": {
      if (state.type !== "edit") return state;
      const newRings = state.rings.map((ring, rIdx) => {
        if (rIdx !== action.ringIndex) return ring;
        return ring.map((vertex, vIdx) => (vIdx === action.vertexIndex ? action.lngLat : vertex));
      });
      return { ...state, rings: newRings, geometryChanged: true };
    }
    case "INSERT_EDIT_VERTEX": {
      if (state.type !== "edit") return state;
      const newRings = state.rings.map((ring, rIdx) =>
        rIdx === action.ringIndex ? insertVertexAfter(ring, action.afterIndex, action.lngLat) : ring,
      );
      return { ...state, rings: newRings, geometryChanged: true };
    }
    case "INSERT_POLYGON_VERTEX": {
      // only closed outlines have point handles, like MOVE_POLYGON_VERTEX
      if (state.type === "split" && state.tool === "polygon" && state.polygonClosed) {
        return { ...state, drawnVertices: insertVertexAfter(state.drawnVertices, action.afterIndex, action.lngLat) };
      }
      if (state.type === "create" && state.closed) {
        return { ...state, drawnVertices: insertVertexAfter(state.drawnVertices, action.afterIndex, action.lngLat) };
      }
      return state;
    }
    case "MOVE_POLYGON_VERTEX": {
      if (state.type === "split" && state.tool === "polygon") {
        const newVertices = state.drawnVertices.map((v, i) => i === action.index ? action.lngLat : v);
        return { ...state, drawnVertices: newVertices };
      }
      if (state.type === "create") {
        const newVertices = state.drawnVertices.map((v, i) => i === action.index ? action.lngLat : v);
        return { ...state, drawnVertices: newVertices };
      }
      return state;
    }
    case "EXIT_MODE": {
      const returnTo =
        action.selectPlotId ? action.selectPlotId
        : state.type === "split" ? state.plotId
        : state.type === "merge" ? state.primaryPlotId
        : state.type === "edit" && state.target === "plot" ? state.targetId
        : null;
      return { type: "view", selectedPlotId: returnTo };
    }
    default:
      return state;
  }
}

// --- Geometry helpers ---

function readSavedViewport(): SavedViewport | null {
  try {
    const raw = sessionStorage.getItem(VIEWPORT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedViewport) : null;
  } catch {
    return null;
  }
}

// Splits a MultiPolygon by a line using half-plane intersection.
// Works for full cuts, corner cuts, and diagonal cuts.
function splitMultiPolygonByLine(
  multiPolygon: GeoJSON.MultiPolygon,
  line: GeoJSON.LineString,
): GeoJSON.MultiPolygon[] | null {
  const cleanMulti: GeoJSON.MultiPolygon = turf.cleanCoords(turf.clone(multiPolygon));
  const cleanLine: GeoJSON.LineString = turf.cleanCoords(turf.clone(line));
  const flattened = turf.flatten(cleanMulti);
  const lineCoords = cleanLine.coordinates as number[][];

  // Extend the line well beyond the polygon in both directions so the half-planes
  // cover the full plot regardless of where the user drew the line.
  // Use 20× the polygon's diagonal as the extension/offset distance.
  const bbox = turf.bbox(cleanMulti);
  const diagKm = turf.distance(turf.point([bbox[0], bbox[1]]), turf.point([bbox[2], bbox[3]]));
  const extDist = Math.max(diagKm * 20, 10); // km, at least 10km
  const bearing = turf.bearing(turf.point(lineCoords[0]), turf.point(lineCoords[lineCoords.length - 1]));
  const extStart = turf.destination(turf.point(lineCoords[0]), -extDist, bearing, { units: "kilometers" }).geometry.coordinates;
  const extEnd = turf.destination(turf.point(lineCoords[lineCoords.length - 1]), extDist, bearing, { units: "kilometers" }).geometry.coordinates;
  const extCoords = [extStart, ...lineCoords, extEnd];
  const extLineFeature = turf.lineString(extCoords);

  // Build two half-plane polygons — one on each side of the extended line
  const offsetA = turf.lineOffset(extLineFeature, extDist, { units: "kilometers" });
  const offsetB = turf.lineOffset(extLineFeature, -extDist, { units: "kilometers" });
  const coordsA = turf.getCoords(offsetA) as number[][];
  const coordsB = turf.getCoords(offsetB) as number[][];
  const halfPlaneA = turf.polygon([[...extCoords, ...[...coordsA].reverse(), extCoords[0]]]);
  const halfPlaneB = turf.polygon([[...extCoords, ...[...coordsB].reverse(), extCoords[0]]]);

  // Collect pieces for each side
  const sideA: GeoJSON.Polygon["coordinates"][] = [];
  const sideB: GeoJSON.Polygon["coordinates"][] = [];
  let anySplit = false;

  const pushGeom = (target: GeoJSON.Polygon["coordinates"][], geom: GeoJSON.Geometry) => {
    if (geom.type === "Polygon") target.push(geom.coordinates);
    else if (geom.type === "MultiPolygon") for (const c of geom.coordinates) target.push(c);
  };

  for (const feature of flattened.features) {
    const pieceA = turf.intersect(turf.featureCollection([feature, halfPlaneA]));
    const pieceB = turf.intersect(turf.featureCollection([feature, halfPlaneB]));
    const aHasArea = pieceA && turf.area(pieceA) > 0.1;
    const bHasArea = pieceB && turf.area(pieceB) > 0.1;

    if (aHasArea && bHasArea) {
      // Line crossed this sub-polygon → true split
      anySplit = true;
      pushGeom(sideA, pieceA.geometry);
      pushGeom(sideB, pieceB.geometry);
    } else if (aHasArea) {
      pushGeom(sideA, feature.geometry);
    } else if (bHasArea) {
      pushGeom(sideB, feature.geometry);
    }
  }

  if (!anySplit) return null;

  const toMultiPolygon = (coords: GeoJSON.Polygon["coordinates"][]): GeoJSON.MultiPolygon => ({
    type: "MultiPolygon",
    coordinates: coords
      .map((c) => { const t = turf.truncate(turf.polygon(c), { precision: 8 }); try { return turf.cleanCoords(t).geometry.coordinates; } catch { return t.geometry.coordinates; } })
      .filter((c) => { try { return turf.area(turf.polygon(c)) > 0.1; } catch { return false; } }),
  });

  const resultA = toMultiPolygon(sideA);
  const resultB = toMultiPolygon(sideB);
  return resultA.coordinates.length > 0 && resultB.coordinates.length > 0 ? [resultA, resultB] : null;
}

// Ported from coltivio-rn-app/utils/geo-spatials.ts — cuts a drawn polygon out of a MultiPolygon.
function cutPolygonFromMultiPolygon(
  multiPolygon: GeoJSON.MultiPolygon,
  drawnRing: [number, number][], // [lng, lat][], open or closed
): { remaining: GeoJSON.MultiPolygon; extracted: GeoJSON.MultiPolygon } | null {
  if (drawnRing.length < 3) return null;
  const ring = [...drawnRing];
  // Close the ring per GeoJSON spec
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
  const cutPolygon = turf.polygon([ring]);
  const flattened = turf.flatten(multiPolygon);
  const remainingCoords: number[][][][] = [];
  const cutCoords: number[][][][] = [];
  for (const feature of flattened.features) {
    if (!turf.booleanIntersects(feature, cutPolygon)) { remainingCoords.push(feature.geometry.coordinates); continue; }
    const intersection = turf.intersect(turf.featureCollection([feature, cutPolygon]));
    const remainder = turf.difference(turf.featureCollection([feature, cutPolygon]));
    if (!remainder) { cutCoords.push(feature.geometry.coordinates); continue; }
    if (remainder.geometry.type === "Polygon") remainingCoords.push(remainder.geometry.coordinates);
    else if (remainder.geometry.type === "MultiPolygon") for (const c of remainder.geometry.coordinates) remainingCoords.push(c);
    if (intersection) {
      if (intersection.geometry.type === "Polygon") cutCoords.push(intersection.geometry.coordinates);
      else if (intersection.geometry.type === "MultiPolygon") for (const c of intersection.geometry.coordinates) cutCoords.push(c);
    }
  }
  if (cutCoords.length === 0) return null;
  const clean = (coords: number[][][][]) =>
    coords
      .map((c) => { const t = turf.truncate(turf.polygon(c), { precision: 6 }); try { return turf.cleanCoords(t).geometry.coordinates; } catch { return t.geometry.coordinates; } })
      .filter((c) => { try { return turf.area(turf.polygon(c)) > 0.1; } catch { return false; } });
  const cleanedCut = clean(cutCoords);
  if (cleanedCut.length === 0) return null;
  const cleanedRemaining = clean(remainingCoords);
  return {
    remaining: cleanedRemaining.length > 0 ? turf.multiPolygon(cleanedRemaining).geometry : { type: "MultiPolygon", coordinates: [] },
    extracted: turf.multiPolygon(cleanedCut).geometry,
  };
}

// Layers shown (and clickable) on the map, remembered in the browser.
// archived: archived plots and meadows, drawn greyed out and read-only
// parcels: cadastral parcel borders from the official survey, not clickable
type VisibleLayers = { plots: boolean; meadows: boolean; archived: boolean; parcels: boolean };
type SelectedArchivedArea = { kind: "plot" | "meadow"; id: string };
// A click that hits several active areas (e.g. a meadow over plots) lets the user pick one
type AreaChoiceOption = { kind: "plot" | "meadow"; id: string; name: string; size: number };
type AreaChoice = { lngLat: [number, number]; options: AreaChoiceOption[] };
const VISIBLE_LAYERS_STORAGE_KEY = "plots-map-visible-layers";
const DEFAULT_VISIBLE_LAYERS: VisibleLayers = { plots: true, meadows: false, archived: false, parcels: false };

// Parcel borders (RESF) and numbers (OSNR) of the official survey, rendered by geodienste.ch as transparent PNGs.
// The WMS only draws them from a scale of 1:5000, so tiles are requested at 512 px: that halves the scale and the
// lines appear from zoom 16 (at 256 px only from zoom 17), and they are sharper on high-density screens.
// Zoom 15 would need 1024 px tiles (~190 KB each).
const PARCELS_WMS_URL =
  "https://geodienste.ch/db/av_0/deu?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true" +
  "&LAYERS=RESF,OSNR&STYLES=&CRS=EPSG:3857&WIDTH=512&HEIGHT=512&BBOX={bbox-epsg-3857}";
const PARCELS_MIN_ZOOM = 16;

function readVisibleLayers(): VisibleLayers {
  try {
    const raw = localStorage.getItem(VISIBLE_LAYERS_STORAGE_KEY);
    if (!raw) return DEFAULT_VISIBLE_LAYERS;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "plots" in parsed &&
      "meadows" in parsed &&
      typeof parsed.plots === "boolean" &&
      typeof parsed.meadows === "boolean"
    ) {
      // archived and parcels are missing in choices stored before they existed, read as off
      const archived = "archived" in parsed && parsed.archived === true;
      const parcels = "parcels" in parsed && parsed.parcels === true;
      return { plots: parsed.plots, meadows: parsed.meadows, archived, parcels };
    }
  } catch {
    // Storage unavailable or invalid — fall back to the default
  }
  return DEFAULT_VISIBLE_LAYERS;
}

function storeVisibleLayers(layers: VisibleLayers) {
  try {
    localStorage.setItem(VISIBLE_LAYERS_STORAGE_KEY, JSON.stringify(layers));
  } catch {
    // Not persisted, the map still works with the current choice
  }
}

// Tileable diagonal white stripes for the meadow fill, same look as the app
const MEADOW_PATTERN_ID = "meadow-stripes";
function createMeadowStripePattern(): ImageData | null {
  const size = 16;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
      image.data[offset + 3] = (x + y) % 8 < 3 ? 190 : 0;
    }
  }
  return image;
}

// Search params: ?createMeadow=1 opens the map directly in meadow creation
// ?returnToHerdId=…: opened from that herd's schedule; after saving (or cancelling) the
// meadow creation, go back there and hand over the new meadow's id
const plotsSearchSchema = z.object({
  createMeadow: z.coerce.boolean().optional(),
  returnToHerdId: z.string().optional(),
});

export const Route = createFileRoute("/_authed/field-calendar/plots")({
  validateSearch: plotsSearchSchema,
  loader: ({ context: { queryClient } }) => {
    queryClient.ensureQueryData(plotsQueryOptions());
    queryClient.ensureQueryData(farmQueryOptions());
  },
  component: PlotsMap,
});

type BaseLayer = "satellite" | "pixelkarte";
const BASE_LAYERS: BaseLayer[] = ["satellite", "pixelkarte"];

function PlotsMap() {
  const { t, i18n } = useTranslation();
  const [activeLayer, setActiveLayer] = useState<BaseLayer>("satellite");
  const [plotColorMode, setPlotColorMode] = useState<PlotColorMode>("plot");
  const mapRef = useRef<MapRef>(null);
  const [mapReady, setMapReady] = useState(false);
  const hasCentered = useRef(false);
  const { createMeadow, returnToHerdId } = Route.useSearch();
  const navigate = useNavigate();
  // Kept after the search params are cleared below
  const [meadowReturnToHerdId] = useState(returnToHerdId);
  // Only read on load: drop it from the URL so a reload doesn't restart meadow creation
  useEffect(() => {
    if (createMeadow) {
      void navigate({ to: "/field-calendar/plots", search: {}, replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, dispatch] = useReducer(
    mapReducer,
    createMeadow
      ? { type: "create", target: "meadow", drawnVertices: [], closed: false }
      : { type: "view", selectedPlotId: null },
  );
  // Meadows belong to the animals feature (the API requires its permission)
  const { canRead: canReadMeadows, canWrite: canWriteMeadows } = useFeatureAccess("animals");
  const [storedVisibleLayers, setVisibleLayersState] = useState<VisibleLayers>(() =>
    createMeadow ? { ...readVisibleLayers(), meadows: true } : readVisibleLayers(),
  );
  // Without animals access the meadow layer stays off, whatever was stored
  const visibleLayers: VisibleLayers = canReadMeadows
    ? storedVisibleLayers
    : { ...storedVisibleLayers, meadows: false };
  const [selectedMeadowId, setSelectedMeadowId] = useState<string | null>(null);
  const [createMeadowFormOpen, setCreateMeadowFormOpen] = useState(false);
  const [newMeadowGeometry, setNewMeadowGeometry] =
    useState<GeoJSON.MultiPolygon | null>(null);
  const [editMeadowMetaOpen, setEditMeadowMetaOpen] = useState(false);
  const updateMeadowMutation = useUpdateMeadowMutation();
  const meadowsQuery = useQuery({ ...meadowsQueryOptions(), enabled: canReadMeadows });
  const meadows = meadowsQuery.data ?? [];

  // Hiding a layer also clears its selection
  function setVisibleLayers(next: VisibleLayers) {
    if (!next.plots) dispatch({ type: "SELECT_PLOT", plotId: null });
    if (!next.meadows) setSelectedMeadowId(null);
    if (!next.archived) setSelectedArchivedArea(null);
    setVisibleLayersState(next);
    storeVisibleLayers(next);
  }
  const [listOpen, setListOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  // Archived plots and meadows aren't on the map; the list can show them on request
  const [showArchived, setShowArchived] = useState(false);
  const [mergeFormOpen, setMergeFormOpen] = useState(false);
  const [splitFormOpen, setSplitFormOpen] = useState(false);
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [toolError, setToolError] = useState<string | null>(null);
  const savedViewport = useMemo(() => readSavedViewport(), []);

  const updateMutation = useUpdatePlotMutation();

  const farmQuery = useQuery(farmQueryOptions());
  const plotsQuery = useQuery(plotsQueryOptions());
  const farm = farmQuery.data;
  const plots = plotsQuery.data?.result ?? [];

  // Archived plots and meadows, fetched while the list shows them or the archived layer is on
  const archivedNeeded = showArchived || visibleLayers.archived;
  const archivedPlotsQuery = useQuery({ ...plotsQueryOptions(true), enabled: archivedNeeded });
  const archivedMeadowsQuery = useQuery({
    ...meadowsQueryOptions(true),
    enabled: archivedNeeded && canReadMeadows,
  });
  const allArchivedPlots = useMemo(
    () => (archivedPlotsQuery.data?.result ?? []).filter((plot) => plot.archivedAt !== null && plot.size > 0),
    [archivedPlotsQuery.data],
  );
  const allArchivedMeadows = useMemo(
    () => (archivedMeadowsQuery.data ?? []).filter((meadow) => meadow.archivedAt !== null),
    [archivedMeadowsQuery.data],
  );
  // Archived areas aren't part of the map modes; selecting one opens a read-only panel
  const [selectedArchivedArea, setSelectedArchivedArea] = useState<SelectedArchivedArea | null>(null);
  const [areaChoice, setAreaChoice] = useState<AreaChoice | null>(null);
  const selectedArchivedPlot =
    selectedArchivedArea?.kind === "plot"
      ? allArchivedPlots.find((plot) => plot.id === selectedArchivedArea.id) ?? null
      : null;
  const selectedArchivedMeadow =
    selectedArchivedArea?.kind === "meadow"
      ? allArchivedMeadows.find((meadow) => meadow.id === selectedArchivedArea.id) ?? null
      : null;

  const selectedPlotId = mode.type === "view" ? mode.selectedPlotId : null;
  const selectedPlot = useMemo(
    () => (selectedPlotId ? plots.find((p) => p.id === selectedPlotId) ?? null : null),
    [selectedPlotId, plots],
  );

  const mappablePlots = useMemo(() => plots.filter((p) => p.size > 0), [plots]);

  const selectedMeadow = useMemo(
    () =>
      mode.type === "view" && selectedMeadowId
        ? meadows.find((m) => m.id === selectedMeadowId) ?? null
        : null,
    [mode.type, selectedMeadowId, meadows],
  );
  const editingMeadowId =
    mode.type === "edit" && mode.target === "meadow" ? mode.targetId : null;
  // Meadow modes always show meadows, so new ones aren't drawn over existing ones
  const meadowsVisible =
    visibleLayers.meadows ||
    mode.type === "meadowPlots" ||
    (mode.type === "create" && mode.target === "meadow") ||
    editingMeadowId !== null;
  const plotsVisible = visibleLayers.plots || mode.type !== "view";

  const meadowsGeojson = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: meadows
      .filter((meadow) => meadow.id !== editingMeadowId)
      .map((meadow) => ({
        type: "Feature",
        properties: { id: meadow.id, selected: meadow.id === selectedMeadowId ? 1 : 0 },
        geometry: meadow.geometry,
      })),
  }), [meadows, editingMeadowId, selectedMeadowId]);

  // Archived areas of the visible kinds; only in view mode, where they're read-only
  const archivedVisible = visibleLayers.archived && mode.type === "view";
  const archivedAreas = useMemo(
    () => [
      ...(visibleLayers.plots ? allArchivedPlots.map((plot) => ({ kind: "plot" as const, area: plot })) : []),
      ...(visibleLayers.meadows ? allArchivedMeadows.map((meadow) => ({ kind: "meadow" as const, area: meadow })) : []),
    ],
    [visibleLayers.plots, visibleLayers.meadows, allArchivedPlots, allArchivedMeadows],
  );
  const archivedGeojson = useMemo(
    () => buildArchivedAreasGeojson(archivedAreas, selectedArchivedArea?.id ?? null),
    [archivedAreas, selectedArchivedArea],
  );
  const archivedLabelsGeojson = useMemo(() => buildArchivedAreaLabelsGeojson(archivedAreas), [archivedAreas]);

  const meadowsLabelsGeojson = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: meadows
      .filter((meadow) => meadow.id !== editingMeadowId)
      .map((meadow) => ({
        type: "Feature",
        properties: { name: meadow.name },
        geometry: turf.centerOfMass(turf.multiPolygon(meadow.geometry.coordinates)).geometry,
      })),
  }), [meadows, editingMeadowId]);

  // Merged preview of the plots picked for a new meadow — exactly what will be saved
  const meadowPlotsGeometry = useMemo(() => {
    if (mode.type !== "meadowPlots" || mode.selectedPlotIds.length === 0) return null;
    return mergePlotsIntoMeadowGeometry(
      mappablePlots.filter((plot) => mode.selectedPlotIds.includes(plot.id)),
    );
  }, [mode, mappablePlots]);
  const meadowPreviewGeojson = useMemo<GeoJSON.FeatureCollection>(() =>
    meadowPlotsGeometry
      ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: meadowPlotsGeometry }] }
      : EMPTY_GEOJSON,
  [meadowPlotsGeometry]);

  // The plot currently being worked on in split/edit mode
  const activePlot = useMemo(() => {
    const plotId =
      mode.type === "split"
        ? mode.plotId
        : mode.type === "edit" && mode.target === "plot"
          ? mode.targetId
          : null;
    return plotId ? plots.find((p) => p.id === plotId) ?? null : null;
  }, [mode, plots]);

  // In split mode, hide all plots except the target so the cut tools are unambiguous
  const visiblePlots = useMemo(
    () => mode.type === "split" ? mappablePlots.filter((p) => p.id === mode.plotId) : mappablePlots,
    [mode, mappablePlots],
  );

  const geojson = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: visiblePlots.map((plot) => ({
      type: "Feature",
      id: plot.id,
      properties: { id: plot.id, name: plot.name, color: resolvePlotColor(plot, plotColorMode), selected: plot.id === selectedPlotId ? 1 : 0 },
      geometry: plot.geometry,
    })),
  }), [visiblePlots, selectedPlotId, plotColorMode]);

  const labelsGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type === "split") return EMPTY_GEOJSON;
    return {
      type: "FeatureCollection",
      features: visiblePlots.map((plot) => {
        const center = turf.centerOfMass({ type: "Feature", geometry: plot.geometry, properties: {} });
        return { type: "Feature", id: plot.id, properties: { name: plot.name }, geometry: center.geometry };
      }),
    };
  }, [mode.type, visiblePlots]);

  const splitTargetGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "split") return EMPTY_GEOJSON;
    const plot = mappablePlots.find((p) => p.id === mode.plotId);
    if (!plot) return EMPTY_GEOJSON;
    return { type: "FeatureCollection", features: [{ type: "Feature", properties: { id: plot.id }, geometry: plot.geometry }] };
  }, [mode, mappablePlots]);

  const mergeSelectedGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "merge") return EMPTY_GEOJSON;
    return {
      type: "FeatureCollection",
      features: mappablePlots
        .filter((p) => mode.selectedPlotIds.includes(p.id))
        .map((plot) => ({ type: "Feature", properties: { id: plot.id }, geometry: plot.geometry })),
    };
  }, [mode, mappablePlots]);

  // In-progress split line or polygon vertices + connecting lines (open polyline while drawing)
  const splitDrawingGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "split" || mode.drawnVertices.length === 0) return EMPTY_GEOJSON;
    if (mode.tool === "polygon" && mode.polygonClosed) return EMPTY_GEOJSON; // closed → show via splitPolygonPreviewGeojson
    const features: GeoJSON.Feature[] = [];
    if (mode.drawnVertices.length >= 2) {
      features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: mode.drawnVertices } });
    }
    for (const [lng, lat] of mode.drawnVertices) {
      features.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lng, lat] } });
    }
    return { type: "FeatureCollection", features };
  }, [mode]);

  // Closed polygon preview shown after snap-to-close, before applying cut
  const splitPolygonPreviewGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "split" || mode.tool !== "polygon" || !mode.polygonClosed || mode.drawnVertices.length < 3) return EMPTY_GEOJSON;
    const ring = [...mode.drawnVertices, mode.drawnVertices[0]];
    return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }] };
  }, [mode]);

  const splitPolygonsGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "split" || mode.splitPolygons.length < 2) return EMPTY_GEOJSON;
    return {
      type: "FeatureCollection",
      features: mode.splitPolygons.map((polygon, i) => ({
        type: "Feature",
        properties: { color: SPLIT_PIECE_COLORS[i % SPLIT_PIECE_COLORS.length] },
        geometry: polygon,
      })),
    };
  }, [mode]);

  const splitPolygonsLabelsGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "split" || mode.splitPolygons.length < 2) return EMPTY_GEOJSON;
    return {
      type: "FeatureCollection",
      features: mode.splitPolygons.map((polygon, i) => {
        const size = turf.area(polygon);
        const center = turf.centerOfMass({ type: "Feature", geometry: polygon, properties: {} });
        return { type: "Feature", properties: { label: `${(size / 100).toFixed(2)} a`, index: i }, geometry: center.geometry };
      }),
    };
  }, [mode]);

  // In-progress drawing for create mode — open polyline while drawing, hidden once closed
  const createDrawingGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "create" || mode.drawnVertices.length < 1 || mode.closed) return EMPTY_GEOJSON;
    const features: GeoJSON.Feature[] = [
      // LineString needs 2+ coords; skip when only 1 vertex placed
      ...(mode.drawnVertices.length >= 2
        ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: mode.drawnVertices } }]
        : []),
      ...mode.drawnVertices.map(([lng, lat]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [lng, lat] } })),
    ];
    return { type: "FeatureCollection", features };
  }, [mode]);

  // Polygon preview for create mode — only shown after the polygon is closed (mirrors split-polygon behaviour)
  const createPolygonGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "create" || !mode.closed || mode.drawnVertices.length < 3) return EMPTY_GEOJSON;
    const ring = [...mode.drawnVertices, mode.drawnVertices[0]];
    return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }] };
  }, [mode]);

  // Current state of edited rings for the edit mode overlay
  const editRingsGeojson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (mode.type !== "edit") return EMPTY_GEOJSON;
    return {
      type: "FeatureCollection",
      features: mode.rings
        .filter((ring) => ring.length >= 3)
        .map((ring) => {
          const closed = [...ring, ring[0]];
          return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [closed] } };
        }),
    };
  }, [mode]);

  // Only one area is selected at a time: selecting an active plot or meadow (map, list)
  // or leaving view mode closes the archived panel
  useEffect(() => {
    if (selectedPlotId || selectedMeadowId || mode.type !== "view") setSelectedArchivedArea(null);
  }, [selectedPlotId, selectedMeadowId, mode.type]);

  // Fly to selected plot
  useEffect(() => {
    if (!selectedPlotId || !mapRef.current) return;
    const plot = mappablePlots.find((p) => p.id === selectedPlotId);
    if (!plot) return;
    const center = turf.centerOfMass({ type: "Feature", geometry: plot.geometry, properties: {} });
    const [lng, lat] = center.geometry.coordinates;
    mapRef.current.flyTo({ center: [lng, lat], duration: 800 });
  }, [selectedPlotId, mappablePlots]);

  const geojsonRef = useRef(geojson);
  const labelsGeojsonRef = useRef(labelsGeojson);
  const activeLayerRef = useRef(activeLayer);
  const visibleLayersRef = useRef(visibleLayers);
  visibleLayersRef.current = visibleLayers;
  geojsonRef.current = geojson;
  labelsGeojsonRef.current = labelsGeojson;
  activeLayerRef.current = activeLayer;

  const handleMapLoad = (e: maplibregl.MapLibreEvent) => {
    const map = e.target;
    const attribution = mapAttribution(t, i18n.language);

    map.addSource("satellite", { type: "raster", tiles: ["https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg"], tileSize: 256, attribution: attribution.swisstopo });
    map.addLayer({ id: "satellite-layer", type: "raster", source: "satellite", layout: { visibility: activeLayerRef.current === "satellite" ? "visible" : "none" } });
    map.addSource("pixelkarte", { type: "raster", tiles: ["https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg"], tileSize: 256, attribution: attribution.swisstopo });
    map.addLayer({ id: "pixelkarte-layer", type: "raster", source: "pixelkarte", layout: { visibility: activeLayerRef.current === "pixelkarte" ? "visible" : "none" } });

    // Archived plots and meadows, below the active layers
    addArchivedAreaLayers(map);

    map.addSource("plots", { type: "geojson", data: geojsonRef.current, attribution: attribution.cantons });
    map.addSource("plots-labels", { type: "geojson", data: labelsGeojsonRef.current });
    map.addLayer({ id: "plots-fill", type: "fill", source: "plots", paint: { "fill-color": ["case", ["==", ["get", "selected"], 1], "#4ade80", ["get", "color"]], "fill-opacity": 0.5 } });
    map.addLayer({ id: "plots-line", type: "line", source: "plots", paint: { "line-color": ["case", ["==", ["get", "selected"], 1], "#facc15", "#ffffff"], "line-width": ["case", ["==", ["get", "selected"], 1], 3, 1] } });

    // Cadastral parcel borders above the plots, so the borders inside merged plots stay visible.
    // The WMS draws black lines; on the satellite image they are brightened to white.
    map.addSource("parcels", { type: "raster", tiles: [PARCELS_WMS_URL], tileSize: 256, minzoom: PARCELS_MIN_ZOOM, attribution: attribution.cantons });
    map.addLayer({
      id: "parcels-layer",
      type: "raster",
      source: "parcels",
      minzoom: PARCELS_MIN_ZOOM,
      layout: { visibility: visibleLayersRef.current.parcels ? "visible" : "none" },
      paint: { "raster-brightness-min": activeLayerRef.current === "satellite" ? 1 : 0 },
    });

    // Dim target plot during split
    map.addSource("split-target", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "split-target-fill", type: "fill", source: "split-target", paint: { "fill-color": "#ffffff", "fill-opacity": 0.15 } });

    // Amber merge selection
    map.addSource("merge-selected", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "merge-selected-fill", type: "fill", source: "merge-selected", paint: { "fill-color": "#f59e0b", "fill-opacity": 0.5 } });
    map.addLayer({ id: "merge-selected-line", type: "line", source: "merge-selected", paint: { "line-color": "#d97706", "line-width": 2.5 } });

    // Split result preview
    map.addSource("split-polygons", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "split-polygons-fill", type: "fill", source: "split-polygons", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.65 } });
    map.addLayer({ id: "split-polygons-line", type: "line", source: "split-polygons", paint: { "line-color": "#ffffff", "line-width": 2 } });

    // Split polygon-tool closed preview (before cut is applied)
    map.addSource("split-polygon-preview", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "split-polygon-preview-fill", type: "fill", source: "split-polygon-preview", paint: { "fill-color": "#facc15", "fill-opacity": 0.25 } });
    map.addLayer({ id: "split-polygon-preview-line", type: "line", source: "split-polygon-preview", paint: { "line-color": "#facc15", "line-width": 2 } });

    // In-progress split drawing (line/polygon vertices)
    map.addSource("split-drawing", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "split-drawing-line", type: "line", source: "split-drawing", filter: ["==", "$type", "LineString"], paint: { "line-color": "#facc15", "line-width": 2, "line-dasharray": [4, 2] } });
    map.addLayer({ id: "split-drawing-vertices", type: "circle", source: "split-drawing", filter: ["==", "$type", "Point"], paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#000000", "circle-stroke-width": 1.5 } });

    // Create mode drawing
    map.addSource("create-drawing", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "create-drawing-line", type: "line", source: "create-drawing", filter: ["==", "$type", "LineString"], paint: { "line-color": "#34d399", "line-width": 2, "line-dasharray": [4, 2] } });
    map.addLayer({ id: "create-drawing-vertices", type: "circle", source: "create-drawing", filter: ["==", "$type", "Point"], paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#000000", "circle-stroke-width": 1.5 } });

    // Create mode closed polygon preview
    map.addSource("create-polygon", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "create-polygon-fill", type: "fill", source: "create-polygon", paint: { "fill-color": "#34d399", "fill-opacity": 0.4 } });
    map.addLayer({ id: "create-polygon-line", type: "line", source: "create-polygon", paint: { "line-color": "#10b981", "line-width": 2 } });

    // Edit mode rings overlay
    map.addSource("edit-rings", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "edit-rings-line", type: "line", source: "edit-rings", paint: { "line-color": "#3b82f6", "line-width": 2 } });
    map.addLayer({ id: "edit-rings-fill", type: "fill", source: "edit-rings", paint: { "fill-color": "#3b82f6", "fill-opacity": 0.2 } });

    // Meadows: striped fill + outline, above plots
    const stripes = createMeadowStripePattern();
    if (stripes && !map.hasImage(MEADOW_PATTERN_ID)) map.addImage(MEADOW_PATTERN_ID, stripes);
    map.addSource("meadows", { type: "geojson", data: EMPTY_GEOJSON });
    map.addSource("meadows-labels", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "meadows-fill", type: "fill", source: "meadows", paint: { "fill-pattern": MEADOW_PATTERN_ID } });
    map.addLayer({ id: "meadows-line", type: "line", source: "meadows", paint: { "line-color": ["case", ["==", ["get", "selected"], 1], "#facc15", "#82d59d"], "line-width": ["case", ["==", ["get", "selected"], 1], 4, 2.5] } });
    // Merged preview while picking plots for a new meadow
    map.addSource("meadow-preview", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "meadow-preview-fill", type: "fill", source: "meadow-preview", paint: { "fill-color": "#4ade80", "fill-opacity": 0.45 } });
    map.addLayer({ id: "meadow-preview-line", type: "line", source: "meadow-preview", paint: { "line-color": "#facc15", "line-width": 3 } });

    // Labels always on top
    map.addLayer({ id: "plots-label", type: "symbol", source: "plots-labels", layout: { "text-field": ["get", "name"], "text-size": 13 }, paint: { "text-color": "#ffffff", "text-halo-color": "#000000", "text-halo-width": 2, "text-opacity": ["step", ["zoom"], 0, 14, 1] } });
    map.addSource("split-polygons-labels", { type: "geojson", data: EMPTY_GEOJSON });
    map.addLayer({ id: "split-polygons-label", type: "symbol", source: "split-polygons-labels", layout: { "text-field": ["get", "label"], "text-size": 12 }, paint: { "text-color": "#ffffff", "text-halo-color": "#000000", "text-halo-width": 2 } });
    addArchivedAreaLabelLayer(map);
    map.addLayer({ id: "meadows-label", type: "symbol", source: "meadows-labels", layout: { "text-field": ["get", "name"], "text-size": 14 }, paint: { "text-color": "#ffffff", "text-halo-color": "#2a5159", "text-halo-width": 2 } });

    setMapReady(true);
  };

  useEffect(() => {
    if (!mapReady || !mapRef.current || !farm || hasCentered.current || savedViewport) return;
    mapRef.current.jumpTo({ center: [farm.location.coordinates[0], farm.location.coordinates[1]], zoom: 17 });
    hasCentered.current = true;
  }, [mapReady, farm, savedViewport]);

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    const push = (sourceId: string, data: GeoJSON.FeatureCollection) => {
      const source = map.getSource(sourceId);
      if (source instanceof maplibregl.GeoJSONSource) source.setData(data);
    };
    push("plots", geojson);
    push("plots-labels", labelsGeojson);
    push("split-target", splitTargetGeojson);
    push("merge-selected", mergeSelectedGeojson);
    push("split-drawing", splitDrawingGeojson);
    push("split-polygon-preview", splitPolygonPreviewGeojson);
    push("split-polygons", splitPolygonsGeojson);
    push("split-polygons-labels", splitPolygonsLabelsGeojson);
    push("create-drawing", createDrawingGeojson);
    push("create-polygon", createPolygonGeojson);
    push("edit-rings", editRingsGeojson);
    push("meadows", meadowsGeojson);
    push("meadows-labels", meadowsLabelsGeojson);
    push("meadow-preview", meadowPreviewGeojson);
    push(ARCHIVED_AREAS_SOURCE_ID, archivedGeojson);
    push(ARCHIVED_AREA_LABELS_SOURCE_ID, archivedLabelsGeojson);
  }, [
    meadowsGeojson, meadowsLabelsGeojson, meadowPreviewGeojson, archivedGeojson, archivedLabelsGeojson,
    mapReady, geojson, labelsGeojson, splitTargetGeojson, mergeSelectedGeojson,
    splitDrawingGeojson, splitPolygonPreviewGeojson, splitPolygonsGeojson, splitPolygonsLabelsGeojson,
    createDrawingGeojson, createPolygonGeojson, editRingsGeojson,
  ]);

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    map.setLayoutProperty("satellite-layer", "visibility", activeLayer === "satellite" ? "visible" : "none");
    map.setLayoutProperty("pixelkarte-layer", "visibility", activeLayer === "pixelkarte" ? "visible" : "none");
    map.setPaintProperty("parcels-layer", "raster-brightness-min", activeLayer === "satellite" ? 1 : 0);
  }, [mapReady, activeLayer]);

  // Layer visibility follows the layer choice (and meadow modes)
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    const setVisible = (layerId: string, visible: boolean) => {
      if (map.getLayer(layerId)) map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    };
    for (const layerId of ["plots-fill", "plots-line", "plots-label"]) setVisible(layerId, plotsVisible);
    for (const layerId of ["meadows-fill", "meadows-line", "meadows-label"]) setVisible(layerId, meadowsVisible);
    for (const layerId of ARCHIVED_AREA_LAYER_IDS) setVisible(layerId, archivedVisible);
    setVisible("parcels-layer", visibleLayers.parcels);
  }, [mapReady, plotsVisible, meadowsVisible, archivedVisible, visibleLayers.parcels]);

  // Crosshair for drawing modes
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const canvas = mapRef.current.getMap().getCanvas();
    const needsCrosshair = mode.type === "split" || mode.type === "create";
    canvas.style.cursor = needsCrosshair ? "crosshair" : "";
  }, [mapReady, mode.type]);

  const fuse = useMemo(() => new Fuse(plots, { keys: ["name", "localId"], threshold: 0.4 }), [plots]);
  const filteredPlots = useMemo<Plot[]>(() => {
    if (!searchQuery.trim()) return plots;
    return fuse.search(searchQuery).map((r) => r.item);
  }, [fuse, searchQuery, plots]);
  const meadowFuse = useMemo(() => new Fuse(meadows, { keys: ["name"], threshold: 0.4 }), [meadows]);
  const filteredMeadows = useMemo<Meadow[]>(() => {
    if (!searchQuery.trim()) return [...meadows].sort((a, b) => a.name.localeCompare(b.name));
    return meadowFuse.search(searchQuery).map((r) => r.item);
  }, [meadowFuse, searchQuery, meadows]);

  const archivedPlots = useMemo(() => {
    const searchText = searchQuery.trim().toLowerCase();
    return allArchivedPlots
      .filter((plot) => !searchText || plot.name.toLowerCase().includes(searchText))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allArchivedPlots, searchQuery]);
  const archivedMeadows = useMemo(() => {
    const searchText = searchQuery.trim().toLowerCase();
    return allArchivedMeadows
      .filter((meadow) => !searchText || meadow.name.toLowerCase().includes(searchText))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allArchivedMeadows, searchQuery]);

  // From the list: show the archived layer, select the area and fly to it
  function selectArchivedAreaAndFly(area: SelectedArchivedArea, geometry: GeoJSON.MultiPolygon) {
    if (!visibleLayers.archived) setVisibleLayers({ ...visibleLayers, archived: true });
    dispatch({ type: "SELECT_PLOT", plotId: null });
    setSelectedMeadowId(null);
    setSelectedArchivedArea(area);
    setListOpen(false);
    const [lng, lat] = turf.centerOfMass(turf.multiPolygon(geometry.coordinates)).geometry.coordinates;
    mapRef.current?.flyTo({ center: [lng, lat], duration: 800 });
  }

  function selectPlotAndFly(plotId: string) {
    dispatch({ type: "SELECT_PLOT", plotId });
    setListOpen(false);
  }

  function handleCommitSplitLine() {
    if (mode.type !== "split" || mode.tool !== "line" || mode.drawnVertices.length < 2) return;
    const line: GeoJSON.LineString = { type: "LineString", coordinates: mode.drawnVertices };
    // Use existing split pieces as sources for iterative cutting, or fall back to original plot
    const sources: GeoJSON.MultiPolygon[] = mode.splitPolygons.length >= 2
      ? mode.splitPolygons
      : (() => { const p = mappablePlots.find((p) => p.id === mode.plotId); return p ? [p.geometry] : []; })();
    if (sources.length === 0) return;
    const newPieces: GeoJSON.MultiPolygon[] = [];
    let didCut = false;
    for (const geom of sources) {
      const result = splitMultiPolygonByLine(geom, line);
      if (result) {
        newPieces.push(...result);
        didCut = true;
      } else {
        newPieces.push(geom);
      }
    }
    if (!didCut) { setToolError(t("fieldCalendar.plots.split.splitFailed")); return; }
    setToolError(null);
    dispatch({ type: "SET_SPLIT_POLYGONS", polygons: newPieces });
  }

  function handleCommitSplitPolygon() {
    if (mode.type !== "split" || mode.tool !== "polygon" || mode.drawnVertices.length < 3) return;
    // A crossing cut area would be repaired by the API into unexpected sub-plots
    const cutRing = [...mode.drawnVertices, mode.drawnVertices[0]];
    if (isSelfIntersecting({ type: "MultiPolygon", coordinates: [[cutRing]] })) {
      setToolError(t("fieldCalendar.plots.errors.selfIntersecting"));
      return;
    }
    const sources: GeoJSON.MultiPolygon[] = mode.splitPolygons.length >= 2
      ? mode.splitPolygons
      : (() => { const p = mappablePlots.find((p) => p.id === mode.plotId); return p ? [p.geometry] : []; })();
    if (sources.length === 0) return;
    const newPieces: GeoJSON.MultiPolygon[] = [];
    let didCut = false;
    for (const geom of sources) {
      if (!didCut) {
        const result = cutPolygonFromMultiPolygon(geom, mode.drawnVertices);
        if (result) {
          newPieces.push(result.remaining, result.extracted);
          didCut = true;
          continue;
        }
      }
      newPieces.push(geom);
    }
    if (!didCut) { setToolError(t("fieldCalendar.plots.split.splitFailed")); return; }
    setToolError(null);
    dispatch({ type: "SET_SPLIT_POLYGONS", polygons: newPieces });
  }

  function handleSaveShape() {
    if (mode.type !== "edit" || !mode.geometryChanged) return;
    const closeRing = (ring: number[][]) => {
      const closed = [...ring];
      if (closed.length > 0) {
        const [fx, fy] = closed[0];
        const [lx, ly] = closed[closed.length - 1];
        if (fx !== lx || fy !== ly) closed.push([fx, fy]);
      }
      return closed;
    };

    if (mode.target === "meadow") {
      const meadow = meadows.find((m) => m.id === mode.targetId);
      if (!meadow) return;
      // Holes can't be edited; keep them from the saved meadow
      const geometry: GeoJSON.MultiPolygon = {
        type: "MultiPolygon",
        coordinates: mode.rings.map((ring, partIndex) => [
          closeRing(ring),
          ...(meadow.geometry.coordinates[partIndex]?.slice(1) ?? []),
        ]),
      };
      const error = findMeadowGeometryError(
        geometry,
        meadows.filter((m) => m.id !== meadow.id),
      );
      if (error) {
        setToolError(meadowGeometryErrorText(error));
        return;
      }
      updateMeadowMutation.mutate(
        { meadowId: meadow.id, body: { geometry } },
        { onSuccess: () => dispatch({ type: "EXIT_MODE" }) },
      );
      return;
    }

    const plot = plots.find((p) => p.id === mode.targetId);
    if (!plot) return;
    const withHoles = withSavedHoles(mode.rings.map(closeRing), plot.geometry);
    // Parts without an outline (stored degenerate) are dropped instead of being sent as invalid GeoJSON
    const newGeometry: GeoJSON.MultiPolygon = {
      type: "MultiPolygon",
      coordinates: withHoles.coordinates.filter((part) => part[0].length >= 4),
    };
    if (isSelfIntersecting(newGeometry)) {
      setToolError(t("fieldCalendar.plots.errors.selfIntersecting"));
      return;
    }
    const size = Math.round(turf.area(newGeometry));
    updateMutation.mutate(
      { plotId: mode.targetId, body: { geometry: newGeometry, size } },
      {
        onSuccess: () => dispatch({ type: "EXIT_MODE" }),
        onError: (error) => setToolError(plotSaveErrorMessage(error, t)),
      },
    );
  }

  // Cancelling meadow creation started from a herd schedule goes back there
  function exitMeadowCreation() {
    setToolError(null);
    if (meadowReturnToHerdId) {
      void navigate({
        to: "/animals/herds/$herdId",
        params: { herdId: meadowReturnToHerdId },
        search: { resumeSchedule: true },
      });
      return;
    }
    dispatch({ type: "EXIT_MODE" });
  }

  function meadowGeometryErrorText(error: MeadowGeometryError) {
    return error.kind === "self_intersecting"
      ? t("meadows.errors.selfIntersecting")
      : t("meadows.errors.overlaps", { name: error.meadowName });
  }

  // Validates a new meadow geometry and opens the name dialog
  function continueWithMeadowGeometry(geometry: GeoJSON.MultiPolygon) {
    const error = findMeadowGeometryError(geometry, meadows);
    if (error) {
      setToolError(meadowGeometryErrorText(error));
      return;
    }
    setToolError(null);
    setNewMeadowGeometry(geometry);
    setCreateMeadowFormOpen(true);
  }

  // The interactive layers vary by mode so clicks are routed correctly.
  // In view mode every visible layer is clickable; meadows lie above plots.
  const interactiveLayerIds = useMemo((): string[] => {
    if (mode.type === "split" || mode.type === "create" || mode.type === "edit") return [];
    if (mode.type === "merge") return ["plots-fill", "merge-selected-fill"];
    if (mode.type === "meadowPlots") return ["plots-fill"];
    return [
      ...(visibleLayers.plots ? ["plots-fill"] : []),
      ...(visibleLayers.meadows ? ["meadows-fill"] : []),
      ...(visibleLayers.archived ? [ARCHIVED_AREA_FILL_LAYER_ID] : []),
    ];
  }, [mode.type, visibleLayers]);

  // Computed area during create mode (when polygon is closed)
  const createArea = useMemo(() => {
    if (mode.type !== "create" || mode.drawnVertices.length < 3) return 0;
    const ring = [...mode.drawnVertices, mode.drawnVertices[0]];
    try { return turf.area(turf.polygon([ring])); } catch { return 0; }
  }, [mode]);

  return (
    <PageContent
      title={t("fieldCalendar.plots.pageTitle")}
      showBackButton={false}
      actions={
        <>
          <Button asChild size="sm" variant="outline">
            <Link to="/field-calendar/plots/import">{t("fieldCalendar.plots.importButton")}</Link>
          </Button>
          {canWriteMeadows ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={mode.type !== "view"}>
                  {t("fieldCalendar.plots.newArea")}
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => { setSelectedMeadowId(null); dispatch({ type: "ENTER_CREATE", target: "plot" }); }}>
                  {t("fieldCalendar.plots.newAreaPlot")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { setSelectedMeadowId(null); dispatch({ type: "ENTER_CREATE", target: "meadow" }); }}>
                  {t("fieldCalendar.plots.newAreaMeadow")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button size="sm" disabled={mode.type !== "view"} onClick={() => { setSelectedMeadowId(null); dispatch({ type: "ENTER_CREATE", target: "plot" }); }}>
              {t("fieldCalendar.plots.newPlot")}
            </Button>
          )}
        </>
      }
    >
      {plotsQuery.isSuccess && plots.length === 0 && mode.type === "view" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/40 p-4 text-sm">
          <div>
            <div className="font-medium">{t("fieldCalendar.plots.emptyState.title")}</div>
            <div className="text-muted-foreground">{t("fieldCalendar.plots.emptyState.body")}</div>
          </div>
          <Button asChild size="sm">
            <Link to="/field-calendar/plots/import">{t("fieldCalendar.plots.importButton")}</Link>
          </Button>
        </div>
      )}
      <div className="rounded-md border overflow-hidden relative" style={{ height: "calc(100vh - 230px)" }}>
        <Map
          ref={mapRef}
          initialViewState={{ longitude: savedViewport?.lng ?? 8.2, latitude: savedViewport?.lat ?? 46.8, zoom: savedViewport?.zoom ?? 8 }}
          mapStyle={EMPTY_MAP_STYLE}
          onLoad={handleMapLoad}
          attributionControl={false}
          onMoveEnd={(e) => {
            sessionStorage.setItem(VIEWPORT_STORAGE_KEY, JSON.stringify({ lng: e.viewState.longitude, lat: e.viewState.latitude, zoom: e.viewState.zoom }));
          }}
          onClick={(e) => {
            setToolError(null);

            if (mode.type === "split") {
              if (mode.tool === "line") {
                dispatch({ type: "ADD_VERTEX", lngLat: [e.lngLat.lng, e.lngLat.lat] });
                return;
              }
              if (mode.tool === "polygon") {
                if (mode.polygonClosed) return; // closed — only vertex dragging allowed
                // Snap-to-close: if clicking within 20px of the first vertex with 3+ points, close polygon
                if (mode.drawnVertices.length >= 3 && mapRef.current) {
                  const map = mapRef.current.getMap();
                  const firstPx = map.project(mode.drawnVertices[0] as [number, number]);
                  const clickPx = map.project([e.lngLat.lng, e.lngLat.lat]);
                  const dx = firstPx.x - clickPx.x;
                  const dy = firstPx.y - clickPx.y;
                  if (Math.sqrt(dx * dx + dy * dy) < 20) {
                    dispatch({ type: "CLOSE_POLYGON" });
                    return;
                  }
                }
                dispatch({ type: "ADD_VERTEX", lngLat: [e.lngLat.lng, e.lngLat.lat] });
                return;
              }
              return;
            }

            if (mode.type === "create") {
              if (mode.closed) return; // closed — only vertex dragging allowed
              // Snap-to-close: if clicking within 20px of the first vertex with 3+ points, close polygon
              if (mode.drawnVertices.length >= 3 && mapRef.current) {
                const map = mapRef.current.getMap();
                const firstPx = map.project(mode.drawnVertices[0] as [number, number]);
                const clickPx = map.project([e.lngLat.lng, e.lngLat.lat]);
                const dx = firstPx.x - clickPx.x;
                const dy = firstPx.y - clickPx.y;
                if (Math.sqrt(dx * dx + dy * dy) < 20) {
                  dispatch({ type: "CLOSE_POLYGON" });
                  return;
                }
              }
              dispatch({ type: "ADD_VERTEX", lngLat: [e.lngLat.lng, e.lngLat.lat] });
              return;
            }

            const features = e.features ?? [];
            const hit = features.find((f) => f.layer?.id === "plots-fill" || f.layer?.id === "merge-selected-fill");
            const meadowHit = features.find((f) => f.layer?.id === "meadows-fill");
            const archivedHit = features.find((f) => f.layer?.id === ARCHIVED_AREA_FILL_LAYER_ID);
            if (mode.type === "view") {
              setSelectedArchivedArea(null);
              setAreaChoice(null);
              // Several active areas under the click: ask which one instead of guessing
              const hitIds = new Set<string>();
              const options: AreaChoiceOption[] = [];
              for (const feature of features) {
                const featureId = feature.properties?.id;
                if (typeof featureId !== "string" || hitIds.has(featureId)) continue;
                if (feature.layer?.id === "meadows-fill") {
                  const meadow = meadows.find((m) => m.id === featureId);
                  if (meadow) options.push({ kind: "meadow", id: meadow.id, name: meadow.name, size: meadow.size });
                } else if (feature.layer?.id === "plots-fill") {
                  const plot = plots.find((p) => p.id === featureId);
                  if (plot) options.push({ kind: "plot", id: plot.id, name: plot.name, size: plot.size });
                }
                hitIds.add(featureId);
              }
              if (options.length > 1) {
                setSelectedMeadowId(null);
                dispatch({ type: "SELECT_PLOT", plotId: null });
                setAreaChoice({ lngLat: [e.lngLat.lng, e.lngLat.lat], options });
                return;
              }
            }

            if (mode.type === "meadowPlots") {
              const plotId = hit?.properties?.id;
              if (typeof plotId === "string") dispatch({ type: "TOGGLE_MEADOW_PLOT", plotId });
              return;
            }

            // View mode: a meadow is above plots, so a click inside it selects it
            if (mode.type === "view" && meadowHit) {
              const meadowId = meadowHit.properties?.id;
              if (typeof meadowId === "string") {
                dispatch({ type: "SELECT_PLOT", plotId: null });
                setSelectedMeadowId(selectedMeadowId === meadowId ? null : meadowId);
              }
              return;
            }

            if (mode.type === "merge") {
              if (hit) dispatch({ type: "TOGGLE_MERGE_PLOT", plotId: hit.properties?.id as string });
              return;
            }

            // View mode: archived areas lie below the active layers, so they're only hit when nothing else is
            if (mode.type === "view" && !hit && archivedHit) {
              const archivedId = archivedHit.properties?.id;
              const kind = archivedHit.properties?.kind;
              setSelectedMeadowId(null);
              dispatch({ type: "SELECT_PLOT", plotId: null });
              if (typeof archivedId === "string" && (kind === "plot" || kind === "meadow")) {
                setSelectedArchivedArea(
                  selectedArchivedArea?.id === archivedId ? null : { kind, id: archivedId },
                );
              }
              return;
            }

            // View mode
            setSelectedMeadowId(null);
            if (hit) {
              const plotId = hit.properties?.id as string;
              dispatch({ type: "SELECT_PLOT", plotId: selectedPlotId === plotId ? null : plotId });
            } else {
              dispatch({ type: "SELECT_PLOT", plotId: null });
            }
          }}
          interactiveLayerIds={interactiveLayerIds}
          style={{ width: "100%", height: "100%" }}
        >
          {farm && (
            <Marker longitude={farm.location.coordinates[0]} latitude={farm.location.coordinates[1]} anchor="center">
              <div className="bg-white rounded-full p-1.5 shadow-md border border-gray-300 pointer-events-none">
                <Home className="h-4 w-4 text-gray-700" />
              </div>
            </Marker>
          )}

          {mode.type === "view" && areaChoice && (
            <Popup
              longitude={areaChoice.lngLat[0]}
              latitude={areaChoice.lngLat[1]}
              closeOnClick={false}
              closeButton={false}
              onClose={() => setAreaChoice(null)}
              maxWidth="260px"
            >
              <div className="text-gray-900">
                <div className="flex flex-col divide-y divide-gray-200 overflow-hidden rounded-md border border-gray-200">
                  {areaChoice.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className="flex items-center gap-3 bg-white px-2.5 py-2 text-left text-sm transition-colors hover:bg-gray-50 cursor-pointer"
                      onClick={() => {
                        setAreaChoice(null);
                        if (option.kind === "meadow") {
                          setSelectedMeadowId(option.id);
                        } else {
                          dispatch({ type: "SELECT_PLOT", plotId: option.id });
                        }
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{option.name}</span>
                        <span className="block text-xs text-gray-500">
                          {option.kind === "meadow" ? t("fieldCalendar.plots.newAreaMeadow") : t("fieldCalendar.plots.newAreaPlot")}
                        </span>
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-gray-500">{(option.size / 100).toFixed(2)} a</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                    </button>
                  ))}
                </div>
              </div>
            </Popup>
          )}

          {/* Draggable vertex markers for edit mode */}
          {mode.type === "edit" && mode.rings.map((ring, rIdx) =>
            ring.map((vertex, vIdx) => (
              <Marker
                key={`edit-${rIdx}-${vIdx}`}
                longitude={vertex[0]}
                latitude={vertex[1]}
                draggable
                onDragEnd={(e) => {
                  dispatch({ type: "MOVE_EDIT_VERTEX", ringIndex: rIdx, vertexIndex: vIdx, lngLat: [e.lngLat.lng, e.lngLat.lat] });
                  setToolError(null);
                }}
              >
                <div className="w-3 h-3 rounded-full bg-white border-2 border-blue-500 cursor-move shadow" />
              </Marker>
            ))
          )}
          {mode.type === "edit" && mode.rings.map((ring, rIdx) => (
            <MidpointMarkers
              key={`edit-midpoints-${rIdx}`}
              vertices={ring}
              className="border-blue-500"
              onInsert={(afterIndex, insertedLngLat) => {
                dispatch({ type: "INSERT_EDIT_VERTEX", ringIndex: rIdx, afterIndex, lngLat: insertedLngLat });
                setToolError(null);
              }}
            />
          ))}

          {/* Draggable vertex markers for closed polygon (split-area) */}
          {mode.type === "split" && mode.tool === "polygon" && mode.polygonClosed && mode.drawnVertices.map((vertex, i) => (
            <Marker key={`poly-${i}`} longitude={vertex[0]} latitude={vertex[1]} draggable
              onDragEnd={(e) => dispatch({ type: "MOVE_POLYGON_VERTEX", index: i, lngLat: [e.lngLat.lng, e.lngLat.lat] })}>
              <div className="w-3 h-3 rounded-full bg-white border-2 border-yellow-400 cursor-move shadow" />
            </Marker>
          ))}
          {mode.type === "split" && mode.tool === "polygon" && mode.polygonClosed && (
            <MidpointMarkers
              vertices={mode.drawnVertices}
              className="border-yellow-400"
              onInsert={(afterIndex, insertedLngLat) => dispatch({ type: "INSERT_POLYGON_VERTEX", afterIndex, lngLat: insertedLngLat })}
            />
          )}

          {/* Draggable vertex markers for closed polygon (create) */}
          {mode.type === "create" && mode.closed && mode.drawnVertices.map((vertex, i) => (
            <Marker key={`create-${i}`} longitude={vertex[0]} latitude={vertex[1]} draggable
              onDragEnd={(e) => dispatch({ type: "MOVE_POLYGON_VERTEX", index: i, lngLat: [e.lngLat.lng, e.lngLat.lat] })}>
              <div className="w-3 h-3 rounded-full bg-white border-2 border-green-500 cursor-move shadow" />
            </Marker>
          ))}
          {mode.type === "create" && mode.closed && (
            <MidpointMarkers
              vertices={mode.drawnVertices}
              className="border-green-500"
              onInsert={(afterIndex, insertedLngLat) => dispatch({ type: "INSERT_POLYGON_VERTEX", afterIndex, lngLat: insertedLngLat })}
            />
          )}

          <NavigationControl position="top-left" />
          <AttributionControl compact={false} position="bottom-right" />
        </Map>

        {/* Drawing instruction — top center */}
        {((mode.type === "split" && !mode.polygonClosed) || (mode.type === "create" && !mode.closed) || mode.type === "meadowPlots") && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
            <span className="text-xs bg-background/90 backdrop-blur-sm text-muted-foreground rounded-md px-3 py-1.5 border shadow-sm">
              {mode.type === "split" && mode.tool === "line" && (
                mode.drawnVertices.length === 0
                  ? t("fieldCalendar.plots.split.toolbar")
                  : t("fieldCalendar.plots.split.toolbarHasLine", { count: mode.drawnVertices.length })
              )}
              {mode.type === "split" && mode.tool === "polygon" && (
                mode.drawnVertices.length < 3
                  ? t("fieldCalendar.plots.split.toolbarArea")
                  : t("fieldCalendar.plots.split.toolbarAreaReady", { count: mode.drawnVertices.length })
              )}
              {mode.type === "create" && (
                mode.drawnVertices.length < 3
                  ? t("fieldCalendar.plots.create.toolbar")
                  : t("fieldCalendar.plots.create.toolbarReady", { count: mode.drawnVertices.length })
              )}
              {mode.type === "meadowPlots" && t("meadows.selectPlotsInstruction")}
            </span>
          </div>
        )}

        {/* Plot list, layer toggle + color mode toggle */}
        <div className="absolute top-2 right-2 z-10 flex flex-col gap-1">
          <Button variant="outline" size="icon" onClick={() => setListOpen(true)}>
            <List className="h-4 w-4" />
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t("meadows.layers.title")}>
                <Layers className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 space-y-3">
              <div className="text-sm font-medium">{t("meadows.layers.title")}</div>
              <div className="flex rounded-md border overflow-hidden">
                {BASE_LAYERS.map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    onClick={() => setActiveLayer(layer)}
                    className={`flex-1 px-2 py-1 text-xs ${activeLayer === layer ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
                  >
                    {layer === "satellite" ? t("meadows.layers.satellite") : t("meadows.layers.map")}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="layer-plots">{t("meadows.layers.plots")}</Label>
                <Switch
                  id="layer-plots"
                  checked={visibleLayers.plots}
                  onCheckedChange={(checked) => setVisibleLayers({ ...visibleLayers, plots: checked })}
                />
              </div>
              {canReadMeadows && (
                <div className="flex items-center justify-between">
                  <Label htmlFor="layer-meadows">{t("meadows.layers.meadows")}</Label>
                  <Switch
                    id="layer-meadows"
                    checked={visibleLayers.meadows}
                    onCheckedChange={(checked) => setVisibleLayers({ ...visibleLayers, meadows: checked })}
                  />
                </div>
              )}
              <div className="flex items-center justify-between">
                <Label htmlFor="layer-archived">{t("archive.layer")}</Label>
                <Switch
                  id="layer-archived"
                  checked={visibleLayers.archived}
                  onCheckedChange={(checked) => setVisibleLayers({ ...visibleLayers, archived: checked })}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="layer-parcels">{t("meadows.layers.parcels")}</Label>
                <Switch
                  id="layer-parcels"
                  checked={visibleLayers.parcels}
                  onCheckedChange={(checked) => setVisibleLayers({ ...visibleLayers, parcels: checked })}
                />
              </div>
            </PopoverContent>
          </Popover>
          {mode.type === "view" && visibleLayers.plots && (
            <PlotColorModeToggle value={plotColorMode} onChange={setPlotColorMode} />
          )}
        </div>

        {/* Mode toolbar — bottom-center */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5">
          {toolError && (
            <div className="text-xs text-destructive bg-background/95 rounded px-2 py-1 border border-destructive/50">
              {toolError}
            </div>
          )}

          {/* Merge mode */}
          {mode.type === "merge" && (
            <div className="flex items-center gap-2 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-3 py-1.5">
              <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "EXIT_MODE" })}>
                {t("common.cancel")}
              </Button>
              <span className="text-sm text-muted-foreground px-1">
                {t("fieldCalendar.plots.merge.toolbar", { count: mode.selectedPlotIds.length })}
              </span>
              <Button size="sm" disabled={mode.selectedPlotIds.length < 2} onClick={() => setMergeFormOpen(true)}>
                {t("fieldCalendar.plots.merge.confirm", { count: mode.selectedPlotIds.length })}
              </Button>
            </div>
          )}

          {/* Split mode — tool selector + single control bar */}
          {mode.type === "split" && (
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex gap-1 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-2 py-1">
                <Button variant={mode.tool === "line" ? "default" : "ghost"} size="sm" onClick={() => dispatch({ type: "SET_SPLIT_TOOL", tool: "line" })}>
                  {t("fieldCalendar.plots.split.toolLine")}
                </Button>
                <Button variant={mode.tool === "polygon" ? "default" : "ghost"} size="sm" onClick={() => dispatch({ type: "SET_SPLIT_TOOL", tool: "polygon" })}>
                  {t("fieldCalendar.plots.split.toolArea")}
                </Button>
              </div>

              <div className="flex items-center gap-1.5 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-3 py-1.5">
                <Button variant="ghost" size="sm" onClick={() => { dispatch({ type: "EXIT_MODE" }); setToolError(null); }}>
                  {t("common.cancel")}
                </Button>
                {mode.drawnVertices.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => { dispatch({ type: "UNDO_VERTEX" }); setToolError(null); }}>
                    {t("common.back")}
                  </Button>
                )}
                {mode.tool === "line" && (
                  <Button size="sm" disabled={mode.drawnVertices.length < 2} onClick={handleCommitSplitLine}>
                    {t("fieldCalendar.plots.split.applyCut")}
                  </Button>
                )}
                {mode.tool === "polygon" && mode.polygonClosed && (
                  <Button size="sm" onClick={handleCommitSplitPolygon}>
                    {t("fieldCalendar.plots.split.applyCut")}
                  </Button>
                )}
                {mode.splitPolygons.length >= 2 && (
                  <Button size="sm" variant="default" disabled={mode.drawnVertices.length > 0} onClick={() => setSplitFormOpen(true)}>
                    {t("fieldCalendar.plots.split.confirmSplit")}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Create mode */}
          {mode.type === "create" && (
            <div className="flex items-center gap-1.5 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-3 py-1.5">
              <Button variant="ghost" size="sm" onClick={() => mode.target === "meadow" ? exitMeadowCreation() : dispatch({ type: "EXIT_MODE" })}>
                {t("common.cancel")}
              </Button>
              {mode.drawnVertices.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "UNDO_VERTEX" })}>
                  {t("common.back")}
                </Button>
              )}
              {mode.target === "meadow" && mode.drawnVertices.length === 0 && (
                <Button variant="outline" size="sm" onClick={() => dispatch({ type: "SET_MEADOW_SOURCE", source: "plots" })}>
                  {t("meadows.selectPlots")}
                </Button>
              )}
              {mode.closed && (
                <>
                  {createArea > 0 && <span className="text-sm text-muted-foreground px-1">{(createArea / 100).toFixed(2)} a</span>}
                  <Button
                    size="sm"
                    onClick={() => {
                      const ring = [...mode.drawnVertices, mode.drawnVertices[0]];
                      const geometry: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[ring]] };
                      if (mode.target === "meadow") {
                        continueWithMeadowGeometry(geometry);
                      } else if (isSelfIntersecting(geometry)) {
                        setToolError(t("fieldCalendar.plots.errors.selfIntersecting"));
                      } else {
                        setCreateFormOpen(true);
                      }
                    }}
                  >
                    {t("fieldCalendar.plots.create.confirm")}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* Meadow from existing plots */}
          {mode.type === "meadowPlots" && (
            <div className="flex items-center gap-1.5 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-3 py-1.5">
              <Button variant="ghost" size="sm" onClick={exitMeadowCreation}>
                {t("common.cancel")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => dispatch({ type: "SET_MEADOW_SOURCE", source: "draw" })}>
                {t("meadows.drawInstead")}
              </Button>
              <span className="text-sm text-muted-foreground px-1">
                {meadowPlotsGeometry ? `${(turf.area(meadowPlotsGeometry) / 100).toFixed(2)} a` : t("meadows.noPlotsSelected")}
              </span>
              <Button
                size="sm"
                disabled={!meadowPlotsGeometry}
                onClick={() => meadowPlotsGeometry && continueWithMeadowGeometry(meadowPlotsGeometry)}
              >
                {t("fieldCalendar.plots.create.confirm")}
              </Button>
            </div>
          )}

          {/* Edit shape mode */}
          {mode.type === "edit" && (
            <div className="flex items-center gap-2 bg-background/95 backdrop-blur-sm rounded-md border shadow-md px-3 py-1.5">
              <Button variant="ghost" size="sm" onClick={() => { dispatch({ type: "EXIT_MODE" }); setToolError(null); }}>
                {t("common.cancel")}
              </Button>
              <span className="text-sm text-muted-foreground">{t("fieldCalendar.plots.edit.dragInstruction")}</span>
              <Button size="sm" disabled={!mode.geometryChanged || updateMutation.isPending || updateMeadowMutation.isPending} onClick={handleSaveShape}>
                {t("fieldCalendar.plots.edit.saveShape")}
              </Button>
            </div>
          )}
        </div>

        {/* Right-side detail panel */}
        <div className={`absolute top-0 right-0 h-full w-72 bg-background/95 backdrop-blur-sm border-l shadow-lg z-10 transition-transform duration-300 flex flex-col ${selectedPlot || selectedMeadow || selectedArchivedPlot || selectedArchivedMeadow ? "translate-x-0" : "translate-x-full"}`}>
          {selectedArchivedPlot && (
            <ArchivedAreaPanel
              kind="plot"
              area={selectedArchivedPlot}
              onClose={() => setSelectedArchivedArea(null)}
            />
          )}
          {selectedArchivedMeadow && (
            <ArchivedAreaPanel
              kind="meadow"
              area={selectedArchivedMeadow}
              onClose={() => setSelectedArchivedArea(null)}
            />
          )}
          {selectedMeadow && (
            <MeadowDetailPanel
              meadow={selectedMeadow}
              canEdit={canWriteMeadows}
              onClose={() => setSelectedMeadowId(null)}
              onEditMeta={() => setEditMeadowMetaOpen(true)}
              onEditShape={() => {
                setSelectedMeadowId(null);
                dispatch({
                  type: "ENTER_EDIT",
                  target: "meadow",
                  targetId: selectedMeadow.id,
                  rings: selectedMeadow.geometry.coordinates.map((polygon) => withoutClosingPoint(polygon[0])),
                });
              }}
            />
          )}
          {selectedPlot && (
            <PlotDetailPanel
              plot={selectedPlot}
              onClose={() => dispatch({ type: "SELECT_PLOT", plotId: null })}
              dispatch={dispatch}
              onEditMeta={() => setEditMetaOpen(true)}
            />
          )}
        </div>
      </div>

      {/* Searchable plot list */}
      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="right" className="w-80 flex flex-col gap-0 p-0">
          <SheetHeader className="p-4 pb-2">
            <SheetTitle className="sr-only">{t("fieldCalendar.plots.pageTitle")}</SheetTitle>
            <Input placeholder={t("common.search")} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="mt-2" autoFocus />
            <label className="flex items-center gap-2 pt-2 text-sm">
              <Switch checked={showArchived} onCheckedChange={setShowArchived} />
              {t("archive.showArchived")}
            </label>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-1">
            {visibleLayers.plots && visibleLayers.meadows && (
              <div className="px-3 pt-2 text-xs font-semibold text-muted-foreground uppercase">{t("meadows.layers.plots")}</div>
            )}
            {visibleLayers.plots && filteredPlots.map((plot) => (
              <button key={plot.id} className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors" onClick={() => selectPlotAndFly(plot.id)}>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: plotIdToColor(plot.id) }} />
                  <span className="font-medium text-sm truncate">{plot.name}</span>
                </div>
                <div className="text-xs text-muted-foreground ml-5">
                  {(plot.size / 100).toFixed(2)} a
                  {plot.currentCropRotation && ` · ${plot.currentCropRotation.crop.name}`}
                </div>
              </button>
            ))}
            {visibleLayers.meadows && (
              <>
                {visibleLayers.plots && (
                  <div className="px-3 pt-4 text-xs font-semibold text-muted-foreground uppercase">{t("meadows.layers.meadows")}</div>
                )}
                {filteredMeadows.map((meadow) => (
                  <button
                    key={meadow.id}
                    className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors"
                    onClick={() => {
                      dispatch({ type: "SELECT_PLOT", plotId: null });
                      setSelectedMeadowId(meadow.id);
                      setListOpen(false);
                      const [lng, lat] = turf.centerOfMass(turf.multiPolygon(meadow.geometry.coordinates)).geometry.coordinates;
                      mapRef.current?.flyTo({ center: [lng, lat], duration: 800 });
                    }}
                  >
                    <div className="font-medium text-sm truncate">{meadow.name}</div>
                    <div className="text-xs text-muted-foreground">{(meadow.size / 100).toFixed(2)} a</div>
                  </button>
                ))}
              </>
            )}
            {/* Archived: shown on the map's archived layer when picked */}
            {showArchived && (
              <>
                <div className="px-3 pt-4 text-xs font-semibold text-muted-foreground uppercase">{t("archive.archived")}</div>
                {visibleLayers.plots && archivedPlots.map((plot) => (
                  <button
                    key={plot.id}
                    className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors opacity-60"
                    onClick={() => selectArchivedAreaAndFly({ kind: "plot", id: plot.id }, plot.geometry)}
                  >
                    <div className="font-medium text-sm truncate">{plot.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("meadows.layers.plots")} · {(plot.size / 100).toFixed(2)} a
                    </div>
                  </button>
                ))}
                {visibleLayers.meadows && archivedMeadows.map((meadow) => (
                  <button
                    key={meadow.id}
                    className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors opacity-60"
                    onClick={() => selectArchivedAreaAndFly({ kind: "meadow", id: meadow.id }, meadow.geometry)}
                  >
                    <div className="font-medium text-sm truncate">{meadow.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("meadows.layers.meadows")} · {(meadow.size / 100).toFixed(2)} a
                    </div>
                  </button>
                ))}
                {(visibleLayers.plots ? archivedPlots.length : 0) +
                  (visibleLayers.meadows ? archivedMeadows.length : 0) === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground">{t("common.noResults")}</div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {mode.type === "merge" && (
        <MergeFormDialog
          open={mergeFormOpen}
          selectedPlotIds={mode.selectedPlotIds}
          plots={plots}
          onClose={() => setMergeFormOpen(false)}
          onSuccess={(mergedPlotId) => { setMergeFormOpen(false); dispatch({ type: "EXIT_MODE", selectPlotId: mergedPlotId }); }}
        />
      )}

      {mode.type === "split" && mode.splitPolygons.length >= 2 && (
        <SplitFormDialog
          open={splitFormOpen}
          plotId={mode.plotId}
          originalPlot={plots.find((p) => p.id === mode.plotId) ?? null}
          splitPolygons={mode.splitPolygons}
          onClose={() => setSplitFormOpen(false)}
          onSuccess={(firstSubPlotId) => { setSplitFormOpen(false); dispatch({ type: "EXIT_MODE", selectPlotId: firstSubPlotId }); }}
        />
      )}

      {mode.type === "create" && mode.closed && (
        <CreatePlotFormDialog
          open={createFormOpen}
          drawnVertices={mode.drawnVertices}
          area={createArea}
          onClose={() => setCreateFormOpen(false)}
          onSuccess={() => { setCreateFormOpen(false); dispatch({ type: "EXIT_MODE" }); }}
        />
      )}

      {createMeadowFormOpen && newMeadowGeometry && (
        <MeadowFormDialog
          meadow={null}
          geometry={newMeadowGeometry}
          onClose={() => setCreateMeadowFormOpen(false)}
          onSuccess={(meadowId) => {
            if (meadowReturnToHerdId) {
              // Back to the herd schedule, which selects the new meadow
              void navigate({
                to: "/animals/herds/$herdId",
                params: { herdId: meadowReturnToHerdId },
                search: { resumeSchedule: true, createdMeadowId: meadowId },
              });
              return;
            }
            setCreateMeadowFormOpen(false);
            setNewMeadowGeometry(null);
            dispatch({ type: "EXIT_MODE" });
            setVisibleLayers({ ...visibleLayers, meadows: true });
            setSelectedMeadowId(meadowId);
          }}
        />
      )}

      {editMeadowMetaOpen && selectedMeadow && (
        <MeadowFormDialog
          meadow={selectedMeadow}
          geometry={null}
          onClose={() => setEditMeadowMetaOpen(false)}
          onSuccess={() => setEditMeadowMetaOpen(false)}
        />
      )}

      {selectedPlot && (
        <EditMetadataDialog
          open={editMetaOpen}
          plot={selectedPlot}
          onClose={() => setEditMetaOpen(false)}
          onSuccess={() => setEditMetaOpen(false)}
        />
      )}
    </PageContent>
  );
}

function PlotDetailPanel({
  plot,
  onClose,
  dispatch,
  onEditMeta,
}: {
  plot: Plot;
  onClose: () => void;
  dispatch: React.Dispatch<MapAction>;
  onEditMeta: () => void;
}) {
  const { t } = useTranslation();
  const deleteMutation = useDeletePlotMutation();
  // Archiving keeps all entries and is reversible; the plot leaves the map either way
  const archiveMutation = useUpdatePlotMutation();
  const archivePlot = () =>
    archiveMutation.mutate({ plotId: plot.id, body: { archived: true } }, { onSuccess: onClose });
  // Archiving always asks first, also when picked in the delete dialog
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const searchNavLinks = [
    { label: t("fieldCalendar.harvests.title"), to: "/field-calendar/harvests" as const },
    { label: t("fieldCalendar.fertilizerApplications.title"), to: "/field-calendar/fertilizer-applications" as const },
    { label: t("fieldCalendar.tillages.title"), to: "/field-calendar/tillages" as const },
    { label: t("fieldCalendar.cropProtectionApplications.title"), to: "/field-calendar/crop-protection-applications" as const },
  ] as const;

  return (
    <>
      <div className="flex items-center justify-between p-4 border-b">
        <h2 className="font-semibold text-base truncate pr-2">{plot.name}</h2>
        <Button variant="ghost" size="icon" onClick={onClose} className="shrink-0">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.size")}</div>
            <div>{(plot.size / 100).toFixed(2)} a</div>
          </div>
          {plot.localId && (
            <div>
              <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.localId")}</div>
              <div>{plot.localId}</div>
            </div>
          )}
          {/* Always shown: without a code the hint explains where it comes from */}
          <div className="col-span-2">
            <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.usage")}</div>
            <div>{usageLabel(plot.usage, t)}</div>
            <div className="text-xs text-muted-foreground">
              {plot.usage != null ? t("fieldCalendar.plots.usageFromCropRotation") : t("fieldCalendar.plots.usageNone")}
            </div>
          </div>
          {plot.cuttingDate && (
            <div>
              <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.cuttingDate")}</div>
              <div>{new Date(plot.cuttingDate).toLocaleDateString()}</div>
            </div>
          )}
        </div>
        {plot.currentCropRotation && (
          <div>
            <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.currentCrop")}</div>
            <div className="font-medium">{plot.currentCropRotation.crop.name}</div>
          </div>
        )}
        {plot.additionalNotes && (
          <div>
            <div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.additionalNotes")}</div>
            <div className="text-xs whitespace-pre-wrap">{plot.additionalNotes}</div>
          </div>
        )}

        {/* Edit / merge / split actions */}
        <div className="border-t pt-3 flex flex-col gap-2">
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={onEditMeta}>
            {t("fieldCalendar.plots.edit.editInfo")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() =>
              dispatch({
                type: "ENTER_EDIT",
                target: "plot",
                targetId: plot.id,
                rings: plot.geometry.coordinates.map((polygon) => withoutClosingPoint(polygon[0])),
              })
            }
          >
            {t("fieldCalendar.plots.edit.editShape")}
          </Button>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => dispatch({ type: "ENTER_MERGE", primaryPlotId: plot.id })}>
            {t("fieldCalendar.plots.enterMerge")}
          </Button>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => dispatch({ type: "ENTER_SPLIT", plotId: plot.id })}>
            {t("fieldCalendar.plots.enterSplit")}
          </Button>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => setArchiveConfirmOpen(true)}>
            <Archive className="h-4 w-4" />
            {t("archive.archive")}
          </Button>
          <AlertDialog open={archiveConfirmOpen} onOpenChange={setArchiveConfirmOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("archive.plotConfirmTitle", { name: plot.name })}</AlertDialogTitle>
                <AlertDialogDescription>{t("archive.plotInfo")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={archivePlot} disabled={archiveMutation.isPending}>
                  {t("archive.archive")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="w-full justify-start text-destructive hover:text-destructive">
                <Trash2 className="h-4 w-4" />
                {t("fieldCalendar.plots.delete.button")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("fieldCalendar.plots.delete.title", { name: plot.name })}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("fieldCalendar.plots.delete.confirm")} {t("archive.plotDeleteHint")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                {/* The safe alternative, offered right where data would be lost */}
                <AlertDialogAction
                  onClick={() => setArchiveConfirmOpen(true)}
                  disabled={archiveMutation.isPending || deleteMutation.isPending}
                  className="bg-background text-foreground border hover:bg-accent"
                >
                  {t("archive.archive")}
                </AlertDialogAction>
                <AlertDialogAction
                  onClick={() => deleteMutation.mutate(plot.id, { onSuccess: onClose })}
                  disabled={deleteMutation.isPending}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  {t("common.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {deleteMutation.isError && (
            <p className="text-xs text-destructive">{t("fieldCalendar.plots.delete.error")}</p>
          )}
          {archiveMutation.isError && (
            <p className="text-xs text-destructive">{t("common.error")}</p>
          )}
        </div>

        <div className="border-t pt-3 space-y-1">
          <Link to="/field-calendar/plots/$plotId/crop-rotations" params={{ plotId: plot.id }} className="block px-2 py-1.5 rounded hover:bg-accent text-sm transition-colors">
            {t("fieldCalendar.cropRotations.title")}
          </Link>
          {searchNavLinks.map(({ label, to }) => (
            <Link key={to} to={to} search={{ plotId: plot.id, returnTo: "/field-calendar/plots" }} className="block px-2 py-1.5 rounded hover:bg-accent text-sm transition-colors">
              {label}
            </Link>
          ))}
          <Link to="/field-calendar/plots/$plotId/journal" params={{ plotId: plot.id }} search={{ returnTo: "/field-calendar/plots" }} className="block px-2 py-1.5 rounded hover:bg-accent text-sm transition-colors">
            {t("journal.title")}
          </Link>
        </div>

        <Link to="/field-calendar/plots/$plotId" params={{ plotId: plot.id }} className="block w-full">
          <Button className="w-full" size="sm">{t("fieldCalendar.plots.viewDetails")}</Button>
        </Link>
      </div>
    </>
  );
}

function MergeFormDialog({ open, selectedPlotIds, plots, onClose, onSuccess }: {
  open: boolean; selectedPlotIds: string[]; plots: Plot[]; onClose: () => void; onSuccess: (mergedPlotId: string) => void;
}) {
  const { t } = useTranslation();
  const mergeMutation = useMergePlotsMutation();
  useEffect(() => {
    if (open) mergeMutation.reset();
  }, [open]);
  const selectedPlots = useMemo(() => plots.filter((p) => selectedPlotIds.includes(p.id)), [plots, selectedPlotIds]);

  const mergedAreaAres = useMemo(() => {
    if (selectedPlots.length === 0) return 0;
    try {
      let merged = turf.multiPolygon(selectedPlots[0].geometry.coordinates);
      for (let i = 1; i < selectedPlots.length; i++) {
        const other = turf.multiPolygon(selectedPlots[i].geometry.coordinates);
        const union = turf.union(turf.featureCollection([merged, other]));
        if (union) merged = union.geometry.type === "MultiPolygon" ? turf.multiPolygon(union.geometry.coordinates) : turf.multiPolygon([union.geometry.coordinates]);
      }
      return turf.area(merged) / 100;
    } catch { return selectedPlots.reduce((sum, p) => sum + p.size / 100, 0); }
  }, [selectedPlots]);

  const [name, setName] = useState(() => selectedPlots.map((p) => p.localId ?? p.name).join(" + "));
  const [strategy, setStrategy] = useState<"keep_reference" | "delete_and_migrate">("keep_reference");
  const [archiveReference, setArchiveReference] = useState(false);

  useEffect(() => {
    if (open) { setName(selectedPlots.map((p) => p.localId ?? p.name).join(" + ")); setStrategy("keep_reference"); setArchiveReference(false); }
  }, [open, selectedPlots]);

  function handleSubmit() {
    const body: MergePlotsBody = strategy === "delete_and_migrate"
      ? { strategy: "delete_and_migrate", plotIds: selectedPlotIds, name }
      : { strategy: "keep_reference", archiveReference, plotIds: selectedPlotIds, name };
    mergeMutation.mutate(body, { onSuccess: (mergedPlot) => onSuccess(mergedPlot.id) });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{t("fieldCalendar.plots.merge.dialog.title")}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5"><Label>{t("fieldCalendar.plots.merge.dialog.name")}</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label>{t("fieldCalendar.plots.merge.dialog.strategy")}</Label>
            <Select value={strategy} onValueChange={(v) => setStrategy(v as "keep_reference" | "delete_and_migrate")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="keep_reference">{t("fieldCalendar.plots.merge.dialog.strategyKeepReference")}</SelectItem>
                <SelectItem value="delete_and_migrate">{t("fieldCalendar.plots.merge.dialog.strategyDeleteAndMigrate")}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{strategy === "keep_reference" ? t("fieldCalendar.plots.merge.dialog.strategyKeepReferenceInfo") : t("fieldCalendar.plots.merge.dialog.strategyDeleteAndMigrateInfo")}</p>
            {strategy === "delete_and_migrate" && <p className="text-xs text-destructive">{t("fieldCalendar.plots.merge.dialog.deleteWarning")}</p>}
          </div>
          {strategy === "keep_reference" && (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="merge-archive-reference">{t("fieldCalendar.plots.merge.dialog.archiveReference")}</Label>
              <Switch id="merge-archive-reference" checked={archiveReference} onCheckedChange={setArchiveReference} />
            </div>
          )}
          <div><div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.merge.dialog.area")}</div><div className="font-medium">{mergedAreaAres.toFixed(2)} a</div></div>
          <div className="text-xs text-muted-foreground space-y-0.5">{selectedPlots.map((p) => <div key={p.id}>{p.name} — {(p.size / 100).toFixed(2)} a</div>)}</div>
          {mergeMutation.error && (
            <p className="text-sm text-destructive">{plotSaveErrorMessage(mergeMutation.error, t)}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || mergeMutation.isPending}>{t("fieldCalendar.plots.merge.dialog.title")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SPLIT_LETTERS = ["A", "B", "C", "D", "E"];

function SplitFormDialog({ open, plotId, originalPlot, splitPolygons, onClose, onSuccess }: {
  open: boolean; plotId: string; originalPlot: Plot | null; splitPolygons: GeoJSON.MultiPolygon[]; onClose: () => void; onSuccess: (firstSubPlotId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const splitMutation = useSplitPlotMutation();
  const baseName = originalPlot?.name ?? "Plot";
  const [strategy, setStrategy] = useState<"keep_reference" | "delete_and_migrate">("keep_reference");
  const [originalPlotName, setOriginalPlotName] = useState(baseName);
  const [subPlotNames, setSubPlotNames] = useState<string[]>(splitPolygons.map((_, i) => `${baseName} ${SPLIT_LETTERS[i] ?? String(i + 1)}`));
  const [migrateToIndex, setMigrateToIndex] = useState(0);
  const [archiveReference, setArchiveReference] = useState(false);

  useEffect(() => {
    if (open) {
      const base = originalPlot?.name ?? "Plot";
      setOriginalPlotName(base);
      setSubPlotNames(splitPolygons.map((_, i) => `${base} ${SPLIT_LETTERS[i] ?? String(i + 1)}`));
      setStrategy("keep_reference");
      setMigrateToIndex(0);
      setArchiveReference(false);
      splitMutation.reset();
    }
  }, [open, originalPlot, splitPolygons]);

  function handleSubmit() {
    const subPlots = splitPolygons.map((geometry, i) => ({
      geometry: { type: "MultiPolygon" as const, coordinates: geometry.coordinates },
      name: subPlotNames[i] ?? `${baseName} ${SPLIT_LETTERS[i] ?? String(i + 1)}`,
      size: Math.round(turf.area(geometry)),
    }));
    const body: SplitPlotBody = strategy === "delete_and_migrate"
      ? { strategy: "delete_and_migrate", migrateToIndex, subPlots }
      : { strategy: "keep_reference", originalPlotName, archiveReference, subPlots };
    // The original plot has no area left (or is deleted), so the first sub-plot is selected instead
    splitMutation.mutate({ plotId, body }, { onSuccess: (subPlots) => onSuccess(subPlots.result[0]?.id) });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{t("fieldCalendar.plots.split.dialog.title")}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>{t("fieldCalendar.plots.split.dialog.strategy")}</Label>
            <Select value={strategy} onValueChange={(v) => setStrategy(v as "keep_reference" | "delete_and_migrate")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="keep_reference">{t("fieldCalendar.plots.split.dialog.strategyKeepReference")}</SelectItem>
                <SelectItem value="delete_and_migrate">{t("fieldCalendar.plots.split.dialog.strategyDeleteAndMigrate")}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{strategy === "keep_reference" ? t("fieldCalendar.plots.split.dialog.strategyKeepReferenceInfo") : t("fieldCalendar.plots.split.dialog.strategyDeleteAndMigrateInfo")}</p>
          </div>
          {strategy === "keep_reference" && (
            <>
              <div className="space-y-1.5"><Label>{t("fieldCalendar.plots.split.dialog.originalPlotName")}</Label><Input value={originalPlotName} onChange={(e) => setOriginalPlotName(e.target.value)} /></div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="split-archive-reference">{t("fieldCalendar.plots.split.dialog.archiveReference")}</Label>
                <Switch id="split-archive-reference" checked={archiveReference} onCheckedChange={setArchiveReference} />
              </div>
            </>
          )}
          <div className="space-y-2">
            {splitPolygons.map((polygon, i) => {
              const area = turf.area(polygon) / 100;
              return (
                <div key={i} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: SPLIT_PIECE_COLORS[i % SPLIT_PIECE_COLORS.length] }} />
                    <Label className="text-xs">{t("fieldCalendar.plots.split.dialog.subPlot", { letter: SPLIT_LETTERS[i] ?? String(i + 1) })} — {area.toFixed(2)} a</Label>
                    {strategy === "delete_and_migrate" && (
                      <button
                        className={`ml-auto text-xs px-1.5 py-0.5 rounded border transition-colors ${migrateToIndex === i ? "bg-primary text-primary-foreground border-primary" : "border-muted-foreground/30 text-muted-foreground hover:border-primary"}`}
                        onClick={() => setMigrateToIndex(i)}
                      >
                        {t("fieldCalendar.plots.split.dialog.migrateHere")}
                      </button>
                    )}
                  </div>
                  <Input
                    value={subPlotNames[i] ?? ""}
                    onChange={(e) => { const u = [...subPlotNames]; u[i] = e.target.value; setSubPlotNames(u); }}
                  />
                </div>
              );
            })}
          </div>
          {splitMutation.error && (
            <p className="text-sm text-destructive">{plotSaveErrorMessage(splitMutation.error, t)}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={subPlotNames.some((n) => !n.trim()) || splitMutation.isPending}>{t("fieldCalendar.plots.split.confirmSplit")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// GeoJSON rings repeat the first point at the end. In edit mode that would be a second marker on top of the
// first one, and dragging it would move only the copy. handleSaveShape closes the rings again.
function withoutClosingPoint(ring: number[][]): number[][] {
  if (ring.length === 0) return [];
  const [firstX, firstY] = ring[0];
  const [lastX, lastY] = ring[ring.length - 1];
  const openRing = firstX === lastX && firstY === lastY ? ring.slice(0, -1) : ring;
  return openRing.map((coord) => [coord[0], coord[1]]);
}

// Adds the holes of the saved plot (e.g. a stream or pond cut out of it) to the edited outer rings, edit mode
// can't edit holes. A hole the edited outline no longer touches is dropped, it would cut nothing out; a hole that
// crosses the outline is kept, so isSelfIntersecting rejects it.
function withSavedHoles(outerRings: number[][][], savedGeometry: GeoJSON.MultiPolygon): GeoJSON.MultiPolygon {
  return {
    type: "MultiPolygon",
    coordinates: outerRings.map((outerRing, partIndex) => {
      const savedHoles = savedGeometry.coordinates[partIndex]?.slice(1) ?? [];
      if (outerRing.length < 4) return [outerRing, ...savedHoles];
      const outerPolygon = turf.polygon([outerRing]);
      return [outerRing, ...savedHoles.filter((hole) => turf.booleanIntersects(turf.polygon([hole]), outerPolygon))];
    }),
  };
}

// Crossing edges are rejected before saving; the API would repair them into unexpected shapes.
// Checked per part: parts of a merged plot share edges, which kinks() reports on the whole MultiPolygon.
// Duplicate points are removed first: kinks() reports them as crossings, and cut plots can contain them.
function isSelfIntersecting(geometry: GeoJSON.MultiPolygon) {
  return geometry.coordinates.some((part) => {
    try {
      return turf.kinks(turf.cleanCoords(turf.polygon(part))).features.length > 0;
    } catch {
      // The part collapses to a line (no area); the API rejects it with invalid_geometry
      return false;
    }
  });
}

// Message for a failed plot save, specific when the API returned an error code.
// Falls back to the generic message for codes this version doesn't know yet.
function plotSaveErrorMessage(error: Error, t: TFunction) {
  const fallback = t("fieldCalendar.plots.errors.saveFailed");
  return error instanceof ApiError && error.code
    ? t(`fieldCalendar.plots.errors.${error.code}`, { defaultValue: fallback })
    : fallback;
}

// "label (code)", the code alone as label when it has no translation, a dash without a code
function usageLabel(usage: number | null, t: TFunction): string {
  if (usage == null) return "–";
  return `${t(`fieldCalendar.plots.usageCodes.${usage}`, { defaultValue: String(usage) })} (${usage})`;
}

function CreatePlotFormDialog({ open, drawnVertices, area, onClose, onSuccess }: {
  open: boolean; drawnVertices: [number, number][]; area: number; onClose: () => void; onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const createMutation = useCreatePlotMutation();
  const cropsQuery = useQuery(cropsQueryOptions());
  const crops = cropsQuery.data?.result ?? [];
  const [name, setName] = useState("");
  const [localId, setLocalId] = useState("");
  const [cuttingDate, setCuttingDate] = useState("");
  const [notes, setNotes] = useState("");

  // Crop rotation created together with the plot. Defaults: this year, repeating every year.
  const currentYear = new Date().getFullYear();
  const [cropId, setCropId] = useState("");
  const [createRotation, setCreateRotation] = useState(false);
  const [fromDate, setFromDate] = useState(`${currentYear}-01-01`);
  const [toDate, setToDate] = useState(`${currentYear}-12-31`);
  const [repeatYearly, setRepeatYearly] = useState(true);
  // "" = no usage code
  const [rotationUsage, setRotationUsage] = useState("");
  const [newCropOpen, setNewCropOpen] = useState(false);
  const [newCropName, setNewCropName] = useState("");
  const [newCropCategory, setNewCropCategory] = useState<CropCategory>("grass");

  useEffect(() => {
    if (open) {
      setName(""); setLocalId(""); setCuttingDate(""); setNotes(""); createMutation.reset();
      setCropId(""); setCreateRotation(false); setFromDate(`${currentYear}-01-01`); setToDate(`${currentYear}-12-31`);
      setRepeatYearly(true); setRotationUsage(""); createCropMutation.reset();
    }
  }, [open]);

  // Picking a crop turns the rotation on and preselects the crop's default usage code
  function selectCrop(selectedCropId: string, cropUsage: number | null | undefined) {
    setCropId(selectedCropId);
    setCreateRotation(true);
    setRotationUsage(cropUsage != null ? String(cropUsage) : "");
  }

  const createCropMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.POST("/v1/crops", { body: { name: newCropName.trim(), category: newCropCategory } });
      if (response.error) throw new Error("Failed to create crop");
      return response.data.data;
    },
    onSuccess: (newCrop) => {
      // in the list right away, so the select shows it before the refetch
      queryClient.setQueryData(cropsQueryOptions().queryKey, (old) => {
        if (!old) return old;
        return { ...old, result: [...old.result, newCrop] };
      });
      void queryClient.invalidateQueries({ queryKey: cropsQueryOptions().queryKey });
      selectCrop(newCrop.id, newCrop.usage);
      setNewCropOpen(false);
      setNewCropName("");
    },
  });

  // Dates stay in order and a yearly repeat ends before the next one starts (see useRotationDateOrder)
  const { changeFromDate, changeToDate, dateOrderError } = useRotationDateOrder({
    fromDate,
    toDate,
    untilDate: "",
    hasRecurrence: repeatYearly,
    recurrenceInterval: "1",
    hasUntil: false,
    setFromDate,
    setToDate,
    setUntilDate: () => {},
  });
  const rotationIncomplete = createRotation && (!cropId || !fromDate || !toDate || dateOrderError !== null);

  function handleSubmit() {
    const ring = [...drawnVertices, drawnVertices[0]];
    const geometry: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[ring]] };
    createMutation.mutate(
      {
        name: name.trim(),
        geometry,
        size: Math.round(area),
        localId: localId.trim() || undefined,
        cuttingDate: cuttingDate ? cuttingDate : null,
        additionalNotes: notes.trim() || undefined,
        cropRotation: createRotation
          ? {
              cropId,
              fromDate,
              toDate,
              // sent explicitly, also "none": the field starts with the crop's default
              usage: rotationUsage ? Number(rotationUsage) : null,
              recurrence: repeatYearly ? { interval: 1 } : undefined,
            }
          : undefined,
      },
      { onSuccess },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("fieldCalendar.plots.create.dialog.title")}</DialogTitle></DialogHeader>
        <div className="min-w-0 space-y-4 py-2">
          <div className="space-y-1.5"><Label>{t("fieldCalendar.plots.create.dialog.name")}</Label><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
          <div className="space-y-1.5"><Label optional>{t("fieldCalendar.plots.localId")}</Label><Input value={localId} onChange={(e) => setLocalId(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label optional>{t("fieldCalendar.plots.cuttingDate")}</Label>
            <Input type="date" value={cuttingDate} onChange={(e) => setCuttingDate(e.target.value)} />
          </div>
          <div><div className="text-xs text-muted-foreground">{t("fieldCalendar.plots.size")}</div><div className="font-medium">{(area / 100).toFixed(2)} a</div></div>
          <div className="space-y-1.5"><Label optional>{t("fieldCalendar.plots.additionalNotes")}</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>

          {/* Crop rotation in its own box: separate from the plot's own fields */}
          <div className="space-y-3 rounded-lg border bg-muted/40 p-3">
            <div>
              <div className="font-medium">{t("fieldCalendar.plots.rotation.title")}</div>
              <p className="text-xs text-muted-foreground">{t("fieldCalendar.plots.rotation.hint")}</p>
            </div>
            <div className="space-y-1.5">
              <Label>{t("fieldCalendar.cropRotations.crop")}</Label>
              <div className="flex gap-1">
                <div className="min-w-0 flex-1">
                  <Select
                    value={cropId}
                    onValueChange={(value) => {
                      if (value) selectCrop(value, crops.find((crop) => crop.id === value)?.usage);
                    }}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder={t("fieldCalendar.cropRotations.selectCrop")} /></SelectTrigger>
                    <SelectContent>
                      {crops.map((crop) => <SelectItem key={crop.id} value={crop.id}>{crop.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="button" variant="outline" size="icon" aria-label={t("crops.createCrop")} onClick={() => { createCropMutation.reset(); setNewCropOpen(true); }}>
                  <Plus className="size-4" />
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="create-rotation">{t("fieldCalendar.plots.rotation.create")}</Label>
              <Switch id="create-rotation" checked={createRotation} onCheckedChange={setCreateRotation} />
            </div>
            {createRotation && !cropId && (
              <p className="text-sm text-destructive">{t("fieldCalendar.plots.rotation.selectCrop")}</p>
            )}
            {createRotation && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label>{t("fieldCalendar.plots.rotation.from")}</Label>
                    <Input type="date" value={fromDate} onChange={(e) => changeFromDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("fieldCalendar.plots.rotation.to")}</Label>
                    <Input type="date" value={toDate} min={fromDate} onChange={(e) => changeToDate(e.target.value)} />
                  </div>
                </div>
                {dateOrderError && <p className="text-sm text-destructive">{dateOrderError}</p>}
                <UsageCombobox value={rotationUsage} onChange={setRotationUsage} />
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="repeat-yearly">{t("fieldCalendar.plots.rotation.repeatYearly")}</Label>
                  <Switch id="repeat-yearly" checked={repeatYearly} onCheckedChange={setRepeatYearly} />
                </div>
              </>
            )}
          </div>

          {createMutation.error && (
            <p className="text-sm text-destructive">{plotSaveErrorMessage(createMutation.error, t)}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || rotationIncomplete || createMutation.isPending}>{t("common.save")}</Button>
        </DialogFooter>
      </DialogContent>

      {/* Inline: a new crop with name and category, the rest can be completed on the crops page */}
      <Dialog open={newCropOpen} onOpenChange={setNewCropOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{t("crops.createCrop")}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label>{t("crops.name")}</Label><Input value={newCropName} onChange={(e) => setNewCropName(e.target.value)} autoFocus /></div>
            <div className="space-y-1.5">
              <Label>{t("crops.category")}</Label>
              <Select
                value={newCropCategory}
                onValueChange={(value) => {
                  const category = CROP_CATEGORIES.find((candidate) => candidate === value);
                  if (category) setNewCropCategory(category);
                }}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CROP_CATEGORIES.map((category) => <SelectItem key={category} value={category}>{t(`crops.categories.${category}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {createCropMutation.isError && <p className="text-sm text-destructive">{t("common.saveFailed")}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewCropOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={() => createCropMutation.mutate()} disabled={!newCropName.trim() || createCropMutation.isPending}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

function EditMetadataDialog({ open, plot, onClose, onSuccess }: {
  open: boolean; plot: Plot; onClose: () => void; onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const updateMutation = useUpdatePlotMutation();
  const [name, setName] = useState(plot.name);
  const [localId, setLocalId] = useState(plot.localId ?? "");
  const [cuttingDate, setCuttingDate] = useState(
    plot.cuttingDate ? plot.cuttingDate.slice(0, 10) : ""
  );
  const [notes, setNotes] = useState(plot.additionalNotes ?? "");

  useEffect(() => {
    if (open) {
      setName(plot.name);
      setLocalId(plot.localId ?? "");
      setCuttingDate(plot.cuttingDate ? plot.cuttingDate.slice(0, 10) : "");
      setNotes(plot.additionalNotes ?? "");
    }
  }, [open, plot]);

  function handleSubmit() {
    updateMutation.mutate(
      {
        plotId: plot.id,
        body: {
          name: name.trim(),
          localId: localId.trim() || undefined,
          cuttingDate: cuttingDate ? cuttingDate : null,
          additionalNotes: notes.trim() || undefined,
        },
      },
      { onSuccess },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{t("fieldCalendar.plots.edit.dialog.title")}</DialogTitle></DialogHeader>
        <div className="min-w-0 space-y-4 py-2">
          {/* Not a form field: the usage code comes from the crop rotation */}
          <div className="rounded-lg border bg-muted/40 p-3">
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm font-medium">{t("fieldCalendar.plots.usage")}</span>
              <span className="text-right text-sm">{usageLabel(plot.usage, t)}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {plot.usage != null ? t("fieldCalendar.plots.usageFromCropRotation") : t("fieldCalendar.plots.usageNone")}
            </p>
          </div>
          <div className="space-y-1.5"><Label>{t("common.name")}</Label><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
          <div className="space-y-1.5"><Label optional>{t("fieldCalendar.plots.localId")}</Label><Input value={localId} onChange={(e) => setLocalId(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label optional>{t("fieldCalendar.plots.cuttingDate")}</Label>
            <Input type="date" value={cuttingDate} onChange={(e) => setCuttingDate(e.target.value)} />
          </div>
          <div className="space-y-1.5"><Label optional>{t("fieldCalendar.plots.additionalNotes")}</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || updateMutation.isPending}>{t("common.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
