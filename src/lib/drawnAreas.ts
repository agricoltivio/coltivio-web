import * as turf from "@turf/turf";
import type { Plot } from "@/api/types";

type Ring = [number, number][];

/** The part of a plot covered by drawn polygons, replacing the plot's geometry and size. */
export type DrawnArea = {
  geometry: { type: "MultiPolygon"; coordinates: number[][][][] };
  // m²
  size: number;
  // the drawn outlines this area was cut from (merged), kept so each drawing can be edited
  drawnRings: Ring[];
  // The drawings cover the (nearly) whole plot: it's shown and toggled like a plot selected
  // as a whole, with its own geometry and size. The drawings are still kept, so editing them
  // away from the plot deselects it again.
  wholePlot: boolean;
};

/** Stable empty default, so effects depending on drawn areas don't rerun every render. */
export const NO_DRAWN_AREAS: Record<string, DrawnArea> = {};

// A drawing covering at least this share of a plot counts as the whole plot,
// so a slightly too large drawing doesn't leave a separate partial area behind
const WHOLE_PLOT_SHARE = 0.995;
// An overlap smaller than this share of the plot AND of the drawing leaves the plot out: a
// drawing traced along a shared boundary always overlaps the neighbours by a few m², which is
// a small share of both. A small spot drawn inside a large plot is a small share of the plot,
// but (nearly) all of the drawing, so it stays.
const MIN_PLOT_SHARE = 0.01;
const MIN_DRAWING_SHARE = 0.05;

/** A drawing whose outline crosses itself has no well-defined area and is rejected. */
export function isSelfCrossing(drawnRing: Ring): boolean {
  if (drawnRing.length < 3) return false;
  try {
    // same check as the plot editor (plots.tsx): cleanCoords drops a point placed twice (a
    // double click, the first point clicked again), which turf.kinks would report as a crossing
    return (
      turf.kinks(turf.cleanCoords(turf.polygon([[...drawnRing, drawnRing[0]]])))
        .features.length > 0
    );
  } catch {
    // fewer than 3 distinct points: no area, nothing that could cross
    return false;
  }
}

function drawingArea(drawnRings: Ring[]): number {
  return drawnRings.reduce(
    (sum, drawnRing) =>
      drawnRing.length < 3
        ? sum
        : sum + turf.area(turf.polygon([[...drawnRing, drawnRing[0]]])),
    0,
  );
}

/**
 * How the drawings cover a plot: a partial area, the whole plot (selected as a whole, without
 * a drawn area), nothing (or only a sliver), or `failed` when turf can't clip the shapes.
 */
type Coverage =
  | { status: "partial"; area: DrawnArea }
  | { status: "whole" }
  | { status: "not_covered" }
  | { status: "failed" };

/** The part of a plot covered by the drawings together (overlapping drawings count once). */
function coveredPart(plot: Plot, drawnRings: Ring[]): Coverage {
  const plotFeature = turf.multiPolygon(plot.geometry.coordinates);
  const parts: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[] = [];
  let merged: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null =
    null;
  try {
    for (const drawnRing of drawnRings) {
      if (drawnRing.length < 3) continue;
      const part = turf.intersect(
        turf.featureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>([
          plotFeature,
          turf.polygon([[...drawnRing, drawnRing[0]]]),
        ]),
      );
      if (part) parts.push(part);
    }
    if (parts.length === 0) return { status: "not_covered" };
    merged =
      parts.length === 1 ? parts[0] : turf.union(turf.featureCollection(parts));
  } catch {
    // a degenerate drawing (or plot geometry): the caller keeps the selection unchanged
    return { status: "failed" };
  }
  if (!merged) return { status: "not_covered" };
  const plotArea = turf.area(plotFeature);
  const size = Math.round(turf.area(merged));
  const isSliver =
    size < plotArea * MIN_PLOT_SHARE &&
    size < drawingArea(drawnRings) * MIN_DRAWING_SHARE;
  if (size === 0 || isSliver) return { status: "not_covered" };
  if (size >= plotArea * WHOLE_PLOT_SHARE) return { status: "whole" };
  const coordinates =
    merged.geometry.type === "Polygon"
      ? [merged.geometry.coordinates]
      : merged.geometry.coordinates;
  return {
    status: "partial",
    area: {
      geometry: { type: "MultiPolygon", coordinates },
      size,
      drawnRings,
      wholePlot: false,
    },
  };
}

function bboxesOverlap(first: GeoJSON.BBox, second: GeoJSON.BBox): boolean {
  return (
    first[0] <= second[2] &&
    second[0] <= first[2] &&
    first[1] <= second[3] &&
    second[1] <= first[3]
  );
}

function sameRing(first: Ring, second: Ring): boolean {
  return (
    first.length === second.length &&
    first.every(
      ([lng, lat], index) =>
        lng === second[index][0] && lat === second[index][1],
    )
  );
}

/**
 * Applies a new or edited drawing to a selection. Every plot the drawing touches is
 * selected with the covered part as its area; a second drawing on a plot adds to its
 * area. A plot the drawings cover (nearly) fully counts as the whole plot (`wholePlot`), but
 * keeps the drawings. Plots already selected as a whole (clicked) stay whole. When an existing drawing
 * (`editedRing`) was changed, it is replaced in every plot it covered, and plots
 * that no drawing covers any more are deselected again.
 * `outcome` tells the caller when a new drawing changed nothing, so it can tell the user
 * instead of closing the drawing silently: it touches no plot (or crosses itself), only
 * plots that are already selected as a whole, or the shapes couldn't be clipped (`failed`,
 * the whole selection stays as it was).
 */
export function applyDrawing({
  plots,
  plotIds,
  drawnAreas,
  drawnRing,
  editedRing,
}: {
  plots: Plot[];
  plotIds: string[];
  drawnAreas: Record<string, DrawnArea>;
  drawnRing: Ring;
  editedRing: Ring | null;
}): {
  plotIds: string[];
  drawnAreas: Record<string, DrawnArea>;
  outcome: DrawingOutcome;
} {
  if (drawnRing.length < 3 || isSelfCrossing(drawnRing)) {
    return { plotIds, drawnAreas, outcome: "touches_no_plot" };
  }
  const unchanged = { plotIds, drawnAreas };
  const selectedAsWhole = new Set(
    plotIds.filter((plotId) => !drawnAreas[plotId]),
  );
  const drawingBbox = turf.bbox(turf.polygon([[...drawnRing, drawnRing[0]]]));
  const nextAreas = { ...drawnAreas };
  let nextPlotIds = [...plotIds];
  let touchesAnyPlot = false;
  let touchesPlotNotSelectedAsWhole = false;
  for (const plot of plots) {
    const existingRings = drawnAreas[plot.id]?.drawnRings ?? [];
    const otherRings = editedRing
      ? existingRings.filter(
          (existingRing) => !sameRing(existingRing, editedRing),
        )
      : existingRings;
    const coveredByEditedRing = otherRings.length !== existingRings.length;
    // cheap pre-check, so only plots near the drawing are clipped
    const nearDrawing = bboxesOverlap(
      drawingBbox,
      turf.bbox(turf.multiPolygon(plot.geometry.coordinates)),
    );
    if (!nearDrawing && !coveredByEditedRing) continue;

    const drawingCoverage: Coverage = nearDrawing
      ? coveredPart(plot, [drawnRing])
      : { status: "not_covered" };
    if (drawingCoverage.status === "failed") {
      return { ...unchanged, outcome: "failed" };
    }
    const touchesPlot = drawingCoverage.status !== "not_covered";
    if (touchesPlot) touchesAnyPlot = true;
    if (selectedAsWhole.has(plot.id)) continue;
    if (touchesPlot) touchesPlotNotSelectedAsWhole = true;
    if (!touchesPlot && !coveredByEditedRing) continue;

    // the drawing alone covers the plot when it has no other drawings: reuse that result
    const coverage =
      touchesPlot && otherRings.length === 0
        ? drawingCoverage
        : coveredPart(plot, touchesPlot ? [...otherRings, drawnRing] : otherRings);
    if (coverage.status === "failed") {
      return { ...unchanged, outcome: "failed" };
    }
    if (coverage.status === "not_covered") {
      delete nextAreas[plot.id];
      nextPlotIds = nextPlotIds.filter((selectedId) => selectedId !== plot.id);
      continue;
    }
    // a (nearly) fully covered plot counts as the whole plot, but keeps its drawings
    nextAreas[plot.id] =
      coverage.status === "whole"
        ? {
            geometry: plot.geometry,
            size: plot.size,
            drawnRings: touchesPlot ? [...otherRings, drawnRing] : otherRings,
            wholePlot: true,
          }
        : coverage.area;
    if (!nextPlotIds.includes(plot.id)) nextPlotIds.push(plot.id);
  }
  // Editing a drawing away from every plot is a valid change (it removes the drawing)
  if (editedRing === null && !touchesAnyPlot) {
    return { ...unchanged, outcome: "touches_no_plot" };
  }
  if (editedRing === null && !touchesPlotNotSelectedAsWhole) {
    return { ...unchanged, outcome: "only_whole_plots" };
  }
  return { plotIds: nextPlotIds, drawnAreas: nextAreas, outcome: "applied" };
}

// failed: turf couldn't clip the drawing (e.g. a degenerate outline), nothing was changed
export type DrawingOutcome =
  | "applied"
  | "touches_no_plot"
  | "only_whole_plots"
  | "failed";

/** The drawing of a plot's drawn area that contains the point, else its first drawing. */
export function drawnRingAt(
  drawnArea: DrawnArea,
  lngLat: [number, number],
): Ring {
  const containing = drawnArea.drawnRings.find((drawnRing) =>
    turf.booleanPointInPolygon(
      lngLat,
      turf.polygon([[...drawnRing, drawnRing[0]]]),
    ),
  );
  return containing ?? drawnArea.drawnRings[0];
}

/** The plot with its drawn area (if any) in place of its full geometry and size. */
export function withDrawnArea(
  plot: Plot,
  drawnAreas: Record<string, DrawnArea>,
): Plot {
  const drawnArea = drawnAreas[plot.id];
  return drawnArea
    ? { ...plot, geometry: drawnArea.geometry, size: drawnArea.size }
    : plot;
}

