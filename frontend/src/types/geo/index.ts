/** Longitude first, as GeoJSON has it. */
export type Position = [longitude: number, latitude: number]

export type LineFeature<P> = {
  type: 'Feature'
  properties: P
  geometry: { type: 'LineString'; coordinates: Position[] }
}

export type PointFeature<P> = {
  type: 'Feature'
  properties: P
  geometry: { type: 'Point'; coordinates: Position }
}

export type FeatureCollection<F> = { type: 'FeatureCollection'; features: F[] }

/** South-west and north-east corners */
export type Bounds = [southWest: Position, northEast: Position]
