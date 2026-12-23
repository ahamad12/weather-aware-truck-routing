import { describe, expect, it } from 'vitest'
import {
  buildRaster,
  cellColors,
  hourAt,
  paintRaster,
  rampSteps,
  worstLevelAt,
} from '@/lib/heatmap'
import { RISK_STYLE } from '@/lib/risk'
import { hourly, makeHeatmap } from '@/__tests__/fixtures/heatmap'

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const cell = (colors: Uint8ClampedArray, i: number) => [...colors.slice(i * 4, i * 4 + 4)]

/** The cell drawn at a longitude and latitude, or -1 for none. */
function cellAtPlace(heatmap = makeHeatmap(), lon: number, lat: number): number {
  const raster = buildRaster(heatmap)
  const [[west, north], [east], [, south]] = raster.coordinates
  const merc = (d: number) => Math.log(Math.tan(Math.PI / 4 + (d * Math.PI) / 360))
  const x = Math.floor(((lon - west) / (east - west)) * raster.width)
  const y = Math.floor(((merc(north) - merc(lat)) / (merc(north) - merc(south))) * raster.height)
  return raster.cellAt[y * raster.width + x] ?? -1
}

describe('buildRaster', () => {
  it('covers the outer edges of the cells, clockwise from the top left', () => {
    expect(buildRaster(makeHeatmap()).coordinates).toEqual([
      [-100.5, 41.5],
      [-98.5, 41.5],
      [-98.5, 39.5],
      [-100.5, 39.5],
    ])
  })

  it('draws each cell where it is on the map', () => {
    expect(cellAtPlace(makeHeatmap(), -100, 40)).toBe(0)
    expect(cellAtPlace(makeHeatmap(), -99, 40)).toBe(1)
    expect(cellAtPlace(makeHeatmap(), -100, 41)).toBe(2)
  })

  it('leaves the places between cells empty', () => {
    expect(cellAtPlace(makeHeatmap(), -99, 41)).toBe(-1)
  })

  it('places cell edges by the map projection, not evenly by latitude', () => {
    // A tall column of cells: in Web Mercator the northern ones are drawn taller.
    const tall = makeHeatmap({
      cell_size_degrees: 5,
      cells: [25, 30, 35, 40, 45, 50].map((lat): [number, number] => [-100, lat]),
    })

    for (const [i, lat] of [25, 30, 35, 40, 45, 50].entries()) {
      expect(cellAtPlace(tall, -100, lat - 1.8)).toBe(i)
      expect(cellAtPlace(tall, -100, lat + 1.8)).toBe(i)
    }
  })

  it('stays small for the largest heatmap', () => {
    const cells = Array.from({ length: 300 }, (_, i): [number, number] => [
      -120 + (i % 60) * 1.1,
      30 + Math.floor(i / 60) * 1.1,
    ])

    const raster = buildRaster(makeHeatmap({ cell_size_degrees: 1.1, cells }))

    expect(raster.width * raster.height).toBeLessThan(300_000)
    expect(raster.width).toBeGreaterThan(0)
  })
})

describe('cellColors', () => {
  it('uses the risk colours of the checkpoints', () => {
    const colors = cellColors(makeHeatmap(), 'risk', 0)

    expect(cell(colors, 0).slice(0, 3)).toEqual(rgb(RISK_STYLE.low.hex))
    expect(cell(colors, 1).slice(0, 3)).toEqual(rgb(RISK_STYLE.high.hex))
    expect(cell(colors, 2).slice(0, 3)).toEqual(rgb(RISK_STYLE.no_travel.hex))
  })

  it('lets the map show through', () => {
    const alpha = cell(cellColors(makeHeatmap(), 'risk', 0), 0)[3] ?? 0

    expect(alpha).toBeGreaterThan(0)
    expect(alpha).toBeLessThan(200)
  })

  it.each(['risk', 'wind', 'rain', 'snow'] as const)(
    'leaves a cell with no forecast clear in %s mode',
    (mode) => {
      const none = hourly([null, null, null])
      const heatmap = makeHeatmap({
        risk: none,
        wind_mph: none,
        rain_in_per_hr: none,
        snow_in_per_hr: none,
      })

      expect([...cellColors(heatmap, mode, 0)].every((v) => v === 0)).toBe(true)
    },
  )

  it.each(['wind', 'rain', 'snow'] as const)(
    'shades more strongly for more %s, and still shows a calm cell',
    (mode) => {
      const colors = cellColors(makeHeatmap(), mode, 0)
      const [calm, middle, most] = [0, 1, 2].map((i) => cell(colors, i)[3] ?? 0)

      expect(calm).toBeGreaterThan(0)
      expect(middle).toBeGreaterThan(calm ?? 0)
      expect(most).toBeGreaterThan(middle ?? 0)
    },
  )

  it('does not go past the darkest shade above the top of the scale', () => {
    const top = makeHeatmap({ wind_mph: hourly([60, 90, 200]) })
    const colors = cellColors(top, 'wind', 0)

    expect(cell(colors, 1)).toEqual(cell(colors, 0))
    expect(cell(colors, 2)).toEqual(cell(colors, 0))
  })

  it('blends between the hours either side', () => {
    const heatmap = makeHeatmap({ risk: hourly([1, 1, 1], { 1: [5, 1, 1] }) })

    const before = cell(cellColors(heatmap, 'risk', 0), 0)
    const after = cell(cellColors(heatmap, 'risk', 1), 0)
    const halfway = cell(cellColors(heatmap, 'risk', 0.5), 0)

    for (const k of [0, 1, 2]) {
      expect(halfway[k]).toBeCloseTo(((before[k] ?? 0) + (after[k] ?? 0)) / 2, -0.5)
    }
  })

  it('leaves a cell clear while blending towards an hour with no forecast', () => {
    const heatmap = makeHeatmap({ risk: hourly([1, 1, 1], { 1: [null, 1, 1] }) })

    expect(cell(cellColors(heatmap, 'risk', 0.5), 0)[3]).toBe(0)
    expect(cell(cellColors(heatmap, 'risk', 0), 0)[3]).toBeGreaterThan(0)
  })
})

describe('paintRaster', () => {
  it('gives every pixel the colour of its cell, and nothing where there is no cell', () => {
    const raster = buildRaster(makeHeatmap())
    const colors = cellColors(makeHeatmap(), 'risk', 0)
    const pixels = new Uint8ClampedArray(raster.width * raster.height * 4).fill(9)

    paintRaster(raster, colors, pixels)

    for (const [i, index] of raster.cellAt.entries()) {
      expect([...pixels.slice(i * 4, i * 4 + 4)]).toEqual(
        index < 0 ? [0, 0, 0, 0] : cell(colors, index),
      )
    }
  })
})

describe('worstLevelAt', () => {
  it('is the worst level on the map at that hour', () => {
    const heatmap = makeHeatmap({ risk: hourly([1, 3, 2], { 5: [1, 1, null] }) })

    expect(worstLevelAt(heatmap, 0)).toBe('high')
    expect(worstLevelAt(heatmap, 5)).toBe('low')
  })

  it('is null when there is no forecast at all, never Low', () => {
    expect(worstLevelAt(makeHeatmap({ risk: hourly([null, null, null]) }), 0)).toBeNull()
  })
})

describe('hourAt', () => {
  it('is that many hours after departure', () => {
    expect(hourAt('2026-12-24T13:00:00Z', 0)).toBe('2026-12-24T13:00:00.000Z')
    expect(hourAt('2026-12-24T13:00:00Z', 48)).toBe('2026-12-26T13:00:00.000Z')
  })
})

describe('the heatmap on a dark map', () => {
  const brightness = ([r = 0, g = 0, b = 0]: number[]) => r + g + b

  it.each(['wind', 'rain', 'snow'] as const)('draws worse %s lighter', (mode) => {
    const colors = cellColors(makeHeatmap(), mode, 0)
    const [calm, middle, most] = [0, 1, 2].map((i) => brightness(cell(colors, i).slice(0, 3)))

    expect(middle).toBeGreaterThan(calm ?? 0)
    expect(most).toBeGreaterThan(middle ?? 0)
  })

  it('makes each worse risk level at least as solid as High, and High more than calm', () => {
    const levels = makeHeatmap({ risk: hourly([1, 2, 3], { 1: [4, 5, 1] }) })
    const alpha = (hour: number, i: number) => cell(cellColors(levels, 'risk', hour), i)[3] ?? 0

    expect(alpha(0, 2)).toBeGreaterThan(alpha(0, 0))
    expect(alpha(1, 0)).toBeGreaterThan(alpha(0, 2))
    expect(alpha(1, 1)).toBeGreaterThan(alpha(0, 2))
  })
})

describe('rampSteps', () => {
  it('runs from the calm shade to the worst, in the colours the map draws', () => {
    const steps = rampSteps(5)
    const colors = cellColors(makeHeatmap({ wind_mph: hourly([0, 30, 60]) }), 'wind', 0)
    const drawn = [0, 1, 2].map((i) => `rgb(${cell(colors, i).slice(0, 3).join(' ')})`)

    expect(steps).toHaveLength(5)
    expect([steps[0], steps[2], steps[4]]).toEqual(drawn)
  })
})
