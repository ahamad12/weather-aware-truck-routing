import type { ApiRequestError } from '@/services/api/apiClient'
import type { ErrorCode } from '@/types/trips'

export type ShownError = {
  /** What failed, in a few words */
  title: string
  /** What to do about it */
  message: string
  /** Whether sending the same request again could work */
  canRetry: boolean
}

const BY_CODE: Record<ErrorCode, { title: string; message: string; canRetry: boolean }> = {
  routing_unavailable: {
    title: 'Routing is not working right now',
    message: 'The routing service did not answer. Your trip details are kept, so try again.',
    canRetry: true,
  },
  weather_unavailable: {
    title: 'The weather forecast is not working right now',
    message: 'The forecast service did not answer. Your trip details are kept, so try again.',
    canRetry: true,
  },
  places_unavailable: {
    title: 'Place search is not working right now',
    message: 'Place suggestions are unavailable. Try again in a moment.',
    canRetry: true,
  },
  server_error: {
    title: 'The server had a problem',
    message: 'Your trip details are kept. Try again in a moment.',
    canRetry: true,
  },
  network_error: {
    title: 'The server could not be reached',
    message: 'Check your connection and try again. Your trip details are kept.',
    canRetry: true,
  },
  too_many_requests: {
    title: 'Too many requests',
    message: 'Please wait a minute, then try again.',
    canRetry: true,
  },
  no_route: {
    title: 'No truck route found',
    message: 'There is no truck route between these two places. Try different places.',
    canRetry: false,
  },
  beyond_forecast: {
    title: 'The forecast does not reach that far',
    message: 'Choose an earlier departure.',
    canRetry: false,
  },
  not_found: {
    title: 'That trip was not found',
    message: 'The link may be wrong, or the trip may have been removed.',
    canRetry: false,
  },
  invalid_input: {
    title: 'Some input needs fixing',
    message: 'Some input is missing or invalid.',
    canRetry: false,
  },
}

/** What to tell the driver about a failed call: what failed and whether to try again. */
export function describeError(error: ApiRequestError): ShownError {
  const known = BY_CODE[error.code]
  // For the codes where the API's own words say more (such as how far the forecast reaches).
  const useApiMessage = error.code === 'beyond_forecast' || error.code === 'invalid_input'
  return {
    ...known,
    message: useApiMessage && error.message ? error.message : known.message,
  }
}
