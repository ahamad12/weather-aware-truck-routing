import { act, render, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteMap } from '@/components/map/RouteMap'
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

    expect(map.options.center).toEqual([-98.5, 39.8])
    expect(map.options.zoom).toBe(3.5)
  })

  it('adds its layers once the base map has loaded, under the place names', async () => {
    const { map, load } = mount()
    expect(map.layers).toHaveLength(0)

    load()

    expect([...map.sources.keys()].sort()).toEqual(['checkpoints', 'route-lines', 'route-segments'])
    expect(map.layers.map((l) => l.spec.id)).toEqual([
      'routes-hit',
      'routes-other',
      'route-casing',
      'route-risk',
      'checkpoints',
    ])
    // Place names stay on top (spec/screen.md): ours go below the first label layer.
    expect(map.layers.every((l) => l.beforeId === 'place-labels')).toBe(true)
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
    expect(featuresOf(map, 'checkpoints')).toHaveLength(5)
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
    expect(await popup.findByRole('heading', { name: 'Mile 25' })).toBeInTheDocument()
    expect(popup.getByText('Set by wind')).toBeInTheDocument()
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
