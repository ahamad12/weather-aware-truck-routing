import { TriangleAlert } from 'lucide-react'
import { RiskBar } from '@/components/app/RiskBar'
import { Badge } from '@/components/ui/badge'
import { windWarning } from '@/lib/checkpoint'
import { formatDuration, formatMiles } from '@/lib/format'
import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Route } from '@/types/trips'

type Props = {
  route: Route
  selected: boolean
  recommended: boolean
  /** The quickest route's time, to say how much longer this one takes */
  fastestMinutes?: number
  onSelect: () => void
  /** Pointed at or focused, and then no longer */
  onPreview?: (pointed: boolean) => void
}

/** A stretch too short to round to a mile still counts in the ranking, so it is never hidden. */
const miles = (value: number) => (Math.round(value) === 0 ? 'under 1 mi' : formatMiles(value))

/** The Severe and No Travel miles in a sentence, so the card never relies on colour alone. */
function dangerSentence(severe: number, noTravel: number): string {
  if (severe > 0 && noTravel > 0) {
    return `${miles(severe)} of Severe weather and ${miles(noTravel)} of No Travel weather.`
  }
  if (severe > 0) return `${miles(severe)} of Severe weather, none at No Travel level.`
  if (noTravel > 0) return `${miles(noTravel)} of No Travel weather, none at Severe level.`
  return 'No Severe or No Travel weather.'
}

function comparedToFastest(minutes: number, fastest: number): string {
  const extra = Math.round(minutes - fastest)
  return extra > 0 ? `${formatDuration(extra)} longer than the fastest` : 'Fastest'
}

export function RouteCard({
  route,
  selected,
  recommended,
  fastestMinutes,
  onSelect,
  onPreview,
}: Props) {
  const listed = RISK_LEVELS.filter((level) => route.miles_by_level[level] > 0)
  const warning = windWarning(route.checkpoints)
  const { severe, no_travel: noTravel } = route.miles_by_level
  const dangerous = severe > 0 || noTravel > 0

  return (
    <button
      type="button"
      onClick={onSelect}
      onPointerEnter={() => onPreview?.(true)}
      onPointerLeave={() => onPreview?.(false)}
      onFocus={() => onPreview?.(true)}
      onBlur={() => onPreview?.(false)}
      aria-pressed={selected}
      className={cn(
        'relative grid w-full gap-2 rounded-xl p-3 pl-4 text-left text-sm text-card-foreground',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'md:shadow-float',
        selected ? 'bg-secondary' : 'bg-card hover:bg-secondary',
      )}
    >
      {/* The chosen route is filled and marked, so it is not told by fill alone. */}
      {selected && (
        <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-primary" />
      )}
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-base font-bold">Route {route.rank}</span>
        {recommended && <Badge>Recommended</Badge>}
        {route.source === 'generated' && <Badge variant="outline">Generated</Badge>}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-lg font-bold">{formatDuration(route.travel_minutes)}</span>
        <span className="text-muted-foreground">{formatMiles(route.distance_miles)}</span>
        {fastestMinutes !== undefined && (
          <span className="text-muted-foreground">
            {comparedToFastest(route.travel_minutes, fastestMinutes)}
          </span>
        )}
      </span>

      <RiskBar miles={route.miles_by_level} />
      <ul aria-label="Miles by risk level" className="flex flex-wrap gap-x-3 gap-y-1">
        {listed.map((level) => (
          <li key={level} className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2.5 rounded-full', RISK_STYLE[level].bar)} />
            {RISK_STYLE[level].label} {miles(route.miles_by_level[level])}
          </li>
        ))}
      </ul>
      <span className={cn('flex items-center gap-1.5', dangerous && 'font-bold text-destructive')}>
        {dangerous && <TriangleAlert aria-hidden className="size-4 shrink-0" />}
        <span>{dangerSentence(severe, noTravel)}</span>
      </span>
      {warning && (
        <span className="rounded-md bg-warning-surface px-2 py-1 text-warning-foreground">
          {warning}
        </span>
      )}
      <span className="text-muted-foreground">
        Average risk {route.average_risk.toFixed(3)} of 5
      </span>
      {route.source === 'generated' && (
        <span className="text-xs text-muted-foreground">
          An extra route, made by going through another point on the way.
        </span>
      )}
    </button>
  )
}
