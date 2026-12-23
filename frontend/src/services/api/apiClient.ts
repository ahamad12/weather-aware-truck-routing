import { environment } from '@/config/environment'
import type { ApiError, ErrorCode } from '@/types/trips'

/** A failed API call. It carries the error body the API sends, so screens can say what failed. */
export class ApiRequestError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly fields?: Record<string, string>

  constructor(status: number, error: ApiError) {
    super(error.message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = error.code
    this.fields = error.fields
  }
}

const NETWORK_ERROR: ApiError = {
  code: 'network_error',
  message: 'The server could not be reached. Check your connection and try again.',
}

const SERVER_ERROR: ApiError = {
  code: 'server_error',
  message: 'The server had a problem. Try again in a moment.',
}

/** What an answer that is not the API's own means: a crash of ours, or something in between. */
const unreadable = (status: number) => (status === 500 ? SERVER_ERROR : NETWORK_ERROR)

function isApiError(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    typeof body.code === 'string' &&
    'message' in body &&
    typeof body.message === 'string'
  )
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${environment.apiUrl}${path}`, init)
  } catch {
    throw new ApiRequestError(0, NETWORK_ERROR)
  }

  let body
  try {
    body = await response.json()
  } catch {
    // An answer that is not JSON, such as a proxy's error page, is not the API's own.
    throw new ApiRequestError(response.status, unreadable(response.status))
  }

  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      isApiError(body) ? body : unreadable(response.status),
    )
  }
  // The API is our own, so the caller states the response shape.
  const data: T = body
  return data
}

export const apiGet = <T>(path: string) => request<T>(path)

export const apiPost = <T>(path: string, body: unknown) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
