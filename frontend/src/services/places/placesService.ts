import { ENDPOINTS } from '@/constants/endpoints'
import { apiGet } from '@/services/api/apiClient'
import type { Place } from '@/types/places'

export const searchPlaces = (query: string) =>
  apiGet<Place[]>(`${ENDPOINTS.places}?q=${encodeURIComponent(query)}`)
