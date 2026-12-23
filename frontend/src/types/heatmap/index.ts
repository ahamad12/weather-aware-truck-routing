/** One list per hour, 0 to 48, each with one value per cell. Null means there is no forecast. */
export type HourlyGrid = (number | null)[][]

/** The body of GET /api/trips/{id}/heatmap */
export type Heatmap = {
  /** Hour 0, the departure time (UTC) */
  start_at: string
  cell_size_degrees: number
  /** Cell centres, longitude first. Centres are multiples of the cell size. */
  cells: [longitude: number, latitude: number][]
  /** Risk level 1 (Low) to 5 (No Travel) */
  risk: HourlyGrid
  wind_mph: HourlyGrid
  rain_in_per_hr: HourlyGrid
  snow_in_per_hr: HourlyGrid
}

export type HeatmapMode = 'risk' | 'wind' | 'rain' | 'snow'
