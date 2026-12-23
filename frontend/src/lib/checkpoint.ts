import { RISK_LEVELS } from '@/lib/risk'
import type { Checkpoint } from '@/types/trips'

export type WeatherPart = 'wind' | 'rain' | 'snow'

/** Which of wind, rain and snow set the checkpoint's level: the worst of the three (R17). */
export function levelSetBy(checkpoint: Checkpoint): WeatherPart[] {
  const parts: [WeatherPart, number][] = [
    ['wind', RISK_LEVELS.indexOf(checkpoint.wind_level)],
    ['rain', RISK_LEVELS.indexOf(checkpoint.rain_level)],
    ['snow', RISK_LEVELS.indexOf(checkpoint.snow_level)],
  ]
  const worst = Math.max(...parts.map(([, level]) => level))
  if (worst === 0) return []
  return parts.filter(([, level]) => level === worst).map(([part]) => part)
}

/** The warnings for a checkpoint, in words. Neither changes the level (R18, R35). */
export function warningsFor(checkpoint: Checkpoint): string[] {
  const warnings: string[] = []
  if (checkpoint.gust_warning) {
    warnings.push(
      `Gusts reach ${Math.round(checkpoint.gust_mph)} mph, worse than the sustained wind the level is based on.`,
    )
  }
  if (checkpoint.light_load_warning) {
    warnings.push(
      'Light load in strong wind or gusts: an empty or light truck is easier to blow over.',
    )
  }
  return warnings
}
