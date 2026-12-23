import { RISK_STYLE } from '@/lib/risk'
import { splitRouteByRisk } from '@/lib/routeSegments'
import type { Bounds, FeatureCollection, LineFeature, PointFeature, Position } from '@/types/geo'
import type { RiskLevelName, Trip } from '@/types/trips'

export type RouteLineProperties = { routeId: number; selected: boolean }
export type SegmentProperties = {
  routeId: number
  selected: boolean
  level: RiskLevelName
  color: string
}
export type CheckpointProperties = {
  routeId: number
  selected: boolean
  index: number
  level: RiskLevelName
  color: string
}

const collection = <F>(features: F[]): FeatureCollection<F> => ({
  type: 'FeatureCollection',
  features,
})

/** Every route as a line, for the grey lines and for clicking one to select it. */
export function routeLines(trip: Trip, selectedRouteId: number | undefined) {
  return collection<LineFeature<RouteLineProperties>>(
    trip.routes.map((route) => ({
      type: 'Feature',
      properties: { routeId: route.id, selected: route.id === selectedRouteId },
      geometry: route.geometry,
    })),
  )
}

/** Every route cut into pieces coloured by risk level, marking the selected one. */
export function riskSegments(trip: Trip, selectedRouteId: number | undefined) {
  return collection<LineFeature<SegmentProperties>>(
    trip.routes.flatMap((route) =>
      splitRouteByRisk(route.geometry.coordinates, route.distance_miles, route.checkpoints).map(
        (segment): LineFeature<SegmentProperties> => ({
          type: 'Feature',
          properties: {
            routeId: route.id,
            selected: route.id === selectedRouteId,
            level: segment.level,
            color: RISK_STYLE[segment.level].hex,
          },
          geometry: { type: 'LineString', coordinates: segment.coordinates },
        }),
      ),
    ),
  )
}

/** Every checkpoint of every route. `routeId` and `index` find it again on a click. */
export function checkpointPoints(trip: Trip, selectedRouteId: number | undefined) {
  return collection<PointFeature<CheckpointProperties>>(
    trip.routes.flatMap((route) =>
      route.checkpoints.map((checkpoint, index): PointFeature<CheckpointProperties> => ({
        type: 'Feature',
        properties: {
          routeId: route.id,
          selected: route.id === selectedRouteId,
          index,
          level: checkpoint.level,
          color: RISK_STYLE[checkpoint.level].hex,
        },
        geometry: { type: 'Point', coordinates: [checkpoint.lon, checkpoint.lat] },
      })),
    ),
  )
}

export function endpointPoints(trip: Trip): { origin: Position; destination: Position } {
  return {
    origin: [trip.origin.lon, trip.origin.lat],
    destination: [trip.destination.lon, trip.destination.lat],
  }
}

/** A box around every route and both ends, to fit the map to. */
export function tripBounds(trip: Trip): Bounds {
  const points: Position[] = [
    ...trip.routes.flatMap((route) => route.geometry.coordinates),
    [trip.origin.lon, trip.origin.lat],
    [trip.destination.lon, trip.destination.lat],
  ]
  const lons = points.map(([lon]) => lon)
  const lats = points.map(([, lat]) => lat)
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ]
}
