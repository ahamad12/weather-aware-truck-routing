import { describe, expect, it } from 'vitest'
import {
  OVER_LIMIT_NOTE_FROM_LB,
  buildRequest,
  fieldFromApiKey,
  nextWholeHour,
  valuesFromTrip,
  type TripFormValues,
} from '@/lib/tripForm'
import { makeTrip } from '@/__tests__/fixtures/trips'

const DENVER = { name: 'Denver, Colorado', lat: 39.74, lon: -104.98 }
const CHICAGO = { name: 'Chicago, Illinois', lat: 41.88, lon: -87.63 }

const VALID: TripFormValues = {
  origin: DENVER,
  destination: CHICAGO,
  departure: '2026-12-24T06:00',
  load: '35000',
  interval: 25,
}

describe('nextWholeHour', () => {
  it.each([
    ['2026-12-23T14:30:00Z', '2026-12-23T10:00'],
    ['2026-12-23T14:00:01Z', '2026-12-23T10:00'],
    ['2026-12-23T14:00:00Z', '2026-12-23T10:00'],
    ['2026-12-24T04:59:00Z', '2026-12-24T00:00'],
    ['2027-01-01T04:15:00Z', '2027-01-01T00:00'],
    ['2026-07-01T14:30:00Z', '2026-07-01T11:00'], // daylight time
  ])('after %s comes %s in New York', (now, expected) => {
    expect(nextWholeHour(new Date(now))).toBe(expected)
  })

  it('has not passed at any origin, even for a driver whose own clock is behind', () => {
    // 9:20 AM in Los Angeles is already 12:20 PM in New York.
    expect(nextWholeHour(new Date('2026-12-26T17:20:00Z'))).toBe('2026-12-26T13:00')
  })
})

describe('buildRequest', () => {
  it('builds the body the API expects', () => {
    expect(buildRequest(VALID)).toEqual({
      request: {
        origin: DENVER,
        destination: CHICAGO,
        departure_local: '2026-12-24T06:00',
        load_lb: 35000,
        interval_miles: 25,
      },
    })
  })

  it.each([0, 80000])('allows a load of %i', (load) => {
    expect(buildRequest({ ...VALID, load: String(load) })).toHaveProperty('request')
  })

  it.each(['', '  ', '-1', '80001', '35000.5', 'heavy', '1e3'])('refuses the load "%s"', (load) => {
    const result = buildRequest({ ...VALID, load })

    expect(result).toHaveProperty('errors.load')
  })

  it('asks for a place to be picked from the suggestions', () => {
    const result = buildRequest({ ...VALID, origin: null, destination: null })

    expect(result).toEqual({
      errors: {
        origin: 'Pick a place from the suggestions.',
        destination: 'Pick a place from the suggestions.',
      },
    })
  })

  it('asks for a departure', () => {
    expect(buildRequest({ ...VALID, departure: '' })).toHaveProperty('errors.departure')
  })

  it('reports every problem at once', () => {
    const result = buildRequest({ ...VALID, origin: null, departure: '', load: '' })

    const errors = 'errors' in result ? result.errors : {}
    expect(Object.keys(errors).sort()).toEqual(['departure', 'load', 'origin'])
  })

  it('refuses a destination that is the same place as the origin', () => {
    const result = buildRequest({ ...VALID, destination: DENVER })

    expect(result).toHaveProperty('errors.destination')
  })
})

describe('the over 80,000 lb note', () => {
  it('starts above 45,000 lb of load, as 35,000 lb is assumed for the empty truck', () => {
    expect(OVER_LIMIT_NOTE_FROM_LB).toBe(45_001)
  })
})

describe('fieldFromApiKey', () => {
  it.each([
    ['origin', 'origin'],
    ['origin.lat', 'origin'],
    ['destination.lon', 'destination'],
    ['departure_local', 'departure'],
    ['load_lb', 'load'],
    ['interval_miles', 'interval'],
  ])('puts %s beside the %s field', (key, field) => {
    expect(fieldFromApiKey(key)).toBe(field)
  })

  it('has no field for something unknown', () => {
    expect(fieldFromApiKey('surprise')).toBeUndefined()
    expect(fieldFromApiKey('non_field_errors')).toBeUndefined()
  })
})

describe('valuesFromTrip', () => {
  const TRIP = makeTrip({
    departure_at: '2026-12-24T13:00:00Z',
    origin_time_zone: 'America/Denver',
    load_lb: 22000,
    interval_miles: 50,
  })

  it('refills the form from a saved trip', () => {
    expect(valuesFromTrip(TRIP)).toEqual({
      origin: TRIP.origin,
      destination: TRIP.destination,
      departure: '2026-12-24T06:00',
      load: '22000',
      interval: 50,
    })
  })

  it("shows the departure in the origin's own time zone, not UTC or the browser's", () => {
    expect(valuesFromTrip({ ...TRIP, origin_time_zone: 'America/New_York' }).departure).toBe(
      '2026-12-24T08:00',
    )
    expect(valuesFromTrip({ ...TRIP, origin_time_zone: 'America/Los_Angeles' }).departure).toBe(
      '2026-12-24T05:00',
    )
  })

  it('moves to the previous day when the zone is behind UTC enough', () => {
    expect(valuesFromTrip({ ...TRIP, departure_at: '2026-12-25T03:30:00Z' }).departure).toBe(
      '2026-12-24T20:30',
    )
  })

  it('uses a 24 hour clock, so midnight is 00 and not 24', () => {
    expect(valuesFromTrip({ ...TRIP, departure_at: '2026-12-24T07:00:00Z' }).departure).toBe(
      '2026-12-24T00:00',
    )
  })

  it('round trips with the request the form would send', () => {
    const values = valuesFromTrip(TRIP)
    const result = buildRequest(values)

    expect(result).toHaveProperty('request.departure_local', '2026-12-24T06:00')
    expect(result).toHaveProperty('request.load_lb', 22000)
  })
})
