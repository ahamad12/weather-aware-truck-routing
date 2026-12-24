import { RISK_STYLE } from '@/lib/risk'
import type { RiskLevelName } from '@/types/trips'

/** Minutes as "14 h 24 min", rounded to the nearest minute. */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes)
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

const MILES = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** Miles to the nearest mile (R22), such as "1,016 mi". */
export const formatMiles = (miles: number) => `${MILES.format(miles)} mi`

export const riskName = (level: RiskLevelName) => RISK_STYLE[level].label

// Making a formatter is slow and using one is quick, and the slider needs one for every step.
const etaFormats = new Map<string, Intl.DateTimeFormat>()

function etaFormat(timeZone: string): Intl.DateTimeFormat {
  let format = etaFormats.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'short',
    })
    etaFormats.set(timeZone, format)
  }
  return format
}

/** A UTC moment in the checkpoint's own time zone, with the zone's abbreviation (R27). */
export function formatEta(isoUtc: string, timeZone: string): string {
  return etaFormat(timeZone)
    .format(new Date(isoUtc))
    .replace(/[\u202f\u00a0]/g, ' ')
}

// Shown values are cut, not rounded: 24.7 mph is Low, and "25 mph" beside it would look wrong.
const cut = (value: number, places: number) =>
  Math.floor(value * 10 ** places + 1e-6) / 10 ** places

export function formatWind(mph: number): string {
  return `${cut(mph, 0)} mph`
}

function formatRate(value: number, noTravelAbove: number): string {
  const shown = cut(value, 2)
  // No Travel starts just above its limit, so a value cut back to the limit says "over".
  const over = value > noTravelAbove && shown <= noTravelAbove
  return `${over ? 'over ' : ''}${shown.toFixed(2)} in/hr`
}

export const formatRain = (inPerHr: number) => formatRate(inPerHr, 1)
export const formatSnow = (inPerHr: number) => formatRate(inPerHr, 3)
