import type { Position } from '@/types/geo'

const EARTH_RADIUS_MILES = 3958.8
const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** Straight-line distance between two points on the earth, in miles. */
export function haversineMiles([lon1, lat1]: Position, [lon2, lat2]: Position): number {
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Miles along the line at each point, scaled so the last one equals `totalMiles`. The drawn line
 * is simplified, so its own length is slightly off the route's stated length; the stated length
 * is the one the checkpoint miles use.
 */
export function cumulativeMiles(line: readonly Position[], totalMiles: number): number[] {
  const raw = [0]
  for (let i = 1; i < line.length; i++) {
    raw.push((raw[i - 1] ?? 0) + haversineMiles(line[i - 1]!, line[i]!))
  }
  const length = raw[raw.length - 1] ?? 0
  if (length === 0) return raw
  return raw.map((miles) => (miles / length) * totalMiles)
}

/** The point `mile` miles along the line, held to the ends of the line. */
export function pointAtMile(
  line: readonly Position[],
  cumulative: readonly number[],
  mile: number,
): Position {
  const last = line.length - 1
  if (mile <= 0) return line[0]!
  if (mile >= (cumulative[last] ?? 0)) return line[last]!

  // The first point at or past `mile`: binary search.
  let low = 1
  let high = last
  while (low < high) {
    const middle = (low + high) >> 1
    if ((cumulative[middle] ?? 0) < mile) low = middle + 1
    else high = middle
  }
  const before = cumulative[low - 1] ?? 0
  const span = (cumulative[low] ?? 0) - before
  const t = span === 0 ? 0 : (mile - before) / span
  const [lon1, lat1] = line[low - 1]!
  const [lon2, lat2] = line[low]!
  return [lon1 + (lon2 - lon1) * t, lat1 + (lat2 - lat1) * t]
}
