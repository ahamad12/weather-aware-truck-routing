import type { Place } from '@/types/places'

export type RiskLevelName = 'low' | 'moderate' | 'high' | 'severe' | 'no_travel'

export type CheckpointDistance = 10 | 25 | 50

export type Notice = 'fewer_than_three_routes' | 'over_80000_lb_total' | 'weather_estimated'

/** The body of POST /api/trips. `departure_local` is the origin's local time, `YYYY-MM-DDTHH:MM`. */
export type TripRequest = {
  origin: Place
  destination: Place
  departure_local: string
  load_lb: number
  interval_miles: CheckpointDistance
}

export type Checkpoint = {
  mile: number
  lat: number
  lon: number
  time_zone: string
  /** UTC, such as `2026-12-24T13:00:00Z` */
  eta: string
  /** The worst of wind, rain and snow */
  level: RiskLevelName
  wind_level: RiskLevelName
  rain_level: RiskLevelName
  snow_level: RiskLevelName
  gust_warning: boolean
  light_load_warning: boolean
  wind_mph: number
  gust_mph: number
  rain_in_per_hr: number
  snow_in_per_hr: number
}

export type RouteGeometry = {
  type: 'LineString'
  /** Longitude first, as GeoJSON has it */
  coordinates: [longitude: number, latitude: number][]
}

export type Route = {
  id: number
  rank: number
  source: 'provider' | 'generated'
  distance_miles: number
  travel_minutes: number
  /** 1 (all Low) to 5 (all No Travel), weighted by miles */
  average_risk: number
  miles_by_level: Record<RiskLevelName, number>
  geometry: RouteGeometry
  checkpoints: Checkpoint[]
}

export type Trip = {
  id: string
  origin: Place
  origin_time_zone: string
  destination: Place
  departure_at: string
  load_lb: number
  interval_miles: CheckpointDistance
  /** Null when every route crosses No Travel weather */
  recommended_route_id: number | null
  reason: string
  notices: Notice[]
  /** Best first */
  routes: Route[]
}

export type ErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'no_route'
  | 'beyond_forecast'
  | 'too_many_requests'
  | 'routing_unavailable'
  | 'weather_unavailable'
  | 'places_unavailable'
  /** Never sent by the API: it failed without saying why */
  | 'server_error'
  /** Never sent by the API: the request did not reach it, or the answer was not understood */
  | 'network_error'

/** The error body every failed API call carries. */
export type ApiError = {
  code: ErrorCode
  message: string
  /** One message per field, nested fields named `origin.lat` */
  fields?: Record<string, string>
}
