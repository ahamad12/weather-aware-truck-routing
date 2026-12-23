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
  /** True while a new trip is being planned: the old result stays, but faded */
  dimmed?: boolean
}

export function TripResults({ trip, selectedRouteId, onSelectRoute, dimmed = false }: Props) {
  const routes = [...trip.routes].sort((a, b) => a.rank - b.rank)
  const selected = routes.find((route) => route.id === selectedRouteId)

  return (
    <div
      data-testid="trip-results"
      aria-busy={dimmed}
      className={cn('grid gap-3 transition-opacity', dimmed && 'opacity-50')}
    >
      <Recommendation trip={trip} />
      <Notices notices={trip.notices} />
      <ul className="grid gap-2">
        {routes.map((route) => (
          <li key={route.id}>
            <RouteCard
              route={route}
              selected={route.id === selectedRouteId}
              recommended={route.id === trip.recommended_route_id}
              onSelect={() => onSelectRoute(route.id)}
            />
          </li>
        ))}
      </ul>
      {selected && <CheckpointList key={selected.id} route={selected} />}
      <p className="text-xs text-muted-foreground">ETAs assume non-stop driving.</p>
    </div>
  )
}
