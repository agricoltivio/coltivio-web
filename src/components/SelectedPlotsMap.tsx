import { useCallback, useMemo, useState } from "react";
import Map, { AttributionControl, Marker } from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import * as turf from "@turf/turf";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTranslation } from "react-i18next";
import type { Plot } from "@/api/types";
import { mapAttribution } from "@/lib/mapAttribution";
import { cn } from "@/lib/utils";

const EMPTY_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [],
};

const SWISS_SATELLITE =
  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg";

/**
 * Read-only satellite map of the given plots (with drawn areas already applied), zoomed so
 * that all of them are visible. Used in the summary step of the field calendar wizards.
 * `amountLabels` (by plot id) shows a small chip per plot with its name and e.g. the harvested
 * amount instead of the name label; hovering a chip enlarges it.
 */
export function SelectedPlotsMap({
  plots,
  amountLabels,
}: {
  plots: Plot[];
  amountLabels?: Record<string, string>;
}) {
  const { t, i18n } = useTranslation();
  const [hoveredPlotId, setHoveredPlotId] = useState<string | null>(null);

  const plotsCollection = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: plots.map((plot) => ({
        type: "Feature",
        properties: { name: plot.name },
        geometry: plot.geometry,
      })),
    }),
    [plots],
  );

  // a point inside each plot (also for odd shapes, unlike the centroid) for its chip
  const chips = useMemo(
    () =>
      amountLabels
        ? plots.map((plot) => {
            const [lng, lat] = turf.pointOnFeature(
              turf.multiPolygon(plot.geometry.coordinates),
            ).geometry.coordinates;
            return {
              plotId: plot.id,
              name: plot.name,
              label: amountLabels[plot.id] ?? "",
              lng,
              lat,
            };
          })
        : [],
    [plots, amountLabels],
  );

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
      map.addLayer({ id: "satellite-layer", type: "raster", source: "satellite" });
      map.addSource("plots", {
        type: "geojson",
        data: plotsCollection,
        attribution: attribution.cantons,
      });
      map.addLayer({
        id: "plots-fill",
        type: "fill",
        source: "plots",
        paint: { "fill-color": "#2a5159", "fill-opacity": 0.6 },
      });
      map.addLayer({
        id: "plots-line",
        type: "line",
        source: "plots",
        paint: { "line-color": "#ffffff", "line-width": 2 },
      });
      // with chips, the plot names are in the chips
      if (amountLabels) return;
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
    },
    // the map is remounted (key) when the plots change, so this only runs once per set
    [plotsCollection, amountLabels],
  );

  if (plots.length === 0) return null;
  const [minX, minY, maxX, maxY] = turf.bbox(plotsCollection);

  return (
    <div className="h-72 w-full overflow-hidden rounded-lg border">
      <Map
        key={plots
          .map((plot) => `${plot.id}:${plot.size}:${amountLabels?.[plot.id] ?? ""}`)
          .join(",")}
        initialViewState={{
          bounds: [
            [minX, minY],
            [maxX, maxY],
          ],
          fitBoundsOptions: { padding: 32, maxZoom: 18 },
        }}
        mapStyle={EMPTY_STYLE}
        onLoad={handleLoad}
        attributionControl={false}
        interactive={false}
        style={{ width: "100%", height: "100%" }}
      >
        <AttributionControl compact position="bottom-right" />
        {chips.map((chip) => {
          const hovered = hoveredPlotId === chip.plotId;
          return (
            <Marker
              key={chip.plotId}
              longitude={chip.lng}
              latitude={chip.lat}
              anchor="center"
              // the hovered chip goes on top of its neighbours
              style={{ zIndex: hovered ? 10 : 1 }}
            >
              <div
                onMouseEnter={() => setHoveredPlotId(chip.plotId)}
                onMouseLeave={() => setHoveredPlotId(null)}
                className={cn(
                  "flex cursor-default flex-col items-center rounded-full border border-white/40 bg-background/85 px-2.5 py-1 leading-tight shadow-sm backdrop-blur-sm transition-transform duration-150",
                  hovered && "scale-150 rounded-md",
                )}
              >
                <span className="whitespace-nowrap text-[8px] text-muted-foreground">
                  {chip.name}
                </span>
                <span className="whitespace-nowrap text-[8px] font-medium">
                  {chip.label}
                </span>
              </div>
            </Marker>
          );
        })}
      </Map>
    </div>
  );
}
