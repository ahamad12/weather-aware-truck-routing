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

/** A UTC moment in the checkpoint's own time zone, with the zone's abbreviation (R27). */
export function formatEta(isoUtc: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'short',
  })
    .format(new Date(isoUtc))
    .replace(/[\u202f\u00a0]/g, ' ')
}
