import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { riskName } from '@/lib/format'
import { RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Route } from '@/types/trips'

/**
 * The checkpoints of a route as a list that opens with Enter or Space. This holds the same details
 * as the map popups, for anyone who cannot click the map.
 */
export function CheckpointList({ route }: { route: Route }) {
  return (
    <details className="rounded-xl border bg-card text-sm">
      <summary className="cursor-pointer rounded-xl p-3 font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        Checkpoints on Route {route.rank} ({route.checkpoints.length})
      </summary>
      <ul className="grid divide-y border-t">
        {route.checkpoints.map((checkpoint) => (
          <li key={checkpoint.mile}>
            <details className="group">
              <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                <span>Mile {Math.round(checkpoint.mile)}</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn('size-2.5 rounded-full', RISK_STYLE[checkpoint.level].bar)}
                  />
                  {riskName(checkpoint.level)}
                </span>
              </summary>
              <div className="px-3 pb-3">
                <CheckpointPopup checkpoint={checkpoint} showHeading={false} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  )
}
