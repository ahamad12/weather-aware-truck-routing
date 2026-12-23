import { describe, expect, it } from 'vitest'
import { haversineMiles } from '@/lib/geo'
import { splitRouteByRisk, type RouteSegment } from '@/lib/routeSegments'
import type { Position } from '@/types/geo'
import type { RiskLevelName } from '@/types/trips'

/** A straight line due east at 40 N with `points` evenly spaced points. */
function eastLine(points = 21, degrees = 2): Position[] {
  return Array.from({ length: points }, (_, i): Position => [
    -100 + (degrees * i) / (points - 1),
    40,
  ])
}

const stop = (mile: number, level: RiskLevelName) => ({ mile, level })

const lengthOf = (segment: RouteSegment) =>
  segment.coordinates
    .slice(1)
    .reduce((sum, p, i) => sum + haversineMiles(segment.coordinates[i]!, p), 0)

// The length of the drawn line itself: its many small hops add up to a hair more than one jump.
const TOTAL = eastLine()
  .slice(1)
  .reduce((sum, point, i) => sum + haversineMiles(eastLine()[i]!, point), 0)

describe('splitRouteByRisk', () => {
  it('gives each checkpoint the road halfway to its neighbours (R20)', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [
      stop(0, 'low'),
      stop(TOTAL / 2, 'severe'),
      stop(TOTAL, 'moderate'),
    ])

    expect(segments.map((s) => s.level)).toEqual(['low', 'severe', 'moderate'])
    const [first, middle, last] = segments.map(lengthOf)
    expect(first).toBeCloseTo(TOTAL / 4, 3)
    expect(middle).toBeCloseTo(TOTAL / 2, 3)
    expect(last).toBeCloseTo(TOTAL / 4, 3)
  })

  it('covers the whole line with no gaps', () => {
    const line = eastLine()
    const segments = splitRouteByRisk(line, TOTAL, [
      stop(0, 'low'),
      stop(TOTAL * 0.3, 'high'),
      stop(TOTAL * 0.7, 'low'),
      stop(TOTAL, 'severe'),
    ])

    expect(segments[0]!.coordinates[0]).toEqual(line[0])
    expect(segments.at(-1)!.coordinates.at(-1)).toEqual(line.at(-1))
    segments.slice(1).forEach((segment, i) => {
      expect(segment.coordinates[0]).toEqual(segments[i]!.coordinates.at(-1))
    })
    const sum = segments.map(lengthOf).reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(TOTAL, 3)
  })

  it('joins neighbouring pieces of the same level into one', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [
      stop(0, 'low'),
      stop(TOTAL * 0.25, 'low'),
      stop(TOTAL * 0.5, 'high'),
      stop(TOTAL * 0.75, 'high'),
      stop(TOTAL, 'low'),
    ])

    expect(segments.map((s) => s.level)).toEqual(['low', 'high', 'low'])
    expect(lengthOf(segments[1]!)).toBeCloseTo(TOTAL * 0.5, 3)
  })

  it('splits between unevenly spaced checkpoints at their midpoint', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [
      stop(0, 'low'),
      stop(TOTAL * 0.2, 'severe'),
      stop(TOTAL, 'low'),
    ])

    // low: 0 to 0.1, severe: 0.1 to 0.6, low: 0.6 to 1
    expect(segments.map((s) => s.level)).toEqual(['low', 'severe', 'low'])
    expect(lengthOf(segments[0]!)).toBeCloseTo(TOTAL * 0.1, 3)
    expect(lengthOf(segments[1]!)).toBeCloseTo(TOTAL * 0.5, 3)
  })

  it('works with just two checkpoints', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [stop(0, 'low'), stop(TOTAL, 'high')])

    expect(segments.map((s) => s.level)).toEqual(['low', 'high'])
    expect(lengthOf(segments[0]!)).toBeCloseTo(TOTAL / 2, 3)
  })

  it('draws one piece for one checkpoint', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [stop(0, 'moderate')])

    expect(segments).toHaveLength(1)
    expect(segments[0]!.level).toBe('moderate')
    expect(lengthOf(segments[0]!)).toBeCloseTo(TOTAL, 3)
  })

  it('keeps the bends of the line inside a piece', () => {
    const bent: Position[] = [
      [-100, 40],
      [-99, 41],
      [-98, 40],
    ]
    const total = haversineMiles(bent[0]!, bent[1]!) + haversineMiles(bent[1]!, bent[2]!)

    const segments = splitRouteByRisk(bent, total, [stop(0, 'low'), stop(total, 'severe')])

    expect(segments[0]!.coordinates).toContainEqual([-99, 41])
    expect(segments[0]!.coordinates.at(-1)![0]).toBeCloseTo(-99, 5)
    expect(segments[1]!.coordinates.at(-1)).toEqual([-98, 40])
  })

  it('scales to the stated distance when the drawn line is a little shorter or longer', () => {
    const stated = TOTAL * 1.02 // the router's total, 2% more than the simplified line
    const segments = splitRouteByRisk(eastLine(), stated, [
      stop(0, 'low'),
      stop(stated / 2, 'severe'),
      stop(stated, 'low'),
    ])

    expect(lengthOf(segments[1]!)).toBeCloseTo(TOTAL / 2, 3)
    expect(segments.at(-1)!.coordinates.at(-1)).toEqual(eastLine().at(-1))
  })

  it('copes with repeated points, as where two legs of a route meet', () => {
    const line = eastLine(11)
    line.splice(5, 0, line[5]!)

    const segments = splitRouteByRisk(line, TOTAL, [
      stop(0, 'low'),
      stop(TOTAL / 2, 'high'),
      stop(TOTAL, 'low'),
    ])

    expect(segments.map((s) => s.level)).toEqual(['low', 'high', 'low'])
    for (const segment of segments) {
      segment.coordinates.slice(1).forEach((p, i) => {
        expect(p).not.toEqual(segment.coordinates[i])
      })
    }
  })

  it('gives nothing for no checkpoints, or a line with no length', () => {
    expect(splitRouteByRisk(eastLine(), TOTAL, [])).toEqual([])
    expect(splitRouteByRisk([[-100, 40]], 10, [stop(0, 'low')])).toEqual([])
    expect(
      splitRouteByRisk(
        [
          [-100, 40],
          [-100, 40],
        ],
        10,
        [stop(0, 'low'), stop(10, 'low')],
      ),
    ).toEqual([])
  })

  it('does not draw a piece twice as long as it should be when a checkpoint sits past the end', () => {
    const segments = splitRouteByRisk(eastLine(), TOTAL, [
      stop(0, 'low'),
      stop(TOTAL / 2, 'high'),
      stop(TOTAL * 1.5, 'severe'),
    ])

    const sum = segments.map(lengthOf).reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(TOTAL, 3)
  })
})
