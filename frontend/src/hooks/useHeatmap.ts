import { useQuery } from '@tanstack/react-query'
import type { ApiRequestError } from '@/services/api/apiClient'
import { getHeatmap } from '@/services/trips/tripsService'
import type { Heatmap } from '@/types/heatmap'

/**
 * The weather around a trip for every hour, in one request, so dragging the slider asks for nothing
 * (R30). It is kept while the page is open.
 */
export const useHeatmap = (tripId: string | undefined) =>
  useQuery<Heatmap, ApiRequestError>({
    queryKey: ['heatmap', tripId],
    queryFn: () => getHeatmap(tripId ?? ''),
    enabled: tripId !== undefined,
    staleTime: Infinity,
    retry: false,
  })
