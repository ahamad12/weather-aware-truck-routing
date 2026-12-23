import { Pause, Play } from 'lucide-react'
import { useMemo, useSyncExternalStore, type CSSProperties } from 'react'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { usePlayback } from '@/hooks/usePlayback'
import { describeError } from '@/lib/errors'
import { formatEta, riskName } from '@/lib/format'
import { hourAt, rampSteps, SCALES, worstLevelAt } from '@/lib/heatmap'
import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import { LAST_HOUR, type TimeStore } from '@/lib/timeStore'
import { cn } from '@/lib/utils'
import type { ApiRequestError } from '@/services/api/apiClient'
import type { Heatmap, HeatmapMode } from '@/types/heatmap'

const MODES: { value: HeatmapMode; label: string }[] = [
  { value: 'risk', label: 'Risk' },
  { value: 'wind', label: 'Wind' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow' },
]

const LEGEND_TITLES: Record<HeatmapMode, string> = {
  risk: 'Risk level',
  wind: 'Wind speed',
  rain: 'Rainfall',
  snow: 'Snowfall',
}

type Props = {
  heatmap?: Heatmap
  error: ApiRequestError | null
  onRetry: () => void
  /** The origin's time zone, for the time the slider stands for */
  timeZone: string
  mode: HeatmapMode
  onModeChange: (mode: HeatmapMode) => void
  time: TimeStore
}

function Legend({ mode }: { mode: HeatmapMode }) {
  if (mode === 'risk') {
    return (
      <ul aria-label="Map colours" className="flex flex-wrap gap-x-3 gap-y-1">
        {RISK_LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2.5 rounded-full', RISK_STYLE[level].bar)} />
            {riskName(level)}
          </li>
        ))}
      </ul>
    )
  }
  const { top, unit } = SCALES[mode]
  return (
    <div className="flex items-center gap-2">
      <span>0</span>
      <span aria-hidden data-testid="ramp" className="flex h-2.5 w-28 overflow-hidden rounded-full">
        {rampSteps(5).map((color) => (
          <span key={color} className="flex-1" style={{ background: color }} />
        ))}
      </span>
      <span>
        {top}+ {unit}
      </span>
    </div>
  )
}

/** The slider for hours 0 to 48, play, and which weather the map shows. */
export function HeatmapBar({ heatmap, error, onRetry, timeZone, mode, onModeChange, time }: Props) {
  // Only this bar renders again as the time moves. The map repaints by itself.
  // And only when the hour changes, not on every frame of playback.
  const hour = useSyncExternalStore(time.subscribe, () => Math.round(time.get()))
  const { playing, play, pause } = usePlayback(time)
  const strip = useMemo(() => heatmap?.risk.map((_, at) => worstLevelAt(heatmap, at)), [heatmap])

  if (!heatmap && error) {
    // Routes and the recommendation do not depend on this, so they stay (R34).
    return (
      <div role="alert" className="flex items-center justify-between gap-3 bg-card p-3 text-sm">
        <p>The weather map is unavailable. {describeError(error).title}.</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }

  const when = heatmap ? formatEta(hourAt(heatmap.start_at, hour), timeZone) : ''
  const worst = heatmap && mode === 'risk' ? worstLevelAt(heatmap, hour) : null
  const values = heatmap?.risk[hour] ?? []
  const nothing = heatmap !== undefined && values.every((value) => value === null)
  const gaps = !nothing && values.includes(null)

  const fill: CSSProperties & Record<'--fill', string> = {
    '--fill': `${(hour / LAST_HOUR) * 100}%`,
  }

  return (
    <section aria-label="Weather map" className="@container grid gap-2 bg-card p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-bold">Weather after departure</h2>
        <p className="tabular-nums">
          {heatmap ? `${when} · +${hour} h` : 'Loading the weather map…'}
        </p>
      </div>
      <div className="flex items-start gap-3">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={playing ? 'Pause' : 'Play'}
          disabled={!heatmap}
          onClick={playing ? pause : play}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </Button>
        <div className="grid min-w-0 flex-1">
          <input
            type="range"
            min={0}
            max={LAST_HOUR}
            step={1}
            value={hour}
            disabled={!heatmap}
            aria-label="Hours after departure"
            aria-valuetext={`${when}, ${hour} hours after departure`}
            onChange={(event) => {
              pause()
              time.set(Number(event.target.value))
            }}
            className="time-slider min-w-0 flex-1"
            style={fill}
          />
          {/* The worst risk anywhere on the map at every hour, to see when to look. */}
          {strip && (
            <div
              aria-hidden
              title="Worst risk on the map, hour by hour"
              className="mx-2 mb-1 flex h-1.5 gap-px overflow-hidden rounded-full"
            >
              {strip.map((level, at) => (
                <span
                  // The hour is what tells one slice from another.
                  // oxlint-disable-next-line react/no-array-index-key
                  key={at}
                  className={cn('flex-1', level ? RISK_STYLE[level].bar : 'bg-secondary')}
                />
              ))}
            </div>
          )}
          <div aria-hidden className="flex justify-between text-xs text-muted-foreground">
            <span>Departure</span>
            <span>+24 h</span>
            <span>+48 h</span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label="Heatmap shows"
          size="sm"
          options={MODES}
          value={mode}
          onChange={onModeChange}
          className="w-64"
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-muted-foreground">{LEGEND_TITLES[mode]}</span>
          <Legend mode={mode} />
        </div>
      </div>
      {/* Its line is kept when empty, so the bar does not change height over the map. */}
      <p className="flex min-h-5 flex-wrap gap-x-3 text-muted-foreground">
        {worst !== null && <span>Worst on the map: {riskName(worst)}</span>}
        {gaps && <span>Clear cells have no forecast.</span>}
        {nothing && <span>There is no forecast for this hour.</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        Thick line: the selected route. Thin lines: other routes, click to select. Dots:
        checkpoints, click for the forecast. Point at a square for its weather.
      </p>
    </section>
  )
}
