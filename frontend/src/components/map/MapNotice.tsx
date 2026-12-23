import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** A message laid over the top of the map. */
export function MapNotice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="absolute top-3 right-14 left-3 flex items-center justify-between gap-3 rounded-lg border bg-white p-3 text-sm shadow-md"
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
