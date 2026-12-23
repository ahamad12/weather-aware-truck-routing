import { describe, expect, it } from 'vitest'
import { describeError } from '@/lib/errors'
import { ApiRequestError } from '@/services/api/apiClient'
import type { ErrorCode } from '@/types/trips'

const fail = (code: ErrorCode, message = 'From the API.', fields?: Record<string, string>) =>
  new ApiRequestError(code === 'network_error' ? 0 : 503, { code, message, fields })

describe('describeError', () => {
  it('names the routing service when it is down, and allows a retry', () => {
    const shown = describeError(fail('routing_unavailable'))

    expect(shown.title).toBe('Routing is not working right now')
    expect(shown.canRetry).toBe(true)
  })

  it('names the weather service when it is down, and allows a retry', () => {
    const shown = describeError(fail('weather_unavailable'))

    expect(shown.title).toBe('The weather forecast is not working right now')
    expect(shown.canRetry).toBe(true)
  })

  it('says place search is down', () => {
    expect(describeError(fail('places_unavailable')).title).toBe(
      'Place search is not working right now',
    )
  })

  it('says the server could not be reached, and allows a retry', () => {
    const shown = describeError(fail('network_error'))

    expect(shown.title).toBe('The server could not be reached')
    expect(shown.canRetry).toBe(true)
  })

  it('tells the driver to wait, and allows a retry, when there are too many requests', () => {
    const shown = describeError(fail('too_many_requests'))

    expect(shown.title).toBe('Too many requests')
    expect(shown.message).toMatch(/wait a minute/i)
    expect(shown.canRetry).toBe(true)
  })

  it('says no truck route exists, with no retry: the places must change', () => {
    const shown = describeError(fail('no_route'))

    expect(shown.title).toBe('No truck route found')
    expect(shown.canRetry).toBe(false)
  })

  it('says the forecast does not reach that far, with no retry', () => {
    const shown = describeError(
      fail('beyond_forecast', 'The trip arrives after the forecast ends.'),
    )

    expect(shown.title).toBe('The forecast does not reach that far')
    expect(shown.message).toBe('The trip arrives after the forecast ends.')
    expect(shown.canRetry).toBe(false)
  })

  it('says a trip was not found, with no retry', () => {
    const shown = describeError(fail('not_found'))

    expect(shown.title).toBe('That trip was not found')
    expect(shown.canRetry).toBe(false)
  })

  it('keeps the API message for input problems, with no retry', () => {
    const shown = describeError(fail('invalid_input', 'Some input is missing or invalid.'))

    expect(shown.message).toBe('Some input is missing or invalid.')
    expect(shown.canRetry).toBe(false)
  })

  it('never shows a blank message', () => {
    for (const code of [
      'routing_unavailable',
      'weather_unavailable',
      'places_unavailable',
      'network_error',
      'too_many_requests',
      'no_route',
      'beyond_forecast',
      'not_found',
      'invalid_input',
    ] as const) {
      const shown = describeError(fail(code, ''))
      expect(shown.title.length).toBeGreaterThan(0)
      expect(shown.message.length).toBeGreaterThan(0)
    }
  })
})

describe('describeError for a server fault', () => {
  it('blames the server, not the connection, and allows a retry', () => {
    const shown = describeError(fail('server_error'))

    expect(shown.title).toBe('The server had a problem')
    expect(shown.canRetry).toBe(true)
  })
})
