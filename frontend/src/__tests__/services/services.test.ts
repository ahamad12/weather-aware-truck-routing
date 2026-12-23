import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchPlaces } from '@/services/places/placesService'
import { getTrip, planTrip } from '@/services/trips/tripsService'

function answer(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(body) }),
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('searchPlaces', () => {
  it('encodes what was typed', async () => {
    answer([])

    await searchPlaces('st. louis, mo & more')

    expect(fetch).toHaveBeenCalledWith('/api/places?q=st.%20louis%2C%20mo%20%26%20more', undefined)
  })
})

describe('trips', () => {
  it('plans a trip with a POST to /api/trips', async () => {
    answer({ id: 'abc' })
    const body = {
      origin: { name: 'A', lat: 40, lon: -100 },
      destination: { name: 'B', lat: 41, lon: -90 },
      departure_local: '2026-12-24T06:00',
      load_lb: 1000,
      interval_miles: 25 as const,
    }

    await planTrip(body)

    expect(fetch).toHaveBeenCalledWith(
      '/api/trips',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    )
  })

  it('opens a trip by its id, kept safe in the path', async () => {
    answer({ id: 'abc' })

    await getTrip('a/b?c')

    expect(fetch).toHaveBeenCalledWith('/api/trips/a%2Fb%3Fc', undefined)
  })
})
