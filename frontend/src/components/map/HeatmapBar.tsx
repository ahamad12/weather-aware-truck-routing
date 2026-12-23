import { Pause, Play } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { usePlayback } from '@/hooks/usePlayback'
import { describeError } from '@/lib/errors'
import { formatEta, riskName } from '@/lib/format'
import { hourAt, SCALES, SHADE_DARK, SHADE_LIGHT, worstLevelAt } from '@/lib/heatmap'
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
  const ramp = `linear-gradient(to right, rgb(${SHADE_LIGHT.join(' ')}), rgb(${SHADE_DARK.join(' ')}))`
  return (
    <div className="flex items-center gap-2">
      <span>0</span>
      <span aria-hidden className="h-2.5 w-28 rounded-full" style={{ background: ramp }} />
      <span>
        {top}+ {unit}
      </span>
    </div>
  )
}

/** The slider for hours 0 to 48, play, and which weather the map shows. */
export function HeatmapBar({ heatmap, error, onRetry, timeZone, mode, onModeChange, time }: Props) {
  // Only this bar renders again as the time moves. The map repaints by itself.
  const current = useSyncExternalStore(time.subscribe, time.get)
  const { playing, play, pause } = usePlayback(time)
  const hour = Math.round(current)

  if (!heatmap && error) {
    // Routes and the recommendation do not depend on this, so they stay (R34).
    return (
      <div role="alert" className="flex items-center justify-between gap-3 border-t p-3 text-sm">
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

  return (
    <section
      aria-label="Weather map"
      className="@container grid gap-2 border-t bg-white p-3 text-sm"
    >
      {/* In a narrow bar the time goes on its own line, so the slider stays long enough to use. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
          className="h-6 min-w-0 flex-1 accent-primary"
        />
        <p className="basis-full text-right tabular-nums @lg:basis-56">
          {heatmap ? `${when} · +${hour} h` : 'Loading the weather map…'}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label="Heatmap shows"
          variant="outline"
          size="sm"
          value={[mode]}
          onValueChange={(next) => {
            const chosen = MODES.find((option) => option.value === next[0])
            if (chosen) onModeChange(chosen.value)
          }}
        >
          {MODES.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Legend mode={mode} />
      </div>
      {(worst !== null || gaps || nothing) && (
        <p className="flex flex-wrap gap-x-3 text-muted-foreground">
          {worst !== null && <span>Worst on the map: {riskName(worst)}</span>}
          {gaps && <span>Clear cells have no forecast.</span>}
          {nothing && <span>There is no forecast for this hour.</span>}
        </p>
      )}
    </section>
  )
}
