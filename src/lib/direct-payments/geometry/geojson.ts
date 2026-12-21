// Minimal GeoJSON geometry types, compatible with what maplibre and turf accept
export type Position = [number, number];

export interface MultiPolygonGeometry {
  type: "MultiPolygon";
  coordinates: Position[][][];
}
