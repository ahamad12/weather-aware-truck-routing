import { formatWind } from '@/lib/format'
import { RISK_LEVELS } from '@/lib/risk'
import type { Checkpoint, RiskLevelName } from '@/types/trips'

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
      `Gusts reach ${formatWind(checkpoint.gust_mph)}, worse than the sustained wind the level is based on.`,
    )
  }
  if (checkpoint.light_load_warning) {
    warnings.push(
      'Light load in strong wind or gusts: an empty or light truck is easier to blow over.',
    )
  }
  return warnings
}

/** Neighbouring checkpoints at the same level, so a long route reads as a few stretches of road. */
export type Stretch = { level: RiskLevelName; checkpoints: [Checkpoint, ...Checkpoint[]] }

export function stretches(checkpoints: readonly Checkpoint[]): Stretch[] {
  const result: Stretch[] = []
  for (const checkpoint of checkpoints) {
    const current = result.at(-1)
    if (current?.level === checkpoint.level) current.checkpoints.push(checkpoint)
    else result.push({ level: checkpoint.level, checkpoints: [checkpoint] })
  }
  return result
}

/** One line about a whole route's wind warnings, so strong gusts are not hidden in the details. */
export function windWarning(checkpoints: readonly Checkpoint[]): string | null {
  const warned = checkpoints.filter((c) => c.gust_warning || c.light_load_warning)
  if (warned.length === 0) return null
  const gust = Math.max(...warned.map((c) => c.gust_mph))
  const where = warned.length === 1 ? '1 checkpoint' : `${warned.length} checkpoints`
  return `Wind warning at ${where}: gusts up to ${formatWind(gust)}.`
}
