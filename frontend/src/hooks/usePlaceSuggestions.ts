import { useQuery } from '@tanstack/react-query'
import { searchPlaces } from '@/services/places/placesService'
import { useDebouncedValue } from './useDebouncedValue'

export const MIN_SEARCH_LENGTH = 3
const DEBOUNCE_MS = 250
const FIVE_MINUTES_MS = 5 * 60_000

/** Suggestions for what the driver has typed, once they pause and have typed enough. */
export function usePlaceSuggestions(text: string, enabled: boolean) {
  const query = useDebouncedValue(text.trim(), DEBOUNCE_MS)
  const waiting = text.trim() !== query
  const search = useQuery({
    queryKey: ['places', query],
    queryFn: () => searchPlaces(query),
    enabled: enabled && query.length >= MIN_SEARCH_LENGTH,
    // The same text gives the same places, so going back over it costs nothing.
    staleTime: FIVE_MINUTES_MS,
    // The list has its own Retry button, and silent retries would hide a failure for 7 seconds.
    retry: false,
  })
  return { ...search, waiting: enabled && waiting && text.trim().length >= MIN_SEARCH_LENGTH }
}
