import type { Place } from '@/types/places'
import type { CheckpointDistance, Trip, TripRequest } from '@/types/trips'

export const MAX_LOAD_LB = 80_000
/** The empty truck is assumed to weigh this much, so the total passes 80,000 lb above 45,000 lb. */
export const EMPTY_TRUCK_LB = 35_000
export const OVER_LIMIT_NOTE_FROM_LB = MAX_LOAD_LB - EMPTY_TRUCK_LB + 1
export const CHECKPOINT_DISTANCES: CheckpointDistance[] = [10, 25, 50]
export const DEFAULT_CHECKPOINT_DISTANCE: CheckpointDistance = 25

export type FormField = 'origin' | 'destination' | 'departure' | 'load' | 'interval'
export type FormErrors = Partial<Record<FormField, string>>

/** What the form holds while the driver fills it in. The load stays text until it is checked. */
export type TripFormValues = {
  origin: Place | null
  destination: Place | null
  departure: string
  load: string
  interval: CheckpointDistance
}

/** The lower 48 states' most easterly zone, whose clocks are ahead of all the others. */
const LATEST_CLOCK = 'America/New_York'
const HOUR_MS = 3_600_000

/**
 * The next whole hour as `YYYY-MM-DDTHH:MM`, the form's departure value. The departure is read on
 * the origin's clock, which is not known yet, so this is the hour on the clock furthest ahead:
 * wherever the trip starts, it has not passed.
 */
export function nextWholeHour(now: Date): string {
  const next = new Date((Math.floor(now.getTime() / HOUR_MS) + 1) * HOUR_MS)
  return localDateTime(next.toISOString(), LATEST_CLOCK)
}

export function buildRequest(
  values: TripFormValues,
): { request: TripRequest } | { errors: FormErrors } {
  const errors: FormErrors = {}
  const { origin, destination } = values

  if (!origin) errors.origin = 'Pick a place from the suggestions.'
  if (!destination) errors.destination = 'Pick a place from the suggestions.'
  else if (origin && origin.lat === destination.lat && origin.lon === destination.lon) {
    errors.destination = 'Pick a destination that is not the origin.'
  }
  if (!values.departure) errors.departure = 'Choose a departure date and time.'

  const load = /^\d+$/.test(values.load.trim()) ? Number(values.load.trim()) : Number.NaN
  if (!(load >= 0 && load <= MAX_LOAD_LB)) {
    errors.load = `Enter a whole number of pounds from 0 to ${MAX_LOAD_LB.toLocaleString('en-US')}.`
  }

  if (Object.keys(errors).length > 0 || !origin || !destination) return { errors }
  return {
    request: {
      origin,
      destination,
      departure_local: values.departure,
      load_lb: load,
      interval_miles: values.interval,
    },
  }
}

const FIELD_BY_API_KEY: Record<string, FormField> = {
  origin: 'origin',
  destination: 'destination',
  departure_local: 'departure',
  load_lb: 'load',
  interval_miles: 'interval',
}

/** The form field an API error key belongs to: `origin.lat` is about the origin. */
export function fieldFromApiKey(key: string): FormField | undefined {
  return FIELD_BY_API_KEY[key.split('.')[0] ?? '']
}

/** Messages from an API `fields` object, one per form field (the first wins). */
export function errorsFromApi(fields: Record<string, string> | undefined): FormErrors {
  const errors: FormErrors = {}
  for (const [key, message] of Object.entries(fields ?? {})) {
    const field = fieldFromApiKey(key)
    if (field && !errors[field]) errors[field] = message
  }
  return errors
}

/** A UTC moment as `YYYY-MM-DDTHH:MM` on the wall clock of `timeZone`. */
function localDateTime(isoUtc: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    // 'h23' gives 00 to 23, where some locales would write midnight as 24.
    hourCycle: 'h23',
  }).formatToParts(new Date(isoUtc))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

/** The form as it was filled in for a saved trip, so Edit starts from what was planned. */
export function valuesFromTrip(trip: Trip): TripFormValues {
  return {
    origin: trip.origin,
    destination: trip.destination,
    departure: localDateTime(trip.departure_at, trip.origin_time_zone),
    load: String(trip.load_lb),
    interval: trip.interval_miles,
  }
}
