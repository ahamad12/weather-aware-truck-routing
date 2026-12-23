import { useRef, useState } from 'react'
import { HeatmapBar } from '@/components/map/HeatmapBar'
import { RouteMap } from '@/components/map/RouteMap'
import { PlanError } from '@/components/trips/PlanError'
import { TripForm } from '@/components/trips/TripForm'
import { TripResults } from '@/components/trips/TripResults'
import { TripSummaryBar } from '@/components/trips/TripSummaryBar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useHeatmap } from '@/hooks/useHeatmap'
import { usePlanTrip } from '@/hooks/usePlanTrip'
import { useTrip } from '@/hooks/useTrip'
import { useTripId } from '@/hooks/useTripId'
import { createTimeStore } from '@/lib/timeStore'
import { errorsFromApi, valuesFromTrip } from '@/lib/tripForm'
import { cn } from '@/lib/utils'
import type { HeatmapMode } from '@/types/heatmap'
import type { Trip } from '@/types/trips'

/** The recommended route, or the best ranked one when none is recommended. */
function defaultRouteId(trip: Trip): number | undefined {
  return trip.recommended_route_id ?? trip.routes[0]?.id
}

export default function App() {
  const [tripId, openTrip] = useTripId()
  const tripQuery = useTrip(tripId)
  const trip = tripQuery.data

  const [editing, setEditing] = useState(false)
  // The driver's pick, forgotten when a different trip arrives.
  const [pick, setPick] = useState<{ tripId: string; routeId: number } | null>(null)

  const [previewRouteId, setPreviewRouteId] = useState<number>()
  const heatmap = useHeatmap(trip?.id)
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('risk')
  // A new slider time for each trip, so another trip starts at its own departure.
  const [clock, setClock] = useState(() => ({ tripId: trip?.id, time: createTimeStore() }))
  if (clock.tripId !== trip?.id) setClock({ tripId: trip?.id, time: createTimeStore() })

  // The map keeps what it shows clear of these two, which float over it on a wide screen.
  const plannerRef = useRef<HTMLElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [panels] = useState(() => ({ side: plannerRef, bottom: barRef }))

  const plan = usePlanTrip((planned) => {
    setEditing(false)
    openTrip(planned.id)
  })

  const selectedRouteId =
    trip && pick?.tripId === trip.id ? pick.routeId : trip ? defaultRouteId(trip) : undefined
  // Planning starts from the open form (Edit), and the form stays open, locked, until it succeeds.
  const folded = trip !== undefined && !editing

  const retryPlan = () => {
    if (plan.variables) plan.mutate(plan.variables)
  }
  // A problem with one field is shown beside it. Other failures get an alert.
  const planErrorHasFields = plan.error && Object.keys(errorsFromApi(plan.error.fields)).length > 0
  const loadError = tripQuery.error

  return (
    <main className="flex flex-col [--planner:20rem] md:relative md:block md:h-dvh md:min-h-[35rem] md:overflow-hidden lg:[--planner:23.75rem]">
      {/* On phones the three are stacked, map first. On wider screens the map fills the window and
          the other two float over it. A short window scrolls rather than let them cover the map. */}
      <aside
        ref={plannerRef}
        aria-label="Trip planner"
        // No panel of its own: its cards float on the map, and the gaps between them let the
        // pointer through to it.
        className="order-3 grid content-start gap-3 p-3 text-foreground md:pointer-events-none md:absolute md:top-0 md:left-0 md:z-10 md:max-h-[calc(100%-2.25rem)] md:w-[calc(var(--planner)+1.5rem)] md:overflow-y-auto md:*:pointer-events-auto"
      >
        {/* Not shown, but screen readers still need the page to have a name. */}
        <h1 className="sr-only">Weather-Aware Truck Routing</h1>
        {folded && <TripSummaryBar trip={trip} onEdit={() => setEditing(true)} />}
        {/* Kept on the page, only hidden, so what was typed is still there for Edit and Retry. */}
        <div
          hidden={folded}
          className={cn(
            'rounded-xl bg-card p-4 md:shadow-float',
            editing && 'motion-safe:animate-in motion-safe:fade-in-0',
          )}
        >
          {!trip && (
            <p className="mb-4 text-sm text-muted-foreground">
              Enter your trip to compare routes by the weather you will meet on the way.
            </p>
          )}
          <TripForm
            key={trip?.id ?? 'new'}
            initial={trip ? valuesFromTrip(trip) : undefined}
            onSubmit={plan.mutate}
            pending={plan.isPending}
            apiError={plan.error}
          />
        </div>

        {plan.error && !planErrorHasFields && <PlanError error={plan.error} onRetry={retryPlan} />}

        {tripQuery.isLoading && (
          <output className="grid gap-3 rounded-xl bg-card p-4 md:shadow-float">
            <span className="text-sm text-muted-foreground">Loading trip…</span>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </output>
        )}
        {loadError && (
          <div className="grid gap-2">
            <PlanError error={loadError} onRetry={() => void tripQuery.refetch()} />
            {loadError.code === 'not_found' && (
              <Button type="button" variant="outline" onClick={() => openTrip(null)}>
                Plan a new trip
              </Button>
            )}
          </div>
        )}

        {trip && selectedRouteId !== undefined && (
          <TripResults
            trip={trip}
            selectedRouteId={selectedRouteId}
            onSelectRoute={(routeId) => setPick({ tripId: trip.id, routeId })}
            onPreviewRoute={setPreviewRouteId}
            dimmed={plan.isPending}
          />
        )}
      </aside>
      <div className="sticky top-0 z-10 order-1 h-[40dvh] md:absolute md:inset-0 md:z-0 md:h-auto">
        <RouteMap
          trip={trip}
          selectedRouteId={selectedRouteId}
          onSelectRoute={(routeId) => trip && setPick({ tripId: trip.id, routeId })}
          heatmap={heatmap.data}
          heatmapMode={heatmapMode}
          heatmapTime={clock.time}
          previewRouteId={previewRouteId}
          panels={panels}
        />
      </div>
      {trip && (
        // The strip left below is for the map's credits.
        <div
          ref={barRef}
          className="order-2 md:absolute md:right-3 md:bottom-9 md:left-[calc(var(--planner)+1.5rem)] md:z-10 md:overflow-hidden md:rounded-xl md:shadow-float"
        >
          {/* A new bar for each trip, so playing stops when the trip changes. */}
          <HeatmapBar
            key={trip.id}
            heatmap={heatmap.data}
            error={heatmap.error}
            onRetry={() => void heatmap.refetch()}
            timeZone={trip.origin_time_zone}
            mode={heatmapMode}
            onModeChange={setHeatmapMode}
            time={clock.time}
          />
        </div>
      )}
    </main>
  )
}
