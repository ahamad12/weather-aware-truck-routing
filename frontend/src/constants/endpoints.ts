export const ENDPOINTS = {
  places: '/api/places',
  trips: '/api/trips',
  trip: (id: string) => `/api/trips/${encodeURIComponent(id)}`,
  heatmap: (id: string) => `/api/trips/${encodeURIComponent(id)}/heatmap`,
} as const
