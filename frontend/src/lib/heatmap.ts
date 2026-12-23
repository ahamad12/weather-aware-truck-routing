import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'
import type { Heatmap, HeatmapMode, HourlyGrid } from '@/types/heatmap'
import type { RiskLevelName } from '@/types/trips'

/** A small picture of the grid: which cell each pixel shows, and where the picture goes. */
export type Raster = {
  width: number
  height: number
  /** For each pixel, row by row from the top, the index of its cell, or -1 for none */
  cellAt: Int32Array
  /** Top left, top right, bottom right, bottom left, longitude first */
  coordinates: [[number, number], [number, number], [number, number], [number, number]]
}

// The longer side of the picture is about this many pixels, with at most this many to a cell.
const TARGET_PIXELS = 512
const MAX_PIXELS_PER_CELL = 8
const RISK_ALPHA = 130

// Wind, rain and snow are shaded from light to dark blue, up to where No Travel begins (or a
// little past it for wind, whose bands move with the load).
export const SCALES = {
  wind: { grid: 'wind_mph', top: 60, unit: 'mph' },
  rain: { grid: 'rain_in_per_hr', top: 1, unit: 'in/hr' },
  snow: { grid: 'snow_in_per_hr', top: 3, unit: 'in/hr' },
} as const
export const SHADE_LIGHT = [158, 202, 225] as const
export const SHADE_DARK = [8, 48, 107] as const
// Calm is faint, but still visible: only a cell with no forecast is left clear (R32).
const SHADE_ALPHA = { calm: 45, top: 190 }

const toMercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const fromMercator = (y: number) => (Math.atan(Math.exp(y)) * 360) / Math.PI - 90

export function buildRaster(heatmap: Heatmap): Raster {
  const size = heatmap.cell_size_degrees
  const places = heatmap.cells.map(([lon, lat]) => ({
    col: Math.round(lon / size),
    row: Math.round(lat / size),
  }))
  const cols = places.map((p) => p.col)
  const rows = places.map((p) => p.row)
  const [minCol, maxCol] = [Math.min(...cols), Math.max(...cols)]
  const [minRow, maxRow] = [Math.min(...rows), Math.max(...rows)]

  const across = maxCol - minCol + 1
  const down = maxRow - minRow + 1
  const perCell = Math.max(
    2,
    Math.min(MAX_PIXELS_PER_CELL, Math.floor(TARGET_PIXELS / Math.max(across, down))),
  )
  const width = across * perCell
  const height = down * perCell

  const west = (minCol - 0.5) * size
  const east = (maxCol + 0.5) * size
  const south = (minRow - 0.5) * size
  const north = (maxRow + 0.5) * size

  const index = new Map(places.map((p, i) => [`${p.row}:${p.col}`, i]))
  const cellAt = new Int32Array(width * height)
  const top = toMercator(north)
  const bottom = toMercator(south)
  for (let y = 0; y < height; y++) {
    // The map stretches the picture evenly in Web Mercator, so rows are spaced that way.
    const lat = fromMercator(top + ((bottom - top) * (y + 0.5)) / height)
    const row = Math.round(lat / size)
    for (let x = 0; x < width; x++) {
      const col = minCol + Math.floor(x / perCell)
      cellAt[y * width + x] = index.get(`${row}:${col}`) ?? -1
    }
  }

  return {
    width,
    height,
    cellAt,
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  }
}

type Colour = [red: number, green: number, blue: number, alpha: number]

function fromHex(hex: string): [number, number, number] {
  const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16)
  return [channel(1), channel(3), channel(5)]
}

const RISK_COLOURS: Colour[] = RISK_LEVELS.map((level) => [
  ...fromHex(RISK_STYLE[level].hex),
  RISK_ALPHA,
])

const mix = (a: number, b: number, t: number) => a + (b - a) * t

function shade(value: number, top: number): Colour {
  const t = Math.min(1, Math.max(0, value / top))
  return [
    mix(SHADE_LIGHT[0], SHADE_DARK[0], t),
    mix(SHADE_LIGHT[1], SHADE_DARK[1], t),
    mix(SHADE_LIGHT[2], SHADE_DARK[2], t),
    mix(SHADE_ALPHA.calm, SHADE_ALPHA.top, t),
  ]
}

function colourOf(mode: HeatmapMode, value: number): Colour {
  if (mode === 'risk') return RISK_COLOURS[value - 1] ?? [0, 0, 0, 0]
  return shade(value, SCALES[mode].top)
}

function gridFor(heatmap: Heatmap, mode: HeatmapMode): HourlyGrid {
  return mode === 'risk' ? heatmap.risk : heatmap[SCALES[mode].grid]
}

/** Four bytes (RGBA) for each cell at a time in hours, blending between the hours either side. */
export function cellColors(heatmap: Heatmap, mode: HeatmapMode, time: number): Uint8ClampedArray {
  const grid = gridFor(heatmap, mode)
  const before = Math.floor(time)
  const after = Math.ceil(time)
  const part = time - before
  const colors = new Uint8ClampedArray(heatmap.cells.length * 4)

  for (let i = 0; i < heatmap.cells.length; i++) {
    const a = grid[before]?.[i]
    const b = grid[after]?.[i]
    // No forecast on either side means clear: it is never drawn as calm.
    if (a === null || a === undefined || b === null || b === undefined) continue
    const from = colourOf(mode, a)
    const to = colourOf(mode, b)
    for (let k = 0; k < 4; k++) colors[i * 4 + k] = mix(from[k] ?? 0, to[k] ?? 0, part)
  }
  return colors
}

/** Writes the cell colours into the picture's pixels. */
export function paintRaster(raster: Raster, colors: Uint8ClampedArray, pixels: Uint8ClampedArray) {
  for (let i = 0; i < raster.cellAt.length; i++) {
    const cell = raster.cellAt[i] ?? -1
    const to = i * 4
    const from = cell * 4
    pixels[to] = cell < 0 ? 0 : (colors[from] ?? 0)
    pixels[to + 1] = cell < 0 ? 0 : (colors[from + 1] ?? 0)
    pixels[to + 2] = cell < 0 ? 0 : (colors[from + 2] ?? 0)
    pixels[to + 3] = cell < 0 ? 0 : (colors[from + 3] ?? 0)
  }
}

/** The worst risk level anywhere on the map at an hour, or null if nothing is known. */
export function worstLevelAt(heatmap: Heatmap, hour: number): RiskLevelName | null {
  let worst = 0
  for (const value of heatmap.risk[hour] ?? []) if (value !== null && value > worst) worst = value
  return RISK_LEVELS[worst - 1] ?? null
}

/** The moment that hour of the slider stands for, as UTC text. */
export function hourAt(startAt: string, hours: number): string {
  return new Date(new Date(startAt).getTime() + hours * 3_600_000).toISOString()
}
