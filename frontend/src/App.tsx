import { useState } from 'react'
import { RouteMap } from '@/components/map/RouteMap'
import { PlanError } from '@/components/trips/PlanError'
import { TripForm } from '@/components/trips/TripForm'
import { TripResults } from '@/components/trips/TripResults'
import { TripSummaryBar } from '@/components/trips/TripSummaryBar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { usePlanTrip } from '@/hooks/usePlanTrip'
import { useTrip } from '@/hooks/useTrip'
import { useTripId } from '@/hooks/useTripId'
import { errorsFromApi, valuesFromTrip } from '@/lib/tripForm'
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
    <main className="flex flex-col md:grid md:h-dvh md:grid-cols-[380px_1fr]">
      <aside
        aria-label="Trip planner"
        className="grid content-start gap-5 border-slate-200 bg-slate-50 p-5 text-slate-900 md:overflow-y-auto md:border-r"
      >
        <h1 className="text-lg font-bold">Weather-Aware Truck Routing</h1>

        {folded && <TripSummaryBar trip={trip} onEdit={() => setEditing(true)} />}
        {/* Kept on the page, only hidden, so what was typed is still there for Edit and Retry. */}
        <div hidden={folded}>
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
          <output className="grid gap-3">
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
            dimmed={plan.isPending}
          />
        )}
      </aside>
      {/* On phones the map sits above the form. */}
      <div className="order-first h-[50dvh] md:order-none md:h-full md:min-h-0">
        <RouteMap
          trip={trip}
          selectedRouteId={selectedRouteId}
          onSelectRoute={(routeId) => trip && setPick({ tripId: trip.id, routeId })}
        />
      </div>
    </main>
  )
}
