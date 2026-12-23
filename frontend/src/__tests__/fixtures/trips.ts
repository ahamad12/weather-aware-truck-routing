import type { Checkpoint, Route, Trip } from '@/types/trips'

const DENVER = { name: 'Denver, Colorado', lat: 39.74, lon: -104.98 }
const CHICAGO = { name: 'Chicago, Illinois', lat: 41.88, lon: -87.63 }

export function makeCheckpoint(overrides: Partial<Checkpoint> = {}): Checkpoint {
  return {
    mile: 0,
    lat: 39.74,
    lon: -104.98,
    time_zone: 'America/Denver',
    eta: '2026-12-24T13:00:00Z',
    level: 'low',
    wind_level: 'low',
    rain_level: 'low',
    snow_level: 'low',
    gust_warning: false,
    light_load_warning: false,
    wind_mph: 5,
    gust_mph: 8,
    rain_in_per_hr: 0,
    snow_in_per_hr: 0,
    ...overrides,
  }
}

/** A route due east, with a checkpoint every 25 miles. Miles by level default to all Low. */
export function makeRoute(overrides: Partial<Route> = {}): Route {
  const distance = overrides.distance_miles ?? 100
  return {
    id: 1,
    rank: 1,
    source: 'provider',
    distance_miles: distance,
    travel_minutes: 100,
    average_risk: 1,
    miles_by_level: { low: distance, moderate: 0, high: 0, severe: 0, no_travel: 0 },
    geometry: {
      type: 'LineString',
      coordinates: [
        [-104.98, 39.74],
        [-100, 39.9],
        [-95, 40.2],
      ],
    },
    checkpoints: [0, 25, 50, 75, 100].map((mile) => makeCheckpoint({ mile })),
    ...overrides,
  }
}

export function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    origin: DENVER,
    origin_time_zone: 'America/Denver',
    destination: CHICAGO,
    departure_at: '2026-12-24T13:00:00Z',
    load_lb: 35000,
    interval_miles: 25,
    recommended_route_id: 11,
    reason: 'Lowest weather risk, and no other route is faster.',
    notices: [],
    routes: [
      makeRoute({ id: 11, rank: 1, travel_minutes: 864, distance_miles: 1016 }),
      makeRoute({
        id: 12,
        rank: 2,
        travel_minutes: 996,
        distance_miles: 1156,
        source: 'generated',
      }),
      makeRoute({ id: 13, rank: 3, travel_minutes: 998, distance_miles: 1172 }),
    ],
    ...overrides,
  }
}
