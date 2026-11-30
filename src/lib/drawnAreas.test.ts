import * as turf from "@turf/turf";
import { describe, expect, test } from "vitest";
import type { Plot } from "@/api/types";
import {
  applyDrawing,
  drawnRingAt,
  isSelfCrossing,
  withDrawnArea,
} from "./drawnAreas";

// a square plot of about 76 m × 111 m near 8° E / 47° N
const squareCoordinates = [
  [
    [
      [8, 47],
      [8.001, 47],
      [8.001, 47.001],
      [8, 47.001],
      [8, 47],
    ],
  ],
];
const squareSize = Math.round(turf.area(turf.multiPolygon(squareCoordinates)));

function plot(
  id: string,
  coordinates: number[][][][] = squareCoordinates,
): Plot {
  return {
    id,
    farmId: "farm",
    name: `Plot ${id}`,
    localId: null,
    usage: null,
    cuttingDate: null,
    geometry: { type: "MultiPolygon", coordinates },
    size: Math.round(turf.area(turf.multiPolygon(coordinates))),
    additionalNotes: null,
    archivedAt: null,
    currentCropRotation: null,
  };
}

// the left half of the plot
const leftHalf: [number, number][] = [
  [8, 47],
  [8.0005, 47],
  [8.0005, 47.001],
  [8, 47.001],
];
// the right quarter of the plot, not touching the left half
const rightQuarter: [number, number][] = [
  [8.00075, 47],
  [8.001, 47],
  [8.001, 47.001],
  [8.00075, 47.001],
];
// a "bow tie": the outline crosses itself in the middle
const bowTie: [number, number][] = [
  [8, 47],
  [8.001, 47.001],
  [8.001, 47],
  [8, 47.001],
];
// outside every plot
const farAway: [number, number][] = [
  [9, 46],
  [9.001, 46],
  [9.001, 46.001],
];

// a new drawing on an empty selection
function drawOn(plots: Plot[], drawnRing: [number, number][]) {
  return applyDrawing({
    plots,
    plotIds: [],
    drawnAreas: {},
    drawnRing,
    editedRing: null,
  });
}

describe("drawing on an empty selection", () => {
  test("keeps the covered part of a plot", () => {
    const next = drawOn([plot("a")], leftHalf);
    expect(next.plotIds).toEqual(["a"]);
    expect(next.drawnAreas.a.geometry.type).toBe("MultiPolygon");
    // about half of the plot
    expect(next.drawnAreas.a.size / squareSize).toBeCloseTo(0.5, 2);
  });

  test("a drawing around the whole plot selects it as a whole", () => {
    const next = drawOn(
      [plot("a")],
      [
        [7.999, 46.999],
        [8.002, 46.999],
        [8.002, 47.002],
        [7.999, 47.002],
      ],
    );
    expect(next.outcome).toBe("applied");
    expect(next.plotIds).toEqual(["a"]);
    // shown and toggled like a plot clicked on the map, but the drawing is kept
    expect(next.drawnAreas.a.wholePlot).toBe(true);
    expect(next.drawnAreas.a.size).toBe(squareSize);
    expect(next.drawnAreas.a.geometry.coordinates).toEqual(squareCoordinates);
  });

  test("a self-crossing drawing selects nothing", () => {
    expect(isSelfCrossing(bowTie)).toBe(true);
    expect(isSelfCrossing(leftHalf)).toBe(false);
    expect(drawOn([plot("a")], bowTie).plotIds).toEqual([]);
  });

  test("keeps a small spot drawn inside a large plot", () => {
    // about 154 m x 167 m (2.6 ha); the spot is about 15 m x 15 m, under 1 % of the plot
    const largePlot = plot("large", [
      [
        [
          [8, 47],
          [8.002, 47],
          [8.002, 47.0015],
          [8, 47.0015],
          [8, 47],
        ],
      ],
    ]);
    const spot: [number, number][] = [
      [8.001, 47.0007],
      [8.0012, 47.0007],
      [8.0012, 47.000835],
      [8.001, 47.000835],
    ];
    const next = drawOn([largePlot], spot);
    expect(next.plotIds).toEqual(["large"]);
    expect(next.drawnAreas.large.size / largePlot.size).toBeLessThan(0.01);
  });

  test("a point placed twice (double click, first point clicked again) isn't a self-crossing", () => {
    expect(
      isSelfCrossing([
        [8, 47],
        [8.001, 47],
        [8.001, 47],
        [8.001, 47.001],
      ]),
    ).toBe(false);
    expect(
      isSelfCrossing([
        [8, 47],
        [8.001, 47],
        [8.001, 47.001],
        [8, 47],
      ]),
    ).toBe(false);
  });

  test("leaves out a neighbour the drawing only overlaps by a sliver", () => {
    // the left half, reaching 0.5 m into the neighbour to the right
    const overlappingEdge: [number, number][] = [
      [8, 47],
      [8.001006, 47],
      [8.001006, 47.001],
      [8, 47.001],
    ];
    const neighbour = plot("b", [
      [
        [
          [8.001, 47],
          [8.002, 47],
          [8.002, 47.001],
          [8.001, 47.001],
          [8.001, 47],
        ],
      ],
    ]);
    expect(drawOn([plot("a"), neighbour], overlappingEdge).plotIds).toEqual([
      "a",
    ]);
  });

  test("ignores plots outside the drawing and drawings with fewer than 3 points", () => {
    expect(drawOn([plot("a")], farAway).plotIds).toEqual([]);
    expect(
      drawOn(
        [plot("a")],
        [
          [8, 47],
          [8.001, 47],
        ],
      ).plotIds,
    ).toEqual([]);
  });
});

describe("withDrawnArea", () => {
  test("replaces geometry and size only for plots with a drawn area", () => {
    const drawnAreas = {
      a: {
        geometry: {
          type: "MultiPolygon" as const,
          coordinates: squareCoordinates,
        },
        size: 1234,
        drawnRings: [leftHalf],
        wholePlot: false,
      },
    };
    expect(withDrawnArea(plot("a"), drawnAreas).size).toBe(1234);
    expect(withDrawnArea(plot("b"), drawnAreas).size).toBe(squareSize);
  });
});

describe("applyDrawing", () => {
  test("selects the touched plots and keeps the drawing for editing", () => {
    const next = applyDrawing({
      plots: [plot("a")],
      plotIds: [],
      drawnAreas: {},
      drawnRing: leftHalf,
      editedRing: null,
    });
    expect(next.outcome).toBe("applied");
    expect(next.plotIds).toEqual(["a"]);
    expect(next.drawnAreas.a.drawnRings).toEqual([leftHalf]);
  });

  test("a new drawing that touches no plot or crosses itself isn't applied", () => {
    for (const drawnRing of [farAway, bowTie]) {
      const next = applyDrawing({
        plots: [plot("a")],
        plotIds: [],
        drawnAreas: {},
        drawnRing,
        editedRing: null,
      });
      expect(next.outcome).toBe("touches_no_plot");
      expect(next.plotIds).toEqual([]);
      expect(next.drawnAreas).toEqual({});
    }
  });

  test("a plot already selected as a whole stays whole", () => {
    const next = applyDrawing({
      plots: [plot("a")],
      plotIds: ["a"],
      drawnAreas: {},
      drawnRing: leftHalf,
      editedRing: null,
    });
    // nothing changed: the caller tells the user to deselect the plot first
    expect(next.outcome).toBe("only_whole_plots");
    expect(next.plotIds).toEqual(["a"]);
    expect(next.drawnAreas).toEqual({});
  });

  test("a second drawing on a plot adds to its area, editing one keeps the other", () => {
    const first = applyDrawing({
      plots: [plot("a")],
      plotIds: [],
      drawnAreas: {},
      drawnRing: leftHalf,
      editedRing: null,
    });
    const second = applyDrawing({
      plots: [plot("a")],
      plotIds: first.plotIds,
      drawnAreas: first.drawnAreas,
      drawnRing: rightQuarter,
      editedRing: null,
    });
    expect(second.drawnAreas.a.drawnRings).toEqual([leftHalf, rightQuarter]);
    expect(second.drawnAreas.a.size / squareSize).toBeCloseTo(0.75, 2);
    // clicking inside the right strip reopens that drawing
    expect(drawnRingAt(second.drawnAreas.a, [8.0009, 47.0005])).toEqual(
      rightQuarter,
    );

    // the right strip is moved away: only the left half is left
    const edited = applyDrawing({
      plots: [plot("a")],
      plotIds: second.plotIds,
      drawnAreas: second.drawnAreas,
      drawnRing: farAway,
      editedRing: rightQuarter,
    });
    expect(edited.outcome).toBe("applied");
    expect(edited.plotIds).toEqual(["a"]);
    expect(edited.drawnAreas.a.drawnRings).toEqual([leftHalf]);
    expect(edited.drawnAreas.a.size / squareSize).toBeCloseTo(0.5, 2);
  });

  test("an edited drawing that no longer touches a plot deselects it", () => {
    const first = applyDrawing({
      plots: [plot("a")],
      plotIds: ["b"],
      drawnAreas: {},
      drawnRing: leftHalf,
      editedRing: null,
    });
    // the drawing is moved away from plot a
    const moved = farAway;
    const edited = applyDrawing({
      plots: [plot("a")],
      plotIds: first.plotIds,
      drawnAreas: first.drawnAreas,
      drawnRing: moved,
      editedRing: leftHalf,
    });
    expect(edited.plotIds).toEqual(["b"]);
    expect(edited.drawnAreas).toEqual({});
  });

  test("an edited drawing that grows over the whole plot selects it as a whole", () => {
    const first = applyDrawing({
      plots: [plot("a")],
      plotIds: [],
      drawnAreas: {},
      drawnRing: leftHalf,
      editedRing: null,
    });
    const grown: [number, number][] = [
      [7.999, 46.999],
      [8.002, 46.999],
      [8.002, 47.002],
      [7.999, 47.002],
    ];
    const edited = applyDrawing({
      plots: [plot("a")],
      plotIds: first.plotIds,
      drawnAreas: first.drawnAreas,
      drawnRing: grown,
      editedRing: leftHalf,
    });
    expect(edited.plotIds).toEqual(["a"]);
    expect(edited.drawnAreas.a.wholePlot).toBe(true);
    expect(edited.drawnAreas.a.size).toBe(squareSize);
    expect(edited.drawnAreas.a.drawnRings).toEqual([grown]);
  });

  test("editing a drawing away from a plot it covered fully deselects that plot", () => {
    // plot b lies right of a; the drawing covers a fully and the left half of b
    const neighbour = plot("b", [
      [
        [
          [8.001, 47],
          [8.002, 47],
          [8.002, 47.001],
          [8.001, 47.001],
          [8.001, 47],
        ],
      ],
    ]);
    const acrossBoth: [number, number][] = [
      [7.9995, 46.9995],
      [8.0015, 46.9995],
      [8.0015, 47.0015],
      [7.9995, 47.0015],
    ];
    const first = drawOn([plot("a"), neighbour], acrossBoth);
    expect(first.plotIds).toEqual(["a", "b"]);
    expect(first.drawnAreas.a.wholePlot).toBe(true);
    expect(first.drawnAreas.b.wholePlot).toBe(false);

    // the drawing is reopened on b and shrunk to b only
    const onlyB: [number, number][] = [
      [8.0012, 47.0002],
      [8.0018, 47.0002],
      [8.0018, 47.0008],
      [8.0012, 47.0008],
    ];
    const edited = applyDrawing({
      plots: [plot("a"), neighbour],
      plotIds: first.plotIds,
      drawnAreas: first.drawnAreas,
      drawnRing: onlyB,
      editedRing: acrossBoth,
    });
    expect(edited.outcome).toBe("applied");
    expect(edited.plotIds).toEqual(["b"]);
    expect(edited.drawnAreas.a).toBeUndefined();
    expect(edited.drawnAreas.b.drawnRings).toEqual([onlyB]);
  });

  test("a drawing turf can't clip leaves the whole selection unchanged", () => {
    const first = drawOn([plot("a")], leftHalf);
    // a broken point in the plot geometry makes turf.intersect throw
    const brokenPlot = plot("a", [
      [
        [
          [8, 47],
          [8.001, 47],
          [8.001, 47.001],
          [Number.NaN, 47.0005],
          [8, 47.001],
          [8, 47],
        ],
      ],
    ]);
    const edited = applyDrawing({
      plots: [brokenPlot],
      plotIds: first.plotIds,
      drawnAreas: first.drawnAreas,
      drawnRing: rightQuarter,
      editedRing: leftHalf,
    });
    expect(edited.outcome).toBe("failed");
    expect(edited.plotIds).toEqual(["a"]);
    expect(edited.drawnAreas).toBe(first.drawnAreas);
  });
});
