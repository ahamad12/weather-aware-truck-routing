import { describe, expect, it } from 'vitest'
import {
  checkpointPoints,
  endpointPoints,
  routeLines,
  selectedRouteSegments,
  tripBounds,
} from '@/lib/mapData'
import { makeCheckpoint, makeRoute, makeTrip } from '@/__tests__/fixtures/trips'

describe('routeLines', () => {
  it('has a line for every route, marking only the selected one', () => {
    const lines = routeLines(makeTrip(), 12)

    expect(lines.features.map((f) => [f.properties.routeId, f.properties.selected])).toEqual([
      [11, false],
      [12, true],
      [13, false],
    ])
  })

  it('draws each route along its own geometry', () => {
    const trip = makeTrip()

    const lines = routeLines(trip, 11)

    expect(lines.features[0]!.geometry.coordinates).toEqual(trip.routes[0]!.geometry.coordinates)
  })

  it('marks nothing as selected when no route is', () => {
    const lines = routeLines(makeTrip(), undefined)

    expect(lines.features.every((f) => !f.properties.selected)).toBe(true)
  })
})

describe('selectedRouteSegments', () => {
  it('colours the selected route by its checkpoints, in the spec colours', () => {
    const route = makeRoute({
      id: 5,
      distance_miles: 100,
      checkpoints: [
        makeCheckpoint({ mile: 0, level: 'low' }),
        makeCheckpoint({ mile: 50, level: 'severe' }),
        makeCheckpoint({ mile: 100, level: 'no_travel' }),
      ],
    })

    const segments = selectedRouteSegments(makeTrip({ routes: [route] }), 5)

    expect(segments.features.map((f) => [f.properties.level, f.properties.color])).toEqual([
      ['low', '#2E9E5B'],
      ['severe', '#D7263D'],
      ['no_travel', '#5B1A8B'],
    ])
  })

  it('is empty when no route is selected, or the selection is not in the trip', () => {
    expect(selectedRouteSegments(makeTrip(), undefined).features).toEqual([])
    expect(selectedRouteSegments(makeTrip(), 999).features).toEqual([])
  })
})

describe('checkpointPoints', () => {
  it('has a point for each checkpoint of the selected route only, numbered in order', () => {
    const trip = makeTrip()

    const points = checkpointPoints(trip, 12)

    expect(points.features).toHaveLength(trip.routes[1]!.checkpoints.length)
    expect(points.features.map((f) => f.properties.index)).toEqual([0, 1, 2, 3, 4])
    expect(points.features.every((f) => f.properties.routeId === 12)).toBe(true)
  })

  it('puts the point where the checkpoint is, longitude first, in its level colour', () => {
    const route = makeRoute({
      id: 5,
      checkpoints: [makeCheckpoint({ lat: 38.6, lon: -90.2, level: 'high' })],
    })

    const [point] = checkpointPoints(makeTrip({ routes: [route] }), 5).features

    expect(point!.geometry.coordinates).toEqual([-90.2, 38.6])
    expect(point!.properties.color).toBe('#F07F13')
    expect(point!.properties.level).toBe('high')
  })

  it('is empty when no route is selected', () => {
    expect(checkpointPoints(makeTrip(), undefined).features).toEqual([])
  })
})

describe('endpointPoints', () => {
  it('gives the origin and the destination, longitude first', () => {
    const trip = makeTrip()

    expect(endpointPoints(trip)).toEqual({
      origin: [trip.origin.lon, trip.origin.lat],
      destination: [trip.destination.lon, trip.destination.lat],
    })
  })
})

describe('tripBounds', () => {
  it('holds every point of every route', () => {
    const a = makeRoute({
      id: 1,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-105, 39],
          [-100, 41],
        ],
      },
    })
    const b = makeRoute({
      id: 2,
      rank: 2,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-104, 38],
          [-90, 40],
        ],
      },
    })

    const inside = {
      origin: { name: 'A', lat: 39, lon: -104 },
      destination: { name: 'B', lat: 40, lon: -95 },
    }

    expect(tripBounds(makeTrip({ ...inside, routes: [a, b] }))).toEqual([
      [-105, 38],
      [-90, 41],
    ])
  })

  it('also holds the origin and destination', () => {
    const trip = makeTrip({
      origin: { name: 'A', lat: 30, lon: -120 },
      destination: { name: 'B', lat: 48, lon: -70 },
    })

    expect(tripBounds(trip)).toEqual([
      [-120, 30],
      [-70, 48],
    ])
  })
})
