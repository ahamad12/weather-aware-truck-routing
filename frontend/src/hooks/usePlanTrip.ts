import { useMutation, useQueryClient } from '@tanstack/react-query'
import { tripQueryKey } from '@/hooks/useTrip'
import type { ApiRequestError } from '@/services/api/apiClient'
import { planTrip } from '@/services/trips/tripsService'
import type { Trip, TripRequest } from '@/types/trips'

/**
 * Plans a trip. The result is saved under the trip's id, so opening it from the address needs no
 * second request. `variables` keeps the last request, so Retry can send the same one again.
 */
export function usePlanTrip(onPlanned: (trip: Trip) => void) {
  const queryClient = useQueryClient()
  return useMutation<Trip, ApiRequestError, TripRequest>({
    mutationFn: planTrip,
    onSuccess: (trip) => {
      queryClient.setQueryData(tripQueryKey(trip.id), trip)
      onPlanned(trip)
    },
  })
}
