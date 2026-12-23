import { useQuery } from '@tanstack/react-query'
import { getTrip } from '@/services/trips/tripsService'
import type { ApiRequestError } from '@/services/api/apiClient'
import type { Trip } from '@/types/trips'

export const tripQueryKey = (id: string) => ['trip', id] as const

/** A saved trip by id. A trip is a snapshot that never changes, so it is never fetched twice. */
export const useTrip = (id: string | null) =>
  useQuery<Trip, ApiRequestError>({
    queryKey: tripQueryKey(id ?? ''),
    queryFn: () => getTrip(id ?? ''),
    enabled: id !== null,
    staleTime: Infinity,
    // The screen has its own Retry button, and a wrong link should not wait through retries.
    retry: false,
  })
