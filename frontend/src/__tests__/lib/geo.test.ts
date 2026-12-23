import { describe, expect, it } from 'vitest'
import { cumulativeMiles, haversineMiles, pointAtMile } from '@/lib/geo'
import type { Position } from '@/types/geo'

describe('haversineMiles', () => {
  it('is 0 for the same point', () => {
    expect(haversineMiles([-100, 40], [-100, 40])).toBe(0)
  })

  it('is about 69 miles for a degree of latitude', () => {
    expect(haversineMiles([-100, 40], [-100, 41])).toBeCloseTo(69.09, 1)
  })

  it('is about 598 miles from Denver to Kansas City by air', () => {
    expect(haversineMiles([-104.98, 39.74], [-94.58, 39.1])).toBeGreaterThan(555)
    expect(haversineMiles([-104.98, 39.74], [-94.58, 39.1])).toBeLessThan(565)
  })

  it('is the same in either direction', () => {
    const a: Position = [-104.98, 39.74]
    const b: Position = [-87.63, 41.88]
    expect(haversineMiles(a, b)).toBeCloseTo(haversineMiles(b, a), 9)
  })
})

describe('cumulativeMiles', () => {
  it('starts at 0 and grows with each point, scaled to the stated length', () => {
    const line: Position[] = [
      [-100, 40],
      [-99, 40],
      [-98, 40],
    ]

    const cumulative = cumulativeMiles(line, 100)

    expect(cumulative[0]).toBe(0)
    expect(cumulative[1]).toBeCloseTo(50, 6)
    expect(cumulative[2]).toBeCloseTo(100, 6)
  })

  it('stays flat across repeated points', () => {
    const line: Position[] = [
      [-100, 40],
      [-99, 40],
      [-99, 40],
      [-98, 40],
    ]

    const cumulative = cumulativeMiles(line, 100)

    expect(cumulative[1]).toBe(cumulative[2])
    expect(cumulative[3]).toBeCloseTo(100, 6)
  })

  it('is just zeros for a line with no length', () => {
    expect(
      cumulativeMiles(
        [
          [-100, 40],
          [-100, 40],
        ],
        50,
      ),
    ).toEqual([0, 0])
  })
})

describe('pointAtMile', () => {
  const line: Position[] = [
    [0, 0],
    [1, 0],
    [2, 0],
  ]
  const cumulative = [0, 50, 100]

  it('finds the start, middle, a quarter along and the end', () => {
    expect(pointAtMile(line, cumulative, 0)).toEqual([0, 0])
    expect(pointAtMile(line, cumulative, 50)).toEqual([1, 0])
    expect(pointAtMile(line, cumulative, 25)).toEqual([0.5, 0])
    expect(pointAtMile(line, cumulative, 100)).toEqual([2, 0])
  })

  it('stays on the line when asked for a mile outside it', () => {
    expect(pointAtMile(line, cumulative, -5)).toEqual([0, 0])
    expect(pointAtMile(line, cumulative, 120)).toEqual([2, 0])
  })
})
