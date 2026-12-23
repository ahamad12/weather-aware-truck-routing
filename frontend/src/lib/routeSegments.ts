import { cumulativeMiles, pointAtMile } from '@/lib/geo'
import type { Position } from '@/types/geo'
import type { RiskLevelName } from '@/types/trips'

export type RouteSegment = { level: RiskLevelName; coordinates: Position[] }

type Stop = { mile: number; level: RiskLevelName }

const samePoint = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1]

/** The part of the line from `from` to `to` miles, with the bends that lie between. */
function subLine(
  line: readonly Position[],
  cumulative: readonly number[],
  from: number,
  to: number,
): Position[] {
  const points: Position[] = [pointAtMile(line, cumulative, from)]
  line.forEach((point, i) => {
    const at = cumulative[i] ?? 0
    if (at > from && at < to) points.push(point)
  })
  points.push(pointAtMile(line, cumulative, to))
  // Repeated points, such as where two legs of a route meet, make no line.
  return points.filter((point, i) => i === 0 || !samePoint(point, points[i - 1]!))
}

/**
 * Cuts a route into pieces by risk level, for drawing. Each checkpoint owns the road halfway to
 * the checkpoints either side of it (R20), so the drawn miles match the miles by level in the
 * summary. Neighbouring pieces of the same level are joined.
 */
export function splitRouteByRisk(
  line: readonly Position[],
  distanceMiles: number,
  checkpoints: readonly Stop[],
): RouteSegment[] {
  if (line.length < 2 || checkpoints.length === 0) return []
  const cumulative = cumulativeMiles(line, distanceMiles)
  const length = cumulative[cumulative.length - 1] ?? 0
  if (length === 0) return []

  // Where each checkpoint's stretch ends, held inside the route.
  const ends = checkpoints.map((stop, i) => {
    const next = checkpoints[i + 1]
    return next ? Math.min((stop.mile + next.mile) / 2, length) : length
  })

  const segments: RouteSegment[] = []
  let start = 0
  checkpoints.forEach((stop, i) => {
    const end = ends[i] ?? length
    const coordinates = subLine(line, cumulative, start, end)
    start = Math.max(start, end)
    if (coordinates.length < 2) return

    const previous = segments[segments.length - 1]
    if (previous?.level === stop.level) previous.coordinates.push(...coordinates.slice(1))
    else segments.push({ level: stop.level, coordinates })
  })
  return segments
}
