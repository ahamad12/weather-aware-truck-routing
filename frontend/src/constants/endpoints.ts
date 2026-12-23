export const ENDPOINTS = {
  health: '/api/health/',
  places: '/api/places',
  trips: '/api/trips',
  trip: (id: string) => `/api/trips/${encodeURIComponent(id)}`,
} as const
