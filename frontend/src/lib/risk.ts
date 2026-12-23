import type { RiskLevelName } from '@/types/trips'

/** Lowest risk first. The position is the level's number, 1 to 5, in spec/requirements.md. */
export const RISK_LEVELS: readonly RiskLevelName[] = [
  'low',
  'moderate',
  'high',
  'severe',
  'no_travel',
]

/**
 * Names and colours (spec/screen.md). The class names are written out in full so Tailwind sees
 * them. Colour is never the only signal, so the name is always shown with it.
 */
export const RISK_STYLE: Record<RiskLevelName, { label: string; bar: string; hex: string }> = {
  low: { label: 'Low', bar: 'bg-risk-low', hex: '#2E9E5B' },
  moderate: { label: 'Moderate', bar: 'bg-risk-moderate', hex: '#E3B505' },
  high: { label: 'High', bar: 'bg-risk-high', hex: '#F07F13' },
  severe: { label: 'Severe', bar: 'bg-risk-severe', hex: '#D7263D' },
  no_travel: { label: 'No Travel', bar: 'bg-risk-no-travel', hex: '#5B1A8B' },
}

export function worstLevel(levels: readonly RiskLevelName[]): RiskLevelName {
  return levels.reduce<RiskLevelName>(
    (worst, level) => (RISK_LEVELS.indexOf(level) > RISK_LEVELS.indexOf(worst) ? level : worst),
    'low',
  )
}
