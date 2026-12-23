export const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'

// The navy the base map is recoloured with (lib/basemap.ts), and the lines drawn over it.
export const MAP_COLORS = {
  land: '#0A1C31',
  area: '#0C2038',
  water: '#050F1F',
  road: '#1D3956',
  motorway: '#2F5276',
  border: '#3C5A7A',
  name: '#E8EEF5',
  smallName: '#A3B5C9',
  halo: '#061830',
  // Round each route line, so it stands out from the roads and the heatmap.
  casing: '#050F1F',
  otherRoute: '#B8C6D6',
  // An unselected route being pointed at in the list: the teal of the theme.
  preview: '#40E0D0',
} as const

// Used when the background map cannot be fetched.
export const PLAIN_STYLE = {
  version: 8 as const,
  sources: {},
  layers: [
    { id: 'plain', type: 'background' as const, paint: { 'background-color': MAP_COLORS.land } },
  ],
}
// The lower 48 states, which the map opens on.
export const US_BOUNDS: [[number, number], [number, number]] = [
  [-125, 24.5],
  [-66.9, 49.4],
]

// Source and layer ids. Layers are listed bottom to top (spec/screen.md), all under place names.
export const SOURCES = {
  routes: 'route-lines',
  segments: 'route-segments',
  checkpoints: 'checkpoints',
} as const

export const LAYERS = {
  hit: 'routes-hit',
  otherCasing: 'routes-other-casing',
  other: 'routes-other',
  otherCheckpoints: 'checkpoints-other',
  casing: 'route-casing',
  risk: 'route-risk',
  checkpoints: 'checkpoints',
} as const

// The heatmap's source and layer share this id. It sits under the routes.
export const HEATMAP_ID = 'heatmap'

export const FIT_PADDING = 48
// Panels never squeeze the routes into less than this many pixels, each way.
export const FIT_MIN_FREE = 160
export const FIT_MAX_ZOOM = 10
