import { CheckpointList } from '@/components/trips/CheckpointList'
import { Notices } from '@/components/trips/Notices'
import { Recommendation } from '@/components/trips/Recommendation'
import { RouteCard } from '@/components/trips/RouteCard'
import { cn } from '@/lib/utils'
import type { Trip } from '@/types/trips'

type Props = {
  trip: Trip
  selectedRouteId: number
  onSelectRoute: (routeId: number) => void
  /** The route being pointed at or focused, or undefined */
  onPreviewRoute?: (routeId: number | undefined) => void
  /** True while a new trip is being planned: the old result stays, but faded */
  dimmed?: boolean
}

export function TripResults({
  trip,
  selectedRouteId,
  onSelectRoute,
  onPreviewRoute,
  dimmed = false,
}: Props) {
  const routes = [...trip.routes].sort((a, b) => a.rank - b.rank)
  const selected = routes.find((route) => route.id === selectedRouteId)
  const fastest = Math.min(...routes.map((route) => route.travel_minutes))

  return (
    <div
      data-testid="trip-results"
      aria-busy={dimmed}
      className={cn(
        'grid gap-4 transition-opacity motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2',
        dimmed && 'opacity-50',
      )}
    >
      <Recommendation trip={trip} />
      <Notices notices={trip.notices} />
      <div className="grid gap-2">
        {/* The cards speak for themselves; the heading is for screen readers. */}
        <h2 className="sr-only">Compare routes</h2>
        <ul className="grid gap-2">
          {routes.map((route) => (
            <li key={route.id}>
              <RouteCard
                route={route}
                selected={route.id === selectedRouteId}
                recommended={route.id === trip.recommended_route_id}
                fastestMinutes={routes.length > 1 ? fastest : undefined}
                onSelect={() => onSelectRoute(route.id)}
                onPreview={(pointed) => onPreviewRoute?.(pointed ? route.id : undefined)}
              />
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-card md:shadow-float">
        {selected && <CheckpointList key={selected.id} route={selected} />}
        <p className="px-3 pb-3 text-xs text-muted-foreground">ETAs assume non-stop driving.</p>
      </div>
    </div>
  )
}
