import { TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatDuration, formatMiles } from '@/lib/format'
import type { Trip } from '@/types/trips'

/** Which route to take and why, or a warning not to drive when no route is safe (R24, R25). */
export function Recommendation({ trip }: { trip: Trip }) {
  const route = trip.routes.find((r) => r.id === trip.recommended_route_id)

  if (!route) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Do not drive</AlertTitle>
        <AlertDescription>{trip.reason}</AlertDescription>
      </Alert>
    )
  }

  return (
    <section
      aria-label="Recommendation"
      className="grid gap-1 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"
    >
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Recommended route
      </h2>
      <p className="text-base font-semibold">
        Route {route.rank} · {formatDuration(route.travel_minutes)} ·{' '}
        {formatMiles(route.distance_miles)}
      </p>
      <p>{trip.reason}</p>
    </section>
  )
}
