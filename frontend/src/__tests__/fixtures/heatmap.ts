import type { Heatmap, HourlyGrid } from '@/types/heatmap'

/** 49 hours of the same value for every cell, unless `at` says otherwise for an hour. */
export function hourly(
  values: (number | null)[],
  at: Record<number, (number | null)[]> = {},
): HourlyGrid {
  return Array.from({ length: 49 }, (_, hour) => at[hour] ?? values)
}

/** Two cells side by side and one above the first, 1 degree across. */
export function makeHeatmap(overrides: Partial<Heatmap> = {}): Heatmap {
  return {
    start_at: '2026-12-24T13:00:00Z',
    cell_size_degrees: 1,
    cells: [
      [-100, 40],
      [-99, 40],
      [-100, 41],
    ],
    risk: hourly([1, 3, 5]),
    wind_mph: hourly([0, 30, 60]),
    rain_in_per_hr: hourly([0, 0.5, 1]),
    snow_in_per_hr: hourly([0, 1.5, 3]),
    ...overrides,
  }
}
