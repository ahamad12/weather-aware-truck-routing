import { Button } from '@/components/ui/button'
import { formatEta } from '@/lib/format'
import type { Trip } from '@/types/trips'

/** The form folded to one line once a trip is planned, with Edit to open it again. */
export function TripSummaryBar({ trip, onEdit }: { trip: Trip; onEdit: () => void }) {
  return (
    <section
      aria-label="Planned trip"
      className="flex items-start justify-between gap-3 rounded-xl border bg-card p-3 text-sm"
    >
      <div className="grid gap-0.5">
        <p className="font-semibold">
          {trip.origin.name} <span aria-label="to">→</span> {trip.destination.name}
        </p>
        <p className="text-muted-foreground">
          {formatEta(trip.departure_at, trip.origin_time_zone)} ·{' '}
          {trip.load_lb.toLocaleString('en-US')} lb · checkpoints every {trip.interval_miles} mi
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onEdit}>
        Edit
      </Button>
    </section>
  )
}
