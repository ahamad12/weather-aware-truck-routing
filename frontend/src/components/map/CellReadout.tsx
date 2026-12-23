import { useSyncExternalStore } from 'react'
import { formatEta, formatRain, formatSnow, formatWind, riskName } from '@/lib/format'
import { hourAt } from '@/lib/heatmap'
import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import type { TimeStore } from '@/lib/timeStore'
import { cn } from '@/lib/utils'
import type { Heatmap } from '@/types/heatmap'

type Props = {
  heatmap: Heatmap
  /** Which cell is pointed at */
  cell: number
  time: TimeStore
  timeZone?: string
}

/** The forecast in the square under the pointer, at the slider's hour. */
export function CellReadout({ heatmap, cell, time, timeZone }: Props) {
  const hour = Math.round(useSyncExternalStore(time.subscribe, time.get))
  const level = RISK_LEVELS[(heatmap.risk[hour]?.[cell] ?? 0) - 1]
  const wind = heatmap.wind_mph[hour]?.[cell]
  const rain = heatmap.rain_in_per_hr[hour]?.[cell]
  const snow = heatmap.snow_in_per_hr[hour]?.[cell]

  return (
    <div className="pointer-events-none absolute top-3 right-14 grid w-52 gap-2 rounded-xl bg-card p-3 text-sm shadow-float motion-safe:animate-in motion-safe:fade-in-0">
      <p className="text-xs text-muted-foreground">
        Forecast here, {formatEta(hourAt(heatmap.start_at, hour), timeZone ?? 'UTC')}
      </p>
      {level ? (
        <>
          <p className="flex items-center gap-2 text-base font-bold">
            <span aria-hidden className={cn('size-3 rounded-full', RISK_STYLE[level].bar)} />
            {riskName(level)} risk
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
            <dt className="text-muted-foreground">Wind</dt>
            <dd>{wind == null ? '–' : formatWind(wind)}</dd>
            <dt className="text-muted-foreground">Rain</dt>
            <dd>{rain == null ? '–' : formatRain(rain)}</dd>
            <dt className="text-muted-foreground">Snow</dt>
            <dd>{snow == null ? '–' : formatSnow(snow)}</dd>
          </dl>
        </>
      ) : (
        <p className="font-bold">No forecast for this square</p>
      )}
    </div>
  )
}
