export const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
// Used when the background map cannot be fetched.
export const PLAIN_STYLE = {
  version: 8 as const,
  sources: {},
  layers: [{ id: 'plain', type: 'background' as const, paint: { 'background-color': '#eef0f2' } }],
}
export const US_CENTER: [longitude: number, latitude: number] = [-98.5, 39.8]
export const DEFAULT_ZOOM = 3.5

// Source and layer ids. Layers are listed bottom to top (spec/screen.md), all under place names.
export const SOURCES = {
  routes: 'route-lines',
  segments: 'route-segments',
  checkpoints: 'checkpoints',
} as const

export const LAYERS = {
  hit: 'routes-hit',
  other: 'routes-other',
  casing: 'route-casing',
  risk: 'route-risk',
  checkpoints: 'checkpoints',
} as const

// The heatmap's source and layer share this id. It sits under the routes.
export const HEATMAP_ID = 'heatmap'

export const OTHER_ROUTE_COLOR = '#8b95a1'
export const FIT_PADDING = 48
export const FIT_MAX_ZOOM = 10
