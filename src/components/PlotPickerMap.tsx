import { useCallback, useEffect, useRef, useState } from "react";
import Map, {
  AttributionControl,
  Marker,
  NavigationControl,
  type MapRef,
} from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import * as turf from "@turf/turf";
import "maplibre-gl/dist/maplibre-gl.css";
import { Home, Layers, PencilIcon, Undo2Icon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { farmQueryOptions } from "@/api/farm.queries";
import { Button } from "@/components/ui/button";
import { PlotColorModeToggle } from "@/components/PlotColorModeToggle";
import { resolvePlotColor, type PlotColorMode } from "@/lib/plotColor";
import { mapAttribution } from "@/lib/mapAttribution";
import type { Plot } from "@/api/types";
import {
  drawnRingAt,
  isSelfCrossing,
  NO_DRAWN_AREAS,
  type DrawnArea,
  type DrawingOutcome,
} from "@/lib/drawnAreas";
import { insertVertexAfter } from "@/lib/ringMidpoints";
import { MidpointMarkers } from "@/components/MidpointMarker";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const EMPTY_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [],
};

const SWISS_SATELLITE =
  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg";
const SWISS_PIXELKARTE =
  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg";

type BaseLayer = "satellite" | "pixelkarte";

// Clicks closer than this to the last point count as the same point
const SAME_POINT_DISTANCE_PX = 6;
// A click this close to the first point closes the outline (like drawing a plot)
const CLOSE_DISTANCE_PX = 20;

const EMPTY_COLLECTION: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function toFeatureCollection(
  plots: Plot[],
  selectedIds: string[],
  colorMode: PlotColorMode,
  drawnAreas: Record<string, DrawnArea> = NO_DRAWN_AREAS,
): GeoJSON.FeatureCollection {
  // a plot with a drawn area isn't highlighted as a whole, its drawn part is
  // (a plot the drawings cover fully is highlighted as a whole)
  const selected = new Set(
    selectedIds.filter(
      (plotId) => !drawnAreas[plotId] || drawnAreas[plotId].wholePlot,
    ),
  );
  return {
    type: "FeatureCollection",
    features: plots.map((plot) => ({
      type: "Feature",
      id: plot.id,
      properties: {
        id: plot.id,
        name: plot.name,
        selected: selected.has(plot.id),
        color: resolvePlotColor(plot, colorMode),
      },
      geometry: plot.geometry,
    })),
  };
}

function drawnAreasCollection(
  drawnAreas: Record<string, DrawnArea>,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    // a fully covered plot has no overlay: it's shown (and clicked) like a whole plot
    features: Object.entries(drawnAreas)
      .filter(([, area]) => !area.wholePlot)
      .map(([plotId, area]) => ({
        type: "Feature",
        properties: { plotId },
        geometry: area.geometry,
      })),
  };
}

// In-progress drawing outline; its points are draggable markers. It only connects back to
// the first point once closed.
function drawingCollection(
  vertices: [number, number][],
  closed: boolean,
): GeoJSON.FeatureCollection {
  if (vertices.length < 2) return EMPTY_COLLECTION;
  const outline = closed ? [...vertices, vertices[0]] : vertices;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: outline },
      },
    ],
  };
}

/**
 * A map of all plots — the same swisstopo base map and controls as the plots
 * overview. Clicking a plot polygon calls `onPick` with its id (the caller decides
 * whether that means "select" or "toggle"). With `onDrawComplete`, an area can also
 * be drawn point by point; `drawnAreas` shows the drawn parts of plots. Clicking a
 * drawn part reopens its drawing for editing, and points can be dragged.
 */
export function PlotPickerMap({
  plots,
  selectedIds,
  onPick,
  drawnAreas = NO_DRAWN_AREAS,
  onDrawComplete,
  onUnappliedDrawingChange,
}: {
  plots: Plot[];
  selectedIds: string[];
  onPick: (plotId: string) => void;
  drawnAreas?: Record<string, DrawnArea>;
  // editedRing: the drawing that was reopened and changed, null for a new one. Any outcome
  // other than "applied" keeps the drawing open with a message saying why.
  onDrawComplete?: (
    drawnRing: [number, number][],
    editedRing: [number, number][] | null,
  ) => DrawingOutcome;
  // true while there are placed or changed points that "apply" hasn't taken over yet
  onUnappliedDrawingChange?: (hasUnappliedDrawing: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const mapRef = useRef<MapRef>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [activeLayer, setActiveLayer] = useState<BaseLayer>("satellite");
  const [colorMode, setColorMode] = useState<PlotColorMode>("plot");
  const activeLayerRef = useRef(activeLayer);
  activeLayerRef.current = activeLayer;
  const colorModeRef = useRef(colorMode);
  colorModeRef.current = colorMode;
  const selectedKey = selectedIds.join(",");
  const [drawing, setDrawing] = useState(false);
  const [drawnVertices, setDrawnVertices] = useState<[number, number][]>([]);
  // a new outline is closed by clicking its first point; a reopened drawing is closed already
  const [drawingClosed, setDrawingClosed] = useState(false);
  const [editedRing, setEditedRing] = useState<[number, number][] | null>(null);
  // Earlier states of the drawing, so "undo" reverts the last action (added, inserted or moved
  // point, closing the outline)
  const [vertexHistory, setVertexHistory] = useState<
    { vertices: [number, number][]; closed: boolean }[]
  >([]);
  // Why the last "apply" changed nothing, shown until the drawing changes
  const [drawingProblem, setDrawingProblem] = useState<Exclude<
    DrawingOutcome,
    "applied"
  > | null>(null);
  function rememberDrawing() {
    setVertexHistory((history) => [
      ...history,
      { vertices: drawnVertices, closed: drawingClosed },
    ]);
    setDrawingProblem(null);
  }
  function changeVertices(nextVertices: [number, number][]) {
    rememberDrawing();
    setDrawnVertices(nextVertices);
  }
  function closeDrawing() {
    if (drawnVertices.length < 3) return;
    rememberDrawing();
    setDrawingClosed(true);
  }
  function undoVertexChange() {
    const previous = vertexHistory[vertexHistory.length - 1];
    if (!previous) return;
    setDrawnVertices(previous.vertices);
    setDrawingClosed(previous.closed);
    setVertexHistory((history) => history.slice(0, -1));
    setDrawingProblem(null);
  }
  function moveVertex(index: number, lngLat: { lng: number; lat: number }) {
    setDrawnVertices((prev) =>
      prev.map((vertex, vertexIndex) =>
        vertexIndex === index ? [lngLat.lng, lngLat.lat] : vertex,
      ),
    );
  }
  // a drag of the first point ends with a click on it, that click must not close the outline
  const vertexDraggedRef = useRef(false);
  const drawingSelfCrosses =
    drawing && drawingClosed && isSelfCrossing(drawnVertices);
  // a reopened drawing counts only once it was changed, closing it unchanged loses nothing
  const hasUnappliedDrawing =
    drawing &&
    (editedRing ? vertexHistory.length > 0 : drawnVertices.length > 0);
  useEffect(() => {
    onUnappliedDrawingChange?.(hasUnappliedDrawing);
  }, [hasUnappliedDrawing]);

  const farm = useQuery(farmQueryOptions()).data;

  const handleLoad = useCallback(
    (event: maplibregl.MapLibreEvent) => {
      const map = event.target;
      const attribution = mapAttribution(t, i18n.language);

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
        layout: {
          visibility:
            activeLayerRef.current === "satellite" ? "visible" : "none",
        },
      });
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
        layout: {
          visibility:
            activeLayerRef.current === "pixelkarte" ? "visible" : "none",
        },
      });

      map.addSource("plots", {
        type: "geojson",
        promoteId: "id",
        data: toFeatureCollection(plots, selectedIds, colorModeRef.current),
        attribution: attribution.cantons,
      });
      map.addLayer({
        id: "plots-fill",
        type: "fill",
        source: "plots",
        paint: {
          "fill-color": [
            "case",
            ["get", "selected"],
            "#2a5159",
            ["boolean", ["feature-state", "hover"], false],
            "#db751d",
            ["get", "color"],
          ],
          "fill-opacity": ["case", ["get", "selected"], 0.6, 0.45],
        },
      });
      map.addLayer({
        id: "plots-line",
        type: "line",
        source: "plots",
        paint: {
          "line-color": ["case", ["get", "selected"], "#ffffff", "#ffffff"],
          "line-width": ["case", ["get", "selected"], 2.5, 1.5],
        },
      });
      map.addSource("drawn-areas", {
        type: "geojson",
        data: drawnAreasCollection(drawnAreas),
      });
      map.addLayer({
        id: "drawn-areas-fill",
        type: "fill",
        source: "drawn-areas",
        paint: { "fill-color": "#2a5159", "fill-opacity": 0.6 },
      });
      map.addLayer({
        id: "drawn-areas-line",
        type: "line",
        source: "drawn-areas",
        paint: { "line-color": "#db751d", "line-width": 2.5 },
      });
      map.addSource("drawing", { type: "geojson", data: EMPTY_COLLECTION });
      map.addLayer({
        id: "drawing-line",
        type: "line",
        source: "drawing",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": "#db751d",
          "line-width": 2.5,
          "line-dasharray": [2, 1],
        },
      });
      map.addLayer({
        id: "plots-label",
        type: "symbol",
        source: "plots",
        layout: { "text-field": ["get", "name"], "text-size": 13 },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "#000000",
          "text-halo-width": 2,
        },
      });

      setMapReady(true);
    },
    // handleLoad only runs once; deps kept for lint completeness.
    [plots, selectedIds],
  );

  // Center on the farm once ready, matching the plots overview; fall back to
  // fitting all plots when the farm has no location.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    if (farm?.location?.coordinates) {
      map.jumpTo({
        center: [farm.location.coordinates[0], farm.location.coordinates[1]],
        zoom: 17,
      });
    } else if (plots.length > 0) {
      const [minX, minY, maxX, maxY] = turf.bbox(
        toFeatureCollection(plots, [], colorMode),
      );
      map.fitBounds(
        [
          [minX, minY],
          [maxX, maxY],
        ],
        {
          padding: 48,
          duration: 0,
          maxZoom: 17,
        },
      );
    }
  }, [mapReady, farm, plots]);

  // Keep the "selected" highlight, colours and drawn areas in sync. drawnAreas is a
  // new object on every change, so a redrawn area of the same plot updates too.
  useEffect(() => {
    const map = mapRef.current?.getMap();
    const plotSource = map?.getSource("plots");
    if (plotSource instanceof maplibregl.GeoJSONSource) {
      plotSource.setData(
        toFeatureCollection(plots, selectedIds, colorMode, drawnAreas),
      );
    }
    const drawnAreasSource = map?.getSource("drawn-areas");
    if (drawnAreasSource instanceof maplibregl.GeoJSONSource) {
      drawnAreasSource.setData(drawnAreasCollection(drawnAreas));
    }
  }, [plots, selectedKey, colorMode, drawnAreas, mapReady]);

  useEffect(() => {
    const source = mapRef.current?.getMap().getSource("drawing");
    if (source instanceof maplibregl.GeoJSONSource) {
      source.setData(drawingCollection(drawnVertices, drawingClosed));
    }
  }, [drawnVertices, drawingClosed, mapReady]);

  function stopDrawing() {
    setDrawing(false);
    setDrawnVertices([]);
    setDrawingClosed(false);
    setEditedRing(null);
    setVertexHistory([]);
    setDrawingProblem(null);
  }

  function finishDrawing() {
    if (!drawingClosed || drawingSelfCrosses || !onDrawComplete) return;
    const outcome = onDrawComplete(drawnVertices, editedRing);
    if (outcome !== "applied") {
      setDrawingProblem(outcome);
      return;
    }
    stopDrawing();
  }

  // reopens the drawing (of the clicked spot) a drawn area was cut from
  function editDrawing(plotId: string, lngLat: [number, number]) {
    const drawnArea = drawnAreas[plotId];
    if (!drawnArea || !onDrawComplete) return;
    const drawnRing = drawnRingAt(drawnArea, lngLat);
    setDrawnVertices(drawnRing);
    setDrawingClosed(true);
    setEditedRing(drawnRing);
    setVertexHistory([]);
    setDrawingProblem(null);
    setDrawing(true);
  }

  // Toggle the base layer visibility.
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;
    map.setLayoutProperty(
      "satellite-layer",
      "visibility",
      activeLayer === "satellite" ? "visible" : "none",
    );
    map.setLayoutProperty(
      "pixelkarte-layer",
      "visibility",
      activeLayer === "pixelkarte" ? "visible" : "none",
    );
  }, [mapReady, activeLayer]);

  function setHover(plotId: string | null, overDrawnArea = false) {
    const map = mapRef.current?.getMap();
    if (!map) return;
    if (hoveredIdRef.current) {
      map.setFeatureState(
        { source: "plots", id: hoveredIdRef.current },
        { hover: false },
      );
    }
    hoveredIdRef.current = plotId;
    if (plotId) {
      map.setFeatureState({ source: "plots", id: plotId }, { hover: true });
    }
    map.getCanvas().style.cursor = drawing
      ? "crosshair"
      : plotId || overDrawnArea
        ? "pointer"
        : "";
  }

  return (
    <div className="relative h-[75vh] w-full overflow-hidden rounded-lg border">
      <Map
        ref={mapRef}
        initialViewState={{ longitude: 8.23, latitude: 46.8, zoom: 7 }}
        mapStyle={EMPTY_STYLE}
        onLoad={handleLoad}
        attributionControl={false}
        interactiveLayerIds={["drawn-areas-fill", "plots-fill"]}
        onMouseMove={(event) => {
          const feature = event.features?.[0];
          if (feature?.layer.id === "drawn-areas-fill") {
            setHover(null, true);
            return;
          }
          setHover(
            feature?.properties?.id ? String(feature.properties.id) : null,
          );
        }}
        onMouseLeave={() => setHover(null)}
        // a double click would otherwise zoom while points are being placed
        doubleClickZoom={!drawing}
        onClick={(event) => {
          // markers sit inside the map container: a click on a point or midpoint handle also
          // reaches the map, it must not add a point as well
          const clickTarget = event.originalEvent.target;
          if (
            clickTarget instanceof Element &&
            clickTarget.closest(".maplibregl-marker")
          )
            return;
          if (drawing) {
            if (drawingClosed) return; // closed: only dragging and inserting points
            const map = mapRef.current;
            // a click on (or next to) the first point closes the outline
            if (drawnVertices.length >= 3 && map) {
              const firstPoint = map.project(drawnVertices[0]);
              if (
                Math.hypot(
                  firstPoint.x - event.point.x,
                  firstPoint.y - event.point.y,
                ) < CLOSE_DISTANCE_PX
              ) {
                closeDrawing();
                return;
              }
            }
            // A double click (or a second click on the same spot) adds no second point there
            const lastVertex = drawnVertices[drawnVertices.length - 1];
            if (lastVertex && map) {
              const lastPoint = map.project(lastVertex);
              if (
                Math.hypot(
                  lastPoint.x - event.point.x,
                  lastPoint.y - event.point.y,
                ) < SAME_POINT_DISTANCE_PX
              ) {
                return;
              }
            }
            changeVertices([
              ...drawnVertices,
              [event.lngLat.lng, event.lngLat.lat],
            ]);
            return;
          }
          const feature = event.features?.[0];
          if (
            feature?.layer.id === "drawn-areas-fill" &&
            feature.properties?.plotId
          ) {
            editDrawing(String(feature.properties.plotId), [
              event.lngLat.lng,
              event.lngLat.lat,
            ]);
            return;
          }
          if (feature?.properties?.id) onPick(String(feature.properties.id));
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <NavigationControl position="top-left" />
        <AttributionControl compact={false} position="bottom-right" />
        {drawing &&
          drawnVertices.map(([lng, lat], index) => (
            <Marker
              key={index}
              longitude={lng}
              latitude={lat}
              anchor="center"
              draggable
              onDragStart={rememberDrawing}
              onDrag={(event) => moveVertex(index, event.lngLat)}
              onDragEnd={() => {
                vertexDraggedRef.current = true;
                setTimeout(() => {
                  vertexDraggedRef.current = false;
                }, 0);
              }}
              onClick={(event) => {
                // the first point closes an open outline (map clicks on markers are ignored)
                if (index !== 0 || drawingClosed || vertexDraggedRef.current)
                  return;
                event.originalEvent.stopPropagation();
                closeDrawing();
              }}
            >
              {/* larger transparent hit area around the visible point, easier to grab on a tablet */}
              <div
                className={cn(
                  "flex size-7 items-center justify-center",
                  index === 0 && !drawingClosed && drawnVertices.length >= 3
                    ? "cursor-pointer"
                    : "cursor-move",
                )}
              >
                <div
                  className={cn(
                    "rounded-full border-2 border-[#db751d] bg-white",
                    // the first point is larger while it can close the outline
                    index === 0 && !drawingClosed && drawnVertices.length >= 3
                      ? "size-4"
                      : "size-3",
                  )}
                />
              </div>
            </Marker>
          ))}
        {drawing && drawingClosed && (
          <MidpointMarkers
            vertices={drawnVertices}
            className="border-[#db751d]"
            onInsert={(afterIndex, insertedLngLat) =>
              changeVertices(
                insertVertexAfter(drawnVertices, afterIndex, insertedLngLat),
              )
            }
          />
        )}
        {farm?.location?.coordinates && (
          <Marker
            longitude={farm.location.coordinates[0]}
            latitude={farm.location.coordinates[1]}
            anchor="center"
          >
            <div className="rounded-full border border-border bg-background p-1.5 shadow-md">
              <Home className="size-4 text-foreground" />
            </div>
          </Marker>
        )}
      </Map>

      <div className="absolute right-2 top-2 z-10 flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() =>
            setActiveLayer((prev) =>
              prev === "satellite" ? "pixelkarte" : "satellite",
            )
          }
        >
          <Layers className="size-4" />
        </Button>
        <PlotColorModeToggle value={colorMode} onChange={setColorMode} />
      </div>

      {onDrawComplete && (
        <div className="absolute bottom-8 left-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-2 rounded-md border bg-background/95 p-2 shadow-md">
          {drawing ? (
            <>
              {drawingSelfCrosses ? (
                <span className="text-sm text-destructive">
                  {t("fieldCalendar.plots.drawSelfCrossing")}
                </span>
              ) : drawingProblem === "touches_no_plot" ? (
                <span className="text-sm text-destructive">
                  {t("fieldCalendar.plots.drawTouchesNoPlot")}
                </span>
              ) : drawingProblem === "only_whole_plots" ? (
                <span className="text-sm text-destructive">
                  {t("fieldCalendar.plots.drawOnlyWholePlots")}
                </span>
              ) : drawingProblem === "failed" ? (
                <span className="text-sm text-destructive">
                  {t("fieldCalendar.plots.drawFailed")}
                </span>
              ) : drawingClosed ? null : (
                <span className="text-sm text-muted-foreground">
                  {t("fieldCalendar.plots.drawHint")}
                </span>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={vertexHistory.length === 0}
                onClick={undoVertexChange}
              >
                <Undo2Icon className="size-4" />
                {t("fieldCalendar.plots.undoPoint")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={stopDrawing}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!drawingClosed || drawingSelfCrosses}
                onClick={finishDrawing}
              >
                {t("fieldCalendar.plots.finishDrawing")}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDrawing(true)}
              >
                <PencilIcon className="size-4" />
                {t("fieldCalendar.plots.drawArea")}
              </Button>
              {Object.values(drawnAreas).some((area) => !area.wholePlot) && (
                <span className="text-sm text-muted-foreground">
                  {t("fieldCalendar.plots.editDrawingHint")}
                </span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
