import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import type { Panels } from '@/lib/mapInsets'
import { ApiRequestError } from '@/services/api/apiClient'
import { searchPlaces } from '@/services/places/placesService'
import { getHeatmap, getTrip, planTrip } from '@/services/trips/tripsService'
import type { Place } from '@/types/places'
import type { ErrorCode, Trip } from '@/types/trips'
import { makeHeatmap } from '@/__tests__/fixtures/heatmap'
import { makeRoute, makeTrip } from '@/__tests__/fixtures/trips'
import { renderWithClient } from '@/__tests__/testUtils'

// What the page last told the map about the panels over it.
const shown = vi.hoisted((): { panels?: Panels } => ({}))

vi.mock('@/services/places/placesService')
vi.mock('@/services/trips/tripsService')
// The real map needs WebGL. This stand-in shows what the page tells it.
vi.mock('@/components/map/RouteMap', () => ({
  RouteMap: (props: {
    trip?: Trip
    selectedRouteId?: number
    onSelectRoute: (id: number) => void
    heatmap?: { start_at: string }
    heatmapMode?: string
    panels?: Panels
  }) => (
    <div
      data-testid="map"
      ref={() => {
        shown.panels = props.panels
      }}
      data-trip={props.trip?.id ?? ''}
      data-selected={props.selectedRouteId ?? ''}
      data-heatmap={props.heatmap?.start_at ?? ''}
      data-mode={props.heatmapMode}
    >
      <button type="button" onClick={() => props.onSelectRoute(13)}>
        map: pick route 13
      </button>
    </div>
  ),
}))

const DENVER: Place = { name: 'Denver, Colorado', lat: 39.74, lon: -104.98 }
const CHICAGO: Place = { name: 'Chicago, Illinois', lat: 41.88, lon: -87.63 }

const down = (code: ErrorCode, status = 503, message = 'Down.', fields?: Record<string, string>) =>
  new ApiRequestError(status, { code, message, fields })

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.mocked(searchPlaces).mockReset()
  vi.mocked(planTrip).mockReset()
  vi.mocked(getTrip).mockReset()
  vi.mocked(getHeatmap).mockReset()
  vi.mocked(getHeatmap).mockResolvedValue(makeHeatmap())
  vi.mocked(searchPlaces).mockImplementation((q) =>
    Promise.resolve(q.startsWith('den') ? [DENVER] : [CHICAGO]),
  )
})

async function pick(label: string, typed: string, name: string) {
  await userEvent.type(screen.getByLabelText(label), typed)
  await userEvent.click(await screen.findByRole('option', { name }))
}

async function fillIn() {
  await pick('Origin', 'den', 'Denver, Colorado')
  await pick('Destination', 'chi', 'Chicago, Illinois')
  await userEvent.type(screen.getByLabelText('Load weight (lb)'), '35000')
}

const planRoutes = () => userEvent.click(screen.getByRole('button', { name: 'Plan routes' }))
const map = () => screen.getByTestId('map')

async function planned(trip = makeTrip()) {
  vi.mocked(planTrip).mockResolvedValue(trip)
  renderWithClient(<App />)
  await fillIn()
  await planRoutes()
  await screen.findByRole('region', { name: 'Planned trip' })
}

describe('the start', () => {
  it('shows the form and a map, and no results', () => {
    renderWithClient(<App />)

    expect(screen.getByLabelText('Origin')).toBeVisible()
    expect(map()).toHaveAttribute('data-trip', '')
    expect(screen.queryByTestId('trip-results')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the page structure', () => {
  it('has one main area, a named trip planner and one top heading', () => {
    renderWithClient(<App />)

    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Trip planner' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })
})

describe('the floating layout', () => {
  it('puts the planner, map and time bar straight into the page, with the map told where', async () => {
    await planned()
    const main = screen.getByRole('main')
    const planner = screen.getByRole('complementary', { name: 'Trip planner' })
    const bar = await screen.findByRole('region', { name: 'Weather map' })

    expect(planner.parentElement).toBe(main)
    expect(map().parentElement?.parentElement).toBe(main)
    expect(bar.parentElement?.parentElement).toBe(main)
    expect(shown.panels?.side.current).toBe(planner)
    expect(shown.panels?.bottom.current).toBe(bar.parentElement)
  })
})

describe('planning a trip', () => {
  it('sends the filled-in trip', async () => {
    await planned()

    expect(planTrip).toHaveBeenCalledOnce()
    expect(vi.mocked(planTrip).mock.calls[0]?.[0]).toMatchObject({
      origin: DENVER,
      destination: CHICAGO,
      load_lb: 35000,
      interval_miles: 25,
    })
  })

  it('shows the results and tells the map about the trip', async () => {
    const trip = makeTrip()
    await planned(trip)

    expect(screen.getByTestId('trip-results')).toBeInTheDocument()
    expect(map()).toHaveAttribute('data-trip', trip.id)
    expect(map()).toHaveAttribute('data-selected', '11')
  })

  it('folds the form to one line and puts the trip in the address', async () => {
    const trip = makeTrip()
    await planned(trip)

    expect(screen.getByLabelText('Origin')).not.toBeVisible()
    expect(screen.getByRole('region', { name: 'Planned trip' })).toHaveTextContent(
      'Denver, Colorado',
    )
    expect(window.location.search).toBe(`?trip=${trip.id}`)
  })

  it('opens the form again with what was typed when Edit is pressed', async () => {
    await planned()

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(screen.getByLabelText('Origin')).toBeVisible()
    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, Colorado')
    expect(screen.getByLabelText('Load weight (lb)')).toHaveValue(35000)
    expect(screen.queryByRole('region', { name: 'Planned trip' })).not.toBeInTheDocument()
  })

  it('locks the form, shows progress and fades the old result while a new trip is planned', async () => {
    await planned()
    vi.mocked(planTrip).mockReturnValue(new Promise(() => {}))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await planRoutes()

    expect(screen.getByRole('status')).toHaveTextContent(/Finding routes/)
    expect(screen.getByLabelText('Load weight (lb)')).toBeDisabled()
    expect(screen.getByTestId('trip-results')).toHaveClass('opacity-50')
    expect(map()).toHaveAttribute('data-trip', makeTrip().id) // the old trip stays on the map
  })

  it('moves to the new trip when it arrives', async () => {
    await planned()
    const second = makeTrip({
      id: '22222222-2222-4222-8222-222222222222',
      recommended_route_id: 12,
    })
    vi.mocked(planTrip).mockResolvedValue(second)
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await planRoutes()

    await waitFor(() => expect(map()).toHaveAttribute('data-trip', second.id))
    expect(map()).toHaveAttribute('data-selected', '12')
    expect(window.location.search).toBe(`?trip=${second.id}`)
    expect(screen.getByLabelText('Origin')).not.toBeVisible()
  })
})

describe('choosing a route', () => {
  it('follows a click on a card, on the map as well', async () => {
    await planned()

    await userEvent.click(screen.getByRole('button', { name: /^Route 2/ }))

    expect(map()).toHaveAttribute('data-selected', '12')
    expect(screen.getByRole('button', { name: /^Route 2/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('follows a click on the map, on the cards as well', async () => {
    await planned()

    await userEvent.click(screen.getByRole('button', { name: 'map: pick route 13' }))

    expect(screen.getByRole('button', { name: /^Route 3/ })).toHaveAttribute('aria-pressed', 'true')
    expect(map()).toHaveAttribute('data-selected', '13')
  })

  it('goes back to the recommended route for a different trip', async () => {
    await planned()
    await userEvent.click(screen.getByRole('button', { name: /^Route 3/ }))
    vi.mocked(planTrip).mockResolvedValue(makeTrip({ id: '44444444-4444-4444-8444-444444444444' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await planRoutes()

    await waitFor(() => expect(map()).toHaveAttribute('data-selected', '11'))
  })

  it('starts on the best ranked route when none is recommended', async () => {
    await planned(makeTrip({ recommended_route_id: null }))

    expect(map()).toHaveAttribute('data-selected', '11')
  })
})

describe('when no route is safe', () => {
  it('shows "Do not drive" and still lists the routes', async () => {
    await planned(
      makeTrip({
        recommended_route_id: null,
        reason: 'Do not drive: every route crosses No Travel weather.',
      }),
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Do not drive')
    expect(screen.getAllByRole('button', { name: /^Route \d/ })).toHaveLength(3)
  })
})

describe('when fewer than three routes are found', () => {
  it('shows the routes found and a note', async () => {
    await planned(
      makeTrip({
        routes: [makeRoute({ id: 11, rank: 1 })],
        notices: ['fewer_than_three_routes'],
      }),
    )

    expect(screen.getAllByRole('button', { name: /^Route \d/ })).toHaveLength(1)
    expect(screen.getByRole('note')).toHaveTextContent(/fewer than three/i)
  })
})

describe('when something fails', () => {
  async function failWith(error: ApiRequestError) {
    vi.mocked(planTrip).mockRejectedValue(error)
    renderWithClient(<App />)
    await fillIn()
    await planRoutes()
    return screen.findByRole('alert')
  }

  it('names routing when routing is down, keeps the form, and retries the same trip', async () => {
    const alert = await failWith(down('routing_unavailable'))

    expect(alert).toHaveTextContent('Routing is not working right now')
    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, Colorado')
    expect(screen.getByLabelText('Load weight (lb)')).toHaveValue(35000)

    vi.mocked(planTrip).mockResolvedValue(makeTrip())
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await screen.findByRole('region', { name: 'Planned trip' })
    expect(planTrip).toHaveBeenCalledTimes(2)
    expect(vi.mocked(planTrip).mock.calls[1]?.[0]).toEqual(vi.mocked(planTrip).mock.calls[0]?.[0])
  })

  it('names the weather forecast when it is down', async () => {
    expect(await failWith(down('weather_unavailable'))).toHaveTextContent(
      'The weather forecast is not working right now',
    )
  })

  it('says when the server cannot be reached', async () => {
    expect(await failWith(down('network_error', 0))).toHaveTextContent(
      'The server could not be reached',
    )
  })

  it('says to wait when there are too many requests', async () => {
    expect(await failWith(down('too_many_requests', 429))).toHaveTextContent(/wait a minute/i)
  })

  it('says no route exists, and offers no Retry', async () => {
    const alert = await failWith(down('no_route', 422))

    expect(alert).toHaveTextContent('No truck route found')
    expect(within(alert).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it("says how far the forecast reaches, in the API's words", async () => {
    const alert = await failWith(
      down('beyond_forecast', 422, 'The weather forecast does not reach that far ahead.'),
    )

    expect(alert).toHaveTextContent('The forecast does not reach that far')
    expect(alert).toHaveTextContent('does not reach that far ahead')
  })

  it('puts an input problem beside its field, without a second alert', async () => {
    vi.mocked(planTrip).mockRejectedValue(
      down('invalid_input', 400, 'Some input is missing or invalid.', {
        departure_local: 'Pick a time that has not passed.',
      }),
    )
    renderWithClient(<App />)
    await fillIn()

    await planRoutes()

    expect(await screen.findByText('Pick a time that has not passed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Departure date/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an input problem that belongs to no field as an alert', async () => {
    const alert = await failWith(down('invalid_input', 400, 'The request could not be read.'))

    expect(alert).toHaveTextContent('The request could not be read.')
  })

  it('keeps the old result on screen when a new plan fails', async () => {
    await planned()
    vi.mocked(planTrip).mockRejectedValue(down('weather_unavailable'))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await planRoutes()

    expect(await screen.findByRole('alert')).toHaveTextContent('weather forecast')
    expect(screen.getByTestId('trip-results')).not.toHaveClass('opacity-50')
    expect(screen.getByLabelText('Origin')).toBeVisible()
  })

  it('clears the alert when planning is tried again', async () => {
    await failWith(down('routing_unavailable'))
    vi.mocked(planTrip).mockReturnValue(new Promise(() => {}))

    await planRoutes()

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('opening a trip from the address', () => {
  const TRIP = makeTrip({ id: '55555555-5555-4555-8555-555555555555', load_lb: 22000 })

  beforeEach(() => window.history.replaceState(null, '', `/?trip=${TRIP.id}`))

  it('loads it and shows it, without planning again', async () => {
    vi.mocked(getTrip).mockResolvedValue(TRIP)
    renderWithClient(<App />)

    expect(await screen.findByTestId('trip-results')).toBeInTheDocument()

    expect(getTrip).toHaveBeenCalledWith(TRIP.id)
    expect(planTrip).not.toHaveBeenCalled()
    expect(map()).toHaveAttribute('data-trip', TRIP.id)
    expect(screen.getByRole('region', { name: 'Planned trip' })).toBeInTheDocument()
  })

  it('shows that it is loading', () => {
    vi.mocked(getTrip).mockReturnValue(new Promise(() => {}))
    renderWithClient(<App />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading trip')
    expect(screen.queryByTestId('trip-results')).not.toBeInTheDocument()
  })

  it("starts Edit from the trip's own values, in the origin's time zone", async () => {
    vi.mocked(getTrip).mockResolvedValue(TRIP)
    renderWithClient(<App />)
    await screen.findByTestId('trip-results')

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(screen.getByLabelText('Load weight (lb)')).toHaveValue(22000)
    expect(screen.getByRole('button', { name: /December 24/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Departure time' })).toHaveTextContent('6:00 AM')
  })

  it('says a trip was not found, and offers to plan a new one', async () => {
    vi.mocked(getTrip).mockRejectedValue(down('not_found', 404))
    renderWithClient(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('That trip was not found')

    await userEvent.click(screen.getByRole('button', { name: 'Plan a new trip' }))

    expect(window.location.search).toBe('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Origin')).toBeVisible()
  })

  it('names the failure and retries loading when the server is down', async () => {
    vi.mocked(getTrip).mockRejectedValueOnce(down('network_error', 0))
    renderWithClient(<App />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The server could not be reached')

    vi.mocked(getTrip).mockResolvedValue(TRIP)
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByTestId('trip-results')).toBeInTheDocument()
  })
})

describe('the weather map', () => {
  const slider = () => screen.getByRole('slider', { name: 'Hours after departure' })

  it('is not there before a trip is planned, and asks for nothing', () => {
    renderWithClient(<App />)

    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(getHeatmap).not.toHaveBeenCalled()
  })

  it('loads for the trip after the routes, with the slider disabled meanwhile', async () => {
    vi.mocked(getHeatmap).mockReturnValue(new Promise(() => {}))
    await planned()

    expect(getHeatmap).toHaveBeenCalledExactlyOnceWith(makeTrip().id)
    expect(slider()).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Route 2/ })).toBeEnabled()
  })

  it('goes on the map, and moving the slider asks for nothing more', async () => {
    await planned()
    await waitFor(() => expect(slider()).toBeEnabled())

    fireEvent.change(slider(), { target: { value: '30' } })
    await userEvent.click(screen.getByRole('button', { name: 'Wind' }))

    expect(map()).toHaveAttribute('data-heatmap', makeHeatmap().start_at)
    expect(map()).toHaveAttribute('data-mode', 'wind')
    expect(getHeatmap).toHaveBeenCalledTimes(1)
  })

  it('goes back to departure for a different trip', async () => {
    await planned()
    await waitFor(() => expect(slider()).toBeEnabled())
    fireEvent.change(slider(), { target: { value: '30' } })
    vi.mocked(planTrip).mockResolvedValue(makeTrip({ id: '66666666-6666-4666-8666-666666666666' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    await planRoutes()

    await waitFor(() => expect(getHeatmap).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(slider()).toHaveValue('0'))
  })

  it('failing leaves the routes and the recommendation, and can be tried again', async () => {
    vi.mocked(getHeatmap).mockRejectedValueOnce(down('weather_unavailable'))
    await planned()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The weather map is unavailable')
    expect(screen.getByRole('region', { name: 'Recommendation' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Route \d/ })).toHaveLength(3)

    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(slider()).toBeEnabled())
  })
})

describe('while a retry is running', () => {
  it('shows the saved trip loading again, not the old failure', async () => {
    window.history.replaceState(null, '', `/?trip=${makeTrip().id}`)
    vi.mocked(getTrip).mockRejectedValueOnce(down('network_error', 0))
    renderWithClient(<App />)
    const alert = await screen.findByRole('alert')
    vi.mocked(getTrip).mockReturnValue(new Promise(() => {}))

    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Loading trip')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the weather map loading again, so Retry is not pressed twice', async () => {
    vi.mocked(getHeatmap).mockRejectedValueOnce(down('weather_unavailable'))
    await planned()
    const alert = await screen.findByRole('alert')
    vi.mocked(getHeatmap).mockReturnValue(new Promise(() => {}))

    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Loading the weather map…')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
