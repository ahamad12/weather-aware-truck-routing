import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Route } from '@/types/trips'

/** The route's miles as one bar in the risk colours. The list beside it says the same in words. */
export function RiskBar({
  miles,
  className,
}: {
  miles: Route['miles_by_level']
  className?: string
}) {
  const total = RISK_LEVELS.reduce((sum, level) => sum + miles[level], 0)
  if (total <= 0) return null
  return (
    <span
      aria-hidden
      className={cn('flex h-2 w-full gap-0.5 overflow-hidden rounded-full', className)}
    >
      {RISK_LEVELS.filter((level) => miles[level] > 0).map((level) => (
        <span
          key={level}
          data-segment={level}
          className={RISK_STYLE[level].bar}
          style={{ width: `${(miles[level] / total) * 100}%` }}
        />
      ))}
    </span>
  )
}
