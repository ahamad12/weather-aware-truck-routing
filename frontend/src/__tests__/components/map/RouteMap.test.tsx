import userEvent from '@testing-library/user-event'
import { act, screen, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteMap } from '@/components/map/RouteMap'
import { navyBasemap } from '@/lib/basemap'
import { FakeMap, FakeMarker, FakePopup, resetFakes } from '@/__tests__/fakeMaplibre'
import { makeCheckpoint, makeRoute, makeTrip } from '@/__tests__/fixtures/trips'

vi.mock('maplibre-gl', async () => {
  const fakes = await import('@/__tests__/fakeMaplibre')
  return {
    Map: fakes.FakeMap,
    Popup: fakes.FakePopup,
    Marker: fakes.FakeMarker,
    NavigationControl: vi.fn<() => void>(),
    setWorkerUrl: () => {},
  }
})
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: 'worker.js' }))

const onSelectRoute = vi.fn<(id: number) => void>()

/** The features last given to a source, checked to be a list of features. */
function featuresOf(map: FakeMap, sourceId: string): { properties: Record<string, unknown> }[] {
  const data = map.data(sourceId)
  if (
    typeof data === 'object' &&
    data !== null &&
    'features' in data &&
    Array.isArray(data.features)
  ) {
    return data.features
  }
  throw new Error(`${sourceId} has no data`)
}

function mount(props: Partial<Parameters<typeof RouteMap>[0]> = {}) {
  const view = render(<RouteMap onSelectRoute={onSelectRoute} {...props} />)
  const map = FakeMap.last()
  const load = () => {
    act(() => map.fire('load'))
  }
  return {
    ...view,
    map,
    load,
    rerenderWith: (next: Parameters<typeof RouteMap>[0]) => view.rerender(<RouteMap {...next} />),
  }
}

beforeEach(() => {
  resetFakes()
  onSelectRoute.mockReset()
})

describe('RouteMap setup', () => {
  it('starts as a map of the lower 48 states', () => {
    const { map } = mount()

    expect(map.options.attributionControl).toMatchObject({
      customAttribution: [expect.stringContaining('Open-Meteo'), expect.stringContaining('TomTom')],
    })
    expect(map.options.bounds).toEqual([
      [-125, 24.5],
      [-66.9, 49.4],
    ])
  })

  it('folds the credits away once loaded, so on a phone they do not cover the route', () => {
    const { map, load } = mount()
    // MapLibre adds these to its container on a narrow screen.
    const credits = document.createElement('details')
    credits.className = 'maplibregl-ctrl-attrib maplibregl-compact maplibregl-compact-show'
    if (map.options.container instanceof HTMLElement) map.options.container.append(credits)

    load()

    expect(credits).toHaveClass('maplibregl-compact')
    expect(credits).not.toHaveClass('maplibregl-compact-show')
  })

  it('adds its layers once the base map has loaded, under the place names', async () => {
    const { map, load } = mount()
    expect(map.layers).toHaveLength(0)

    load()

    expect([...map.sources.keys()].sort()).toEqual(['checkpoints', 'route-lines', 'route-segments'])
    expect(map.layers.map((l) => l.spec.id)).toEqual([
      'routes-hit',
      'routes-other-casing',
      'routes-other',
      'checkpoints-other',
      'route-casing',
      'route-risk',
      'checkpoints',
    ])
    // Place names stay on top (spec/screen.md): ours go below the first label layer.
    expect(map.layers.every((l) => l.beforeId === 'place-labels')).toBe(true)
  })

  it('draws the dark base map in navy, with its labels on top', () => {
    const { map } = mount()

    expect(map.options.style).toBe('https://tiles.openfreemap.org/styles/dark')
    expect(map.options.transformStyle).toBe(navyBasemap)
  })

  it('removes the map when it goes away', () => {
    const { map, unmount } = mount()

    unmount()

    expect(map.remove).toHaveBeenCalledOnce()
  })
})

describe('RouteMap with a trip', () => {
  it('draws every route and the selected route by risk', async () => {
    const trip = makeTrip()
    const { map, load } = mount({ trip, selectedRouteId: 12 })

    load()

    expect(
      featuresOf(map, 'route-lines').map((f) => [f.properties.routeId, f.properties.selected]),
    ).toEqual([
      [11, false],
      [12, true],
      [13, false],
    ])
    expect(featuresOf(map, 'route-segments').length).toBeGreaterThan(0)
    expect(featuresOf(map, 'checkpoints').filter((f) => f.properties.selected)).toHaveLength(5)
    expect(featuresOf(map, 'checkpoints').length).toBeGreaterThan(5)
  })

  it('shows the data once the map loads, even if the trip arrived first', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    expect(map.data('route-lines')).toBeUndefined()

    load()

    expect(map.data('route-lines')).toBeDefined()
  })

  it('fits the map to the trip once, and not again when another route is selected', async () => {
    const trip = makeTrip()
    const { map, load, rerenderWith } = mount({ trip, selectedRouteId: 11 })
    load()
    expect(map.fitBounds).toHaveBeenCalledTimes(1)

    rerenderWith({ trip, selectedRouteId: 12, onSelectRoute })

    expect(map.fitBounds).toHaveBeenCalledTimes(1)
    // The origin and destination markers stay put too, rather than being rebuilt.
    expect(FakeMarker.instances).toHaveLength(2)
    expect(FakeMarker.instances.every((m) => !m.removed)).toBe(true)
    expect(featuresOf(map, 'route-lines').map((f) => f.properties.selected)).toEqual([
      false,
      true,
      false,
    ])
  })

  it('fits again when a different trip arrives', async () => {
    const { map, load, rerenderWith } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    rerenderWith({
      trip: makeTrip({ id: '22222222-2222-4222-8222-222222222222' }),
      selectedRouteId: 11,
      onSelectRoute,
    })

    expect(map.fitBounds).toHaveBeenCalledTimes(2)
  })

  it('puts a marker on the origin and the destination, and clears them for a new trip', async () => {
    const trip = makeTrip()
    const { load, rerenderWith } = mount({ trip, selectedRouteId: 11 })
    load()

    const [origin, destination] = FakeMarker.instances
    expect(origin?.lngLat).toEqual([trip.origin.lon, trip.origin.lat])
    expect(origin?.element).toHaveTextContent('A')
    expect(destination?.lngLat).toEqual([trip.destination.lon, trip.destination.lat])
    expect(destination?.element).toHaveTextContent('B')

    rerenderWith({
      trip: makeTrip({ id: '33333333-3333-4333-8333-333333333333' }),
      selectedRouteId: 11,
      onSelectRoute,
    })

    expect(FakeMarker.instances.slice(0, 2).every((m) => m.removed)).toBe(true)
  })

  it('clears the routes when the trip goes away', async () => {
    const { map, load, rerenderWith } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    rerenderWith({ trip: undefined, selectedRouteId: undefined, onSelectRoute })

    expect(featuresOf(map, 'route-lines')).toEqual([])
    expect(featuresOf(map, 'checkpoints')).toEqual([])
  })
})

describe('RouteMap clicks', () => {
  it('selects the route whose line was clicked', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 13 } }], point: { x: 1, y: 1 } },
        'routes-hit',
      ),
    )

    expect(onSelectRoute).toHaveBeenCalledWith(13)
  })

  it('does not select a route when the click was on a checkpoint', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()
    map.rendered = [{ properties: { index: 1 } }]

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 13 } }], point: { x: 1, y: 1 } },
        'routes-hit',
      ),
    )

    expect(onSelectRoute).not.toHaveBeenCalled()
  })

  it('opens the details of the checkpoint that was clicked', async () => {
    const route = makeRoute({
      id: 11,
      checkpoints: [
        makeCheckpoint({ mile: 0 }),
        makeCheckpoint({ mile: 25, level: 'high', wind_level: 'high', wind_mph: 36 }),
      ],
    })
    const { map, load } = mount({ trip: makeTrip({ routes: [route] }), selectedRouteId: 11 })
    load()

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 11, index: 1 } }], lngLat: { lng: -100, lat: 40 } },
        'checkpoints',
      ),
    )

    expect(FakePopup.instances).toHaveLength(1)
    // MapLibre puts the content on the page; the fake does not, so look inside it.
    const popup = within(FakePopup.instances[0]!.content!)
    expect(await popup.findByRole('heading', { name: 'Route 1, mile 25' })).toBeInTheDocument()
    expect(popup.getByText('Set by wind')).toBeInTheDocument()
  })

  it('opens a checkpoint of another route and says which route it is on', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 12, index: 0 } }], lngLat: { lng: -100, lat: 40 } },
        'checkpoints-other',
      ),
    )

    const popup = within(FakePopup.instances[0]!.content!)
    expect(await popup.findByRole('heading', { name: 'Route 2, mile 0' })).toBeInTheDocument()
  })

  it('outlines the route being pointed at in the list', () => {
    const trip = makeTrip()
    const { map, load, rerenderWith } = mount({ trip, selectedRouteId: 11 })
    load()

    rerenderWith({ trip, selectedRouteId: 11, previewRouteId: 13, onSelectRoute })

    expect(map.setPaintProperty).toHaveBeenCalledWith('routes-other-casing', 'line-width', [
      'case',
      ['==', ['get', 'routeId'], 13],
      10,
      6,
    ])
  })

  it('brings the whole trip back into view', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    await userEvent.click(screen.getByRole('button', { name: 'Show the whole trip' }))

    expect(map.fitBounds).toHaveBeenCalledTimes(2)
  })

  it('closes an open popup when another route is selected', async () => {
    const trip = makeTrip()
    const { map, load, rerenderWith } = mount({ trip, selectedRouteId: 11 })
    load()
    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 11, index: 0 } }], lngLat: { lng: -100, lat: 40 } },
        'checkpoints',
      ),
    )

    rerenderWith({ trip, selectedRouteId: 12, onSelectRoute })

    expect(FakePopup.instances[0]?.remove).toHaveBeenCalled()
    expect(within(FakePopup.instances[0]!.content!).queryByRole('heading')).not.toBeInTheDocument()
  })

  it('shows a pointer over things that can be clicked', async () => {
    const { map, load } = mount({ trip: makeTrip(), selectedRouteId: 11 })
    load()

    act(() => map.fire('mouseenter', {}, 'routes-hit'))
    expect(map.canvas.style.cursor).toBe('pointer')
    act(() => map.fire('mouseleave', {}, 'routes-hit'))
    expect(map.canvas.style.cursor).toBe('')
  })
})

describe('RouteMap under floating panels', () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    DOMRect.fromRect({ x: left, y: top, width, height })

  // jsdom lays nothing out, so each element is told where it is.
  function placed(box: DOMRect) {
    const element = document.createElement('div')
    element.getBoundingClientRect = () => box
    return { current: element }
  }

  function mountUnderPanels() {
    const whole = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(rect(0, 0, 1440, 900))
    const panels = {
      side: placed(rect(12, 12, 380, 600)),
      bottom: placed(rect(404, 738, 1024, 126)),
    }
    return { ...mount({ panels }), whole }
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts with the country clear of the planner', () => {
    const { map } = mountUnderPanels()

    expect(map.options.fitBoundsOptions).toEqual({
      padding: { top: 48, right: 48, bottom: 210, left: 440 },
    })
  })

  it('fits a trip into the part of the map that is not covered', () => {
    const { map, load, rerenderWith } = mountUnderPanels()
    load()

    rerenderWith({
      onSelectRoute,
      trip: makeTrip(),
      selectedRouteId: 11,
      panels: { side: placed(rect(12, 12, 320, 600)), bottom: placed(rect(344, 700, 1084, 164)) },
    })

    expect(map.fitBounds.mock.calls[0]?.[1]).toMatchObject({
      padding: { top: 48, right: 48, bottom: 248, left: 380 },
    })
  })

  it('gives the popup no padding when there are no panels', () => {
    const { map, load, rerenderWith } = mountUnderPanels()
    load()
    const trip = makeTrip()
    rerenderWith({ onSelectRoute, trip, selectedRouteId: 11 })

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 11, index: 1 } }], lngLat: [0, 0] },
        'checkpoints',
      ),
    )

    expect(FakePopup.instances[0]?.options).toMatchObject({
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    })
  })

  it('tells the popup what the panels cover', () => {
    const panels = { side: placed(rect(12, 12, 380, 600)), bottom: { current: null } }
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 1440, 900))
    const { map, load, rerenderWith } = mount({ panels })
    load()
    rerenderWith({ onSelectRoute, trip: makeTrip(), selectedRouteId: 11, panels })

    act(() =>
      map.fire(
        'click',
        { features: [{ properties: { routeId: 11, index: 1 } }], lngLat: [0, 0] },
        'checkpoints',
      ),
    )

    expect(FakePopup.instances[0]?.options).toMatchObject({ padding: { left: 392, bottom: 0 } })
  })
})
