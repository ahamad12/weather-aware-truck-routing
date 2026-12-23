import { ChevronDown } from 'lucide-react'
import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { stretches } from '@/lib/checkpoint'
import { formatEta, riskName } from '@/lib/format'
import { RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Route } from '@/types/trips'

const ROW =
  'flex cursor-pointer list-none items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden'

/**
 * The checkpoints of a route as a list that opens with Enter or Space. This holds the same details
 * as the map popups, for anyone who cannot click the map.
 */
export function CheckpointList({ route }: { route: Route }) {
  return (
    <details className="group/list text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-3 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="grid">
          <span className="font-bold">
            Checkpoints on Route {route.rank} ({route.checkpoints.length})
          </span>
          <span className="text-xs text-muted-foreground">
            Where the risk changes along the way
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground group-open/list:rotate-180 motion-safe:transition-transform"
        />
      </summary>
      <ul className="grid gap-1 p-1">
        {stretches(route.checkpoints).map(({ level, checkpoints }) => {
          const first = checkpoints[0]
          const last = checkpoints.at(-1) ?? first
          return (
            <li key={first.mile}>
              <details className="group/stretch rounded-md">
                <summary className={ROW}>
                  <span className="grid">
                    <span className="flex items-center gap-1.5 font-bold">
                      <span
                        aria-hidden
                        className={cn('size-2.5 rounded-full', RISK_STYLE[level].bar)}
                      />
                      {riskName(level)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      From {formatEta(first.eta, first.time_zone)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {first === last
                      ? `Mile ${Math.round(first.mile)}`
                      : `Miles ${Math.round(first.mile)} to ${Math.round(last.mile)}`}
                    <ChevronDown
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground group-open/stretch:rotate-180 motion-safe:transition-transform"
                    />
                  </span>
                </summary>
                <ul className="grid gap-1 pl-3">
                  {checkpoints.map((checkpoint) => (
                    <li key={checkpoint.mile}>
                      <details>
                        <summary className={ROW}>
                          <span>Mile {Math.round(checkpoint.mile)}</span>
                          <span className="text-xs text-muted-foreground">
                            {formatEta(checkpoint.eta, checkpoint.time_zone)}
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
            </li>
          )
        })}
      </ul>
    </details>
  )
}
