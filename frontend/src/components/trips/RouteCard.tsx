import { Badge } from '@/components/ui/badge'
import { formatDuration, formatMiles } from '@/lib/format'
import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Route } from '@/types/trips'

type Props = {
  route: Route
  selected: boolean
  recommended: boolean
  onSelect: () => void
}

/** The Severe and No Travel miles in a sentence, so the card never relies on colour alone. */
function dangerSentence(severe: number, noTravel: number): string {
  const severeMiles = Math.round(severe)
  const noTravelMiles = Math.round(noTravel)
  if (severeMiles > 0 && noTravelMiles > 0) {
    return `${formatMiles(severe)} of Severe weather and ${formatMiles(noTravel)} of No Travel weather.`
  }
  if (severeMiles > 0) return `${formatMiles(severe)} of Severe weather. No No Travel weather.`
  if (noTravelMiles > 0) return `${formatMiles(noTravel)} of No Travel weather. No Severe weather.`
  return 'No Severe or No Travel weather.'
}

export function RouteCard({ route, selected, recommended, onSelect }: Props) {
  const total = RISK_LEVELS.reduce((sum, level) => sum + route.miles_by_level[level], 0)
  // A level the route has no miles of is left out, and so is one that rounds to 0 mi in the list.
  const present = RISK_LEVELS.filter((level) => route.miles_by_level[level] > 0)
  const listed = present.filter((level) => Math.round(route.miles_by_level[level]) > 0)

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'grid w-full gap-2 rounded-xl border bg-card p-3 text-left text-sm text-card-foreground transition-colors',
        'hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
        selected && 'border-primary ring-2 ring-primary',
      )}
    >
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Route {route.rank}</span>
        {recommended && <Badge>Recommended</Badge>}
        {route.source === 'generated' && <Badge variant="outline">Generated</Badge>}
      </span>
      <span className="flex items-baseline gap-3">
        <span className="text-lg font-semibold">{formatDuration(route.travel_minutes)}</span>
        <span className="text-muted-foreground">{formatMiles(route.distance_miles)}</span>
      </span>

      {total > 0 && (
        <span aria-hidden className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
          {present.map((level) => (
            <span
              key={level}
              data-segment={level}
              className={RISK_STYLE[level].bar}
              style={{ width: `${(route.miles_by_level[level] / total) * 100}%` }}
            />
          ))}
        </span>
      )}
      <ul aria-label="Miles by risk level" className="flex flex-wrap gap-x-3 gap-y-1">
        {listed.map((level) => (
          <li key={level} className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2.5 rounded-full', RISK_STYLE[level].bar)} />
            {RISK_STYLE[level].label} {formatMiles(route.miles_by_level[level])}
          </li>
        ))}
      </ul>
      <span>{dangerSentence(route.miles_by_level.severe, route.miles_by_level.no_travel)}</span>
      <span className="text-muted-foreground">
        Average risk {route.average_risk.toFixed(1)} of 5
      </span>
    </button>
  )
}
