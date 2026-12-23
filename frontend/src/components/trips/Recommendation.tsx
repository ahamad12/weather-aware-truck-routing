import { OctagonX } from 'lucide-react'
import { RiskBar } from '@/components/app/RiskBar'
import { windWarning } from '@/lib/checkpoint'
import { formatDuration, formatEta, formatMiles } from '@/lib/format'
import type { Trip } from '@/types/trips'

/** Which route to take and why, or a warning not to drive when no route is safe (R24, R25). */
export function Recommendation({ trip }: { trip: Trip }) {
  const route = trip.routes.find((r) => r.id === trip.recommended_route_id)

  if (!route) {
    return (
      <div
        role="alert"
        className="grid gap-2 rounded-xl bg-danger-surface p-4 text-danger-foreground md:shadow-float"
      >
        <p className="flex items-center gap-2 text-2xl font-bold">
          <OctagonX aria-hidden className="size-6 shrink-0" />
          Do not drive
        </p>
        <p className="text-sm">{trip.reason}</p>
        <p className="text-sm">The routes below are listed so you can see where the danger is.</p>
      </div>
    )
  }

  // The last checkpoint is at the destination (R10).
  const arrival = route.checkpoints.at(-1)
  const warning = windWarning(route.checkpoints)

  return (
    <section
      aria-label="Recommendation"
      className="grid gap-3 rounded-xl bg-card p-4 md:shadow-float"
    >
      <h2 className="text-[1.75rem] leading-tight font-bold">Take Route {route.rank}</h2>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-muted-foreground">Drive time</dt>
          <dd className="text-lg font-bold">{formatDuration(route.travel_minutes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Distance</dt>
          <dd className="text-lg font-bold">{formatMiles(route.distance_miles)}</dd>
        </div>
        {arrival && (
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">Arrives, driving non-stop</dt>
            <dd className="text-sm font-medium">{formatEta(arrival.eta, arrival.time_zone)}</dd>
          </div>
        )}
      </dl>
      <RiskBar miles={route.miles_by_level} />
      <p className="text-sm">{trip.reason}</p>
      {warning && (
        <p className="rounded-md bg-warning-surface p-2 text-sm text-warning-foreground">
          {warning}
        </p>
      )}
    </section>
  )
}
