import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** A message laid over the top of the map. */
export function MapNotice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="absolute top-3 right-14 left-3 md:left-[calc(var(--planner)+1.5rem)] flex items-center justify-between gap-3 rounded-xl bg-card p-3 text-sm shadow-float"
    >
      <p>{children}</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}
