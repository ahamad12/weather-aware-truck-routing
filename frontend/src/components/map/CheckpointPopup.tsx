import { levelSetBy, warningsFor } from '@/lib/checkpoint'
import { formatEta, formatRain, formatSnow, formatWind, riskName } from '@/lib/format'
import { RISK_STYLE } from '@/lib/risk'
import { cn } from '@/lib/utils'
import type { Checkpoint, RiskLevelName } from '@/types/trips'

function LevelTag({ level }: { level: RiskLevelName }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <span aria-hidden className={cn('size-2.5 rounded-full', RISK_STYLE[level].bar)} />
      {riskName(level)}
    </span>
  )
}

/** What the forecast says at one checkpoint, and what it does to the risk level. */
export function CheckpointPopup({
  checkpoint,
  showHeading = true,
  route,
}: {
  checkpoint: Checkpoint
  /** The route's number, for a popup on the map where several routes have checkpoints */
  route?: number
  /** Left out where the mile is already shown just above, as in the checkpoint list */
  showHeading?: boolean
}) {
  const setBy = levelSetBy(checkpoint)
  const warnings = warningsFor(checkpoint)

  return (
    <div className="grid min-w-52 gap-2 text-sm text-foreground motion-safe:animate-in motion-safe:fade-in-0">
      {showHeading && (
        <h3 className="text-lg leading-none font-bold">
          {route === undefined ? 'Mile' : `Route ${route}, mile`} {Math.round(checkpoint.mile)}
        </h3>
      )}
      <p>{formatEta(checkpoint.eta, checkpoint.time_zone)}</p>
      <p className="flex flex-wrap items-center gap-x-2 rounded-md bg-well p-2">
        <LevelTag level={checkpoint.level} />
        <span className="text-muted-foreground">
          {setBy.length === 0 ? 'All weather is Low' : `Set by ${setBy.join(' and ')}`}
        </span>
      </p>
      <ul aria-label="Weather" className="grid gap-1">
        <li className="flex justify-between gap-3">
          <span>Wind {formatWind(checkpoint.wind_mph)}</span>
          <LevelTag level={checkpoint.wind_level} />
        </li>
        <li>Gusts {formatWind(checkpoint.gust_mph)}</li>
        <li className="flex justify-between gap-3">
          <span>Rain {formatRain(checkpoint.rain_in_per_hr)}</span>
          <LevelTag level={checkpoint.rain_level} />
        </li>
        <li className="flex justify-between gap-3">
          <span>Snow {formatSnow(checkpoint.snow_in_per_hr)}</span>
          <LevelTag level={checkpoint.snow_level} />
        </li>
      </ul>
      {warnings.length > 0 && (
        <ul
          aria-label="Warnings"
          className="grid gap-1 rounded-md bg-warning-surface p-2 text-warning-foreground"
        >
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
