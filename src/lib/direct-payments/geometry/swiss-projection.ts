import type { Position } from "./geojson";

// Swiss grid (LV95, EPSG:2056, or LV03, EPSG:21781) to WGS84 with the approximate formulas of swisstopo.
// Accuracy is about one meter, plenty for displaying parcels on a web map.
export function swissGridToWgs84(east: number, north: number): Position {
  // LV03 coordinates lack the leading 2 / 1 million digit of LV95
  const eastLv95 = east < 1_000_000 ? east + 2_000_000 : east;
  const northLv95 = north < 1_000_000 ? north + 1_000_000 : north;
  const y = (eastLv95 - 2_600_000) / 1_000_000;
  const x = (northLv95 - 1_200_000) / 1_000_000;
  const longitude =
    2.6779094 +
    4.728982 * y +
    0.791484 * y * x +
    0.1306 * y * x * x -
    0.0436 * y * y * y;
  const latitude =
    16.9023892 +
    3.238272 * x -
    0.270978 * y * y -
    0.002528 * x * x -
    0.0447 * y * y * x -
    0.014 * x * x * x;
  return [(longitude * 100) / 36, (latitude * 100) / 36];
}

export function isSwissProjection(projectionText: string | null): boolean {
  if (projectionText === null) return true;
  return /CH1903|LV95|LV03|2056|21781|Hotine_Oblique_Mercator/i.test(
    projectionText,
  );
}
