import { ENDPOINTS } from '@/constants/endpoints'
import { apiGet, apiPost } from '@/services/api/apiClient'
import type { Heatmap } from '@/types/heatmap'
import type { Trip, TripRequest } from '@/types/trips'

export const planTrip = (request: TripRequest) => apiPost<Trip>(ENDPOINTS.trips, request)

export const getTrip = (id: string) => apiGet<Trip>(ENDPOINTS.trip(id))

export const getHeatmap = (id: string) => apiGet<Heatmap>(ENDPOINTS.heatmap(id))
