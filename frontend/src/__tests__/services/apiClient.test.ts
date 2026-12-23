import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, apiGet, apiPost } from '@/services/api/apiClient'

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    }),
  )
}

afterEach(() => vi.unstubAllGlobals())

async function failure(call: () => Promise<unknown>): Promise<ApiRequestError> {
  try {
    await call()
  } catch (error) {
    if (error instanceof ApiRequestError) return error
    throw error
  }
  throw new Error('The call did not fail')
}

describe('apiGet', () => {
  it('returns the body of a good answer', async () => {
    answer(200, { status: 'ok' })

    expect(await apiGet('/api/health/')).toEqual({ status: 'ok' })
  })
})

describe('apiPost', () => {
  it('sends the body as JSON and returns the answer', async () => {
    answer(201, { id: 'abc' })

    const result = await apiPost('/api/trips', { load_lb: 5 })

    expect(result).toEqual({ id: 'abc' })
    expect(fetch).toHaveBeenCalledWith(
      '/api/trips',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ load_lb: 5 }),
      }),
    )
  })
})

describe('a failed call', () => {
  it('carries the code, message and fields the API sent', async () => {
    answer(400, {
      code: 'invalid_input',
      message: 'Some input is missing or invalid.',
      fields: { departure_local: 'Pick a time that has not passed.' },
    })

    const error = await failure(() => apiPost('/api/trips', {}))

    expect(error.status).toBe(400)
    expect(error.code).toBe('invalid_input')
    expect(error.fields).toEqual({ departure_local: 'Pick a time that has not passed.' })
    expect(error.message).toBe('Some input is missing or invalid.')
  })

  it.each([
    [503, 'weather_unavailable'],
    [503, 'routing_unavailable'],
    [422, 'no_route'],
    [422, 'beyond_forecast'],
    [429, 'too_many_requests'],
    [404, 'not_found'],
  ])('keeps the %i code %s', async (status, code) => {
    answer(status, { code, message: 'Something' })

    const error = await failure(() => apiGet('/api/x'))

    expect(error.code).toBe(code)
    expect(error.fields).toBeUndefined()
  })

  it('becomes network_error when the request never reaches the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const error = await failure(() => apiGet('/api/x'))

    expect(error.code).toBe('network_error')
    expect(error.status).toBe(0)
  })

  it('becomes network_error when an error answer is not the expected JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.reject(new SyntaxError('Unexpected token <')),
      }),
    )

    const error = await failure(() => apiGet('/api/x'))

    expect(error.code).toBe('network_error')
    expect(error.status).toBe(502)
  })

  it('becomes network_error when an error answer is JSON but not the API error shape', async () => {
    answer(502, { detail: 'Bad gateway' })

    const error = await failure(() => apiGet('/api/x'))

    expect(error.code).toBe('network_error')
    expect(error.status).toBe(502)
  })

  it('becomes network_error when a good answer is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token <')),
      }),
    )

    expect((await failure(() => apiGet('/api/x'))).code).toBe('network_error')
  })
})

describe('a failure inside the server', () => {
  it('is told apart from not reaching the server at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('<h1>Server Error</h1>', { status: 500 })),
    )

    await expect(apiGet('/api/trips/x')).rejects.toMatchObject({ code: 'server_error' })
    vi.unstubAllGlobals()
  })
})
