import { ENDPOINTS } from '@/constants/endpoints'
import { apiGet, apiPost } from '@/services/api/apiClient'
import type { Trip, TripRequest } from '@/types/trips'

export const planTrip = (request: TripRequest) => apiPost<Trip>(ENDPOINTS.trips, request)

export const getTrip = (id: string) => apiGet<Trip>(ENDPOINTS.trip(id))
