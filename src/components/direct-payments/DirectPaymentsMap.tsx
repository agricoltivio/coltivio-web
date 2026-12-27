import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Map, { AttributionControl, type MapRef } from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import * as turf from "@turf/turf";
import "maplibre-gl/dist/maplibre-gl.css";
import { Layers } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { mapAttribution } from "@/lib/mapAttribution";
import type { MultiPolygonGeometry } from "@/lib/direct-payments/geometry/geojson";
import {
  NO_DATA_COLOR,
  type ColorClass,
} from "@/lib/direct-payments/color-scale";
import type { Basemap, MapView } from "@/lib/direct-payments/session-store";

export interface MapArea {
  id: string;
  title: string;
  subtitle: string;
  value: number | null;
  valueText: string;
  totalText: string | null;
  geometry: MultiPolygonGeometry;
}

const EMPTY_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [],
};
const SWISS_SATELLITE =
  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg";
const SWISS_PIXELKARTE =
  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg";
const SOURCE_ID = "direct-payment-areas";
const FILL_LAYER = "direct-payment-areas-fill";

type Bounds = [number, number, number, number];

// Without the unit layer one unit is drawn as several usage polygons sharing its id, so a selection can match
// several areas
function selectedGeometries(
  areas: MapArea[],
  selectedId: string | null,
): MultiPolygonGeometry[] {
  if (selectedId === null) return [];
  return areas
    .filter((area) => area.id === selectedId)
    .map((area) => area.geometry);
}

function boundsOf(geometries: MultiPolygonGeometry[]): Bounds | null {
  if (geometries.length === 0) return null;
  const [west, south, east, north] = turf.bbox(
    turf.featureCollection(
      geometries.map((geometry) => turf.feature(geometry)),
    ),
  );
  return [west, south, east, north];
}

function fillColorExpression(
  colorClasses: ColorClass[],
): maplibregl.ExpressionSpecification | string {
  const [firstClass, ...otherClasses] = colorClasses;
  if (!firstClass) return NO_DATA_COLOR;
  // "step" needs at least one stop; a single class (e.g. a flat rate per are) is one color
  if (otherClasses.length === 0)
    return ["case", ["has", "value"], firstClass.color, NO_DATA_COLOR];
  const steps: Array<string | number> = [];
  for (const colorClass of otherClasses)
    steps.push(colorClass.from, colorClass.color);
  const stepExpression: maplibregl.ExpressionSpecification = [
    "step",
    ["get", "value"],
    firstClass.color,
    ...steps,
  ];
  return ["case", ["has", "value"], stepExpression, NO_DATA_COLOR];
}

function toFeatureCollection(areas: MapArea[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: areas.map((area, index) => ({
      type: "Feature",
      id: index,
      geometry: area.geometry,
      // areas without a value leave out "value", the style colors them grey
      properties:
        area.value === null
          ? { areaId: area.id }
          : { areaId: area.id, value: area.value },
    })),
  };
}

/**
 * Map of usage areas or management units, colored by a metric. Hovering shows a tooltip, clicking selects.
 * The view starts on all areas (or the selected one) and follows the selection when it leaves the view.
 */
export function DirectPaymentsMap({
  areas,
  colorClasses,
  selectedId,
  basemap,
  onBasemapChange,
  onSelect,
  focusRequest = 0,
  handledFocusRequest,
  onFocusHandled,
  overlay,
  legend,
  panel,
  initialView,
  onViewChange,
}: {
  areas: MapArea[];
  colorClasses: ColorClass[];
  selectedId: string | null;
  basemap: Basemap;
  onBasemapChange: (basemap: Basemap) => void;
  onSelect: (id: string | null) => void;
  // incremented to zoom to the selected area even when it is already in view (e.g. picked in the search)
  focusRequest?: number;
  // the last request already handled, so a remounted map only follows requests made since (e.g. "show on map")
  handledFocusRequest?: number;
  onFocusHandled?: (focusRequest: number) => void;
  // top left, e.g. the search
  overlay?: ReactNode;
  // bottom left
  legend?: ReactNode;
  // right side below the controls, e.g. the details of the selection
  panel?: ReactNode;
  // a remembered position (e.g. when coming back to the page) instead of fitting the areas
  initialView?: MapView | null;
  onViewChange?: (view: MapView) => void;
}) {
  const { t, i18n } = useTranslation();
  const mapRef = useRef<MapRef | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [hover, setHover] = useState<{
    index: number;
    x: number;
    y: number;
  } | null>(null);
  const hoveredIndexRef = useRef<number | null>(null);

  // the first view: the selected area (e.g. coming from the parcel list), otherwise all areas
  const [initialBounds] = useState<{
    bounds: Bounds | null;
    selected: boolean;
  }>(() => {
    const selected = selectedGeometries(areas, selectedId);
    return {
      bounds: boundsOf(
        selected.length > 0 ? selected : areas.map((area) => area.geometry),
      ),
      selected: selected.length > 0,
    };
  });

  const featureCollection = useMemo(() => toFeatureCollection(areas), [areas]);

  const handleLoad = useCallback(
    (event: maplibregl.MapLibreEvent) => {
      const map = event.target;
      const attribution = mapAttribution(t, i18n.language);
      map.addSource("pixelkarte", {
        type: "raster",
        tiles: [SWISS_PIXELKARTE],
        tileSize: 256,
        attribution: attribution.swisstopo,
      });
      map.addLayer({
        id: "pixelkarte-layer",
        type: "raster",
        source: "pixelkarte",
        layout: { visibility: "none" },
      });
      map.addSource("satellite", {
        type: "raster",
        tiles: [SWISS_SATELLITE],
        tileSize: 256,
        attribution: attribution.swisstopo,
      });
      map.addLayer({
        id: "satellite-layer",
        type: "raster",
        source: "satellite",
      });
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        attribution: attribution.cantons,
      });
      map.addLayer({
        id: FILL_LAYER,
        type: "fill",
        source: SOURCE_ID,
        paint: { "fill-color": NO_DATA_COLOR, "fill-opacity": 0.78 },
      });
      map.addLayer({
        id: "direct-payment-areas-outline",
        type: "line",
        source: SOURCE_ID,
        paint: { "line-color": "#ffffff", "line-width": 1 },
      });
      map.addLayer({
        id: "direct-payment-areas-highlight",
        type: "line",
        source: SOURCE_ID,
        paint: {
          // brand orange for the selection, dark ink for hover
          "line-color": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            "#db751d",
            "#212123",
          ],
          "line-width": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            3,
            ["boolean", ["feature-state", "hover"], false],
            2,
            0,
          ],
        },
      });
      setLoaded(true);
    },
    [t, i18n.language],
  );

  // data, colors and selection
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !loaded) return;
    const source = map.getSource(SOURCE_ID);
    if (!(source instanceof maplibregl.GeoJSONSource)) return;
    source.setData(featureCollection);
    map.setPaintProperty(
      FILL_LAYER,
      "fill-color",
      fillColorExpression(colorClasses),
    );
    map.removeFeatureState({ source: SOURCE_ID });
    hoveredIndexRef.current = null;
    areas.forEach((area, index) => {
      if (area.id === selectedId)
        map.setFeatureState(
          { source: SOURCE_ID, id: index },
          { selected: true },
        );
    });
  }, [loaded, featureCollection, areas, colorClasses, selectedId]);

  // a focus request (search, "show on map") zooms to the selected area once it is on the map
  const handledFocusRef = useRef(handledFocusRequest ?? focusRequest);
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !loaded || focusRequest === handledFocusRef.current) return;
    const selected = selectedGeometries(areas, selectedId);
    if (selected.length === 0) return;
    handledFocusRef.current = focusRequest;
    onFocusHandled?.(focusRequest);
    const bounds = boundsOf(selected);
    if (bounds)
      map.fitBounds(bounds, { padding: 120, maxZoom: 17, duration: 700 });
  }, [loaded, focusRequest, areas, selectedId, onFocusHandled]);

  // zoom to the selected area when it is outside the view, only when the selection changes
  // (not on mount, so a remembered position stays)
  const areasRef = useRef(areas);
  const lastSelectedIdRef = useRef(selectedId);
  useLayoutEffect(() => {
    areasRef.current = areas;
  });
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !loaded || selectedId === lastSelectedIdRef.current) return;
    lastSelectedIdRef.current = selectedId;
    const bounds = boundsOf(selectedGeometries(areasRef.current, selectedId));
    if (!bounds) return;
    const view = map.getBounds();
    const visible =
      view.contains([bounds[0], bounds[1]]) &&
      view.contains([bounds[2], bounds[3]]);
    if (!visible)
      map.fitBounds(bounds, { padding: 120, maxZoom: 17, duration: 600 });
  }, [loaded, selectedId]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !loaded) return;
    map.setLayoutProperty(
      "pixelkarte-layer",
      "visibility",
      basemap === "pixelkarte" ? "visible" : "none",
    );
    map.setLayoutProperty(
      "satellite-layer",
      "visibility",
      basemap === "satellite" ? "visible" : "none",
    );
  }, [loaded, basemap]);

  const setHoveredFeature = (index: number | null) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    if (hoveredIndexRef.current !== null)
      map.setFeatureState(
        { source: SOURCE_ID, id: hoveredIndexRef.current },
        { hover: false },
      );
    hoveredIndexRef.current = index;
    if (index !== null)
      map.setFeatureState({ source: SOURCE_ID, id: index }, { hover: true });
  };

  const hoveredArea = hover ? areas[hover.index] : undefined;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border">
      <Map
        ref={mapRef}
        initialViewState={
          initialView
            ? initialView
            : initialBounds.bounds
              ? {
                  bounds: [
                    [initialBounds.bounds[0], initialBounds.bounds[1]],
                    [initialBounds.bounds[2], initialBounds.bounds[3]],
                  ],
                  fitBoundsOptions: initialBounds.selected
                    ? { padding: 120, maxZoom: 17 }
                    : { padding: 40, maxZoom: 18 },
                }
              : { longitude: 8.23, latitude: 46.8, zoom: 7 }
        }
        mapStyle={EMPTY_STYLE}
        onLoad={handleLoad}
        onMoveEnd={(event) =>
          onViewChange?.({
            longitude: event.viewState.longitude,
            latitude: event.viewState.latitude,
            zoom: event.viewState.zoom,
          })
        }
        attributionControl={false}
        // always straight from above: only zoom and pan
        maxPitch={0}
        dragRotate={false}
        touchPitch={false}
        interactiveLayerIds={loaded ? [FILL_LAYER] : []}
        onMouseMove={(event) => {
          const feature = event.features?.[0];
          const index = typeof feature?.id === "number" ? feature.id : null;
          setHoveredFeature(index);
          setHover(
            index === null
              ? null
              : { index, x: event.point.x, y: event.point.y },
          );
        }}
        onMouseLeave={() => {
          setHoveredFeature(null);
          setHover(null);
        }}
        onClick={(event) => {
          const feature = event.features?.[0];
          const index = typeof feature?.id === "number" ? feature.id : null;
          onSelect(index === null ? null : (areas[index]?.id ?? null));
        }}
        cursor={hover ? "pointer" : "grab"}
        style={{ width: "100%", height: "100%" }}
      >
        <AttributionControl compact position="bottom-right" />
      </Map>

      {hoveredArea && hover && (
        <div
          className="pointer-events-none absolute z-20 max-w-64 rounded-md border bg-background/95 px-3 py-2 text-sm shadow-md"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <div className="font-medium">{hoveredArea.title}</div>
          <div className="text-muted-foreground">{hoveredArea.subtitle}</div>
          <div className="mt-1 font-medium">{hoveredArea.valueText}</div>
          {hoveredArea.totalText && (
            <div className="text-muted-foreground">{hoveredArea.totalText}</div>
          )}
        </div>
      )}

      {overlay}

      {legend && <div className="absolute bottom-2 left-2 z-10">{legend}</div>}

      <div className="pointer-events-none absolute right-2 top-2 bottom-8 z-10 flex w-80 max-w-[calc(100%-1rem)] flex-col items-end gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            title={
              basemap === "satellite"
                ? t("directPayments.map.showMap")
                : t("directPayments.map.showSatellite")
            }
            onClick={() =>
              onBasemapChange(
                basemap === "satellite" ? "pixelkarte" : "satellite",
              )
            }
          >
            <Layers className="size-4" />
          </Button>
        </div>
        {panel && (
          <div className="pointer-events-auto w-full min-h-0 overflow-y-auto rounded-lg border bg-background/95 p-4 shadow-md">
            {panel}
          </div>
        )}
      </div>
    </div>
  );
}
