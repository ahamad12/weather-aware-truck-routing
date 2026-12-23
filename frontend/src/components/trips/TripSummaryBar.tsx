import { Endpoint } from '@/components/app/Endpoint'
import { Button } from '@/components/ui/button'
import { formatEta } from '@/lib/format'
import type { Trip } from '@/types/trips'

/** The form folded up once a trip is planned, with Edit to open it again. */
export function TripSummaryBar({ trip, onEdit }: { trip: Trip; onEdit: () => void }) {
  return (
    <section
      aria-label="Planned trip"
      className="grid gap-3 rounded-xl bg-card p-4 text-sm md:shadow-float"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-2">
          <p className="flex items-center gap-2 font-bold">
            <Endpoint letter="A" />
            {trip.origin.name}
          </p>
          <span className="sr-only">to</span>
          <p className="flex items-center gap-2 font-bold">
            <Endpoint letter="B" />
            {trip.destination.name}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onEdit}>
          Edit
        </Button>
      </div>
      <dl className="grid gap-1 text-muted-foreground">
        <div className="flex gap-1.5">
          <dt>Leaves</dt>
          <dd className="text-foreground">{formatEta(trip.departure_at, trip.origin_time_zone)}</dd>
        </div>
        <div>
          <dt className="sr-only">Load and checkpoints</dt>
          <dd>
            {trip.load_lb.toLocaleString('en-US')} lb load, checkpoints every {trip.interval_miles}{' '}
            mi
          </dd>
        </div>
      </dl>
    </section>
  )
}
