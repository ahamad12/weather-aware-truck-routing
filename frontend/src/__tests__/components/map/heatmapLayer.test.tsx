import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteMap } from '@/components/map/RouteMap'
import { createTimeStore } from '@/lib/timeStore'
import { RISK_STYLE } from '@/lib/risk'
import { fakeCanvas } from '@/__tests__/fakeCanvas'
import { FakeMap, resetFakes } from '@/__tests__/fakeMaplibre'
import { hourly, makeHeatmap } from '@/__tests__/fixtures/heatmap'
import { makeTrip } from '@/__tests__/fixtures/trips'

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

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const TRIP = makeTrip()
const onSelectRoute = () => {}

let canvas: ReturnType<typeof fakeCanvas>
beforeEach(() => {
  resetFakes()
  canvas = fakeCanvas()
})

function mount(props: Partial<Parameters<typeof RouteMap>[0]> = {}) {
  const time = createTimeStore()
  const all = {
    trip: TRIP,
    selectedRouteId: 11,
    onSelectRoute,
    heatmap: makeHeatmap(),
    heatmapMode: 'risk' as const,
    heatmapTime: time,
    ...props,
  }
  const view = render(<RouteMap {...all} />)
  const map = FakeMap.last()
  act(() => map.fire('load'))
  return {
    map,
    time,
    view,
    update: (next: Partial<typeof all>) => view.rerender(<RouteMap {...all} {...next} />),
  }
}

const source = (map: FakeMap) => map.sources.get('heatmap')
const layer = (map: FakeMap) => map.layers.find((l) => l.spec.id === 'heatmap')
/** The colour of the last painting in the middle of its top left square: the fixture's northern
 * cell. The fixture is 2 cells of 8 pixels across. */
const topLeft = () => {
  const middle = (3 * 16 + 3) * 4
  return [...(canvas.painted.at(-1) ?? []).slice(middle, middle + 3)]
}

describe('the heatmap on the map', () => {
  it('is a canvas picture placed over the cells, under every route line', () => {
    const { map } = mount()

    expect(source(map)?.spec).toMatchObject({
      type: 'canvas',
      animate: false,
      coordinates: [
        [-100.5, 41.5],
        [-98.5, 41.5],
        [-98.5, 39.5],
        [-100.5, 39.5],
      ],
    })
    expect(layer(map)?.beforeId).toBe('routes-hit')
  })

  it('paints the departure hour in the risk colours', () => {
    mount()

    expect(topLeft()).toEqual(rgb(RISK_STYLE.no_travel.hex))
  })

  it('repaints and re-uploads the canvas when the time moves, without adding layers', () => {
    const heatmap = makeHeatmap({ risk: hourly([1, 1, 1], { 6: [1, 1, 3] }) })
    const { map, time } = mount({ heatmap })
    const layers = map.layers.length
    const uploads = source(map)?.pause.mock.calls.length ?? 0

    act(() => time.set(6))

    expect(topLeft()).toEqual(rgb(RISK_STYLE.high.hex))
    expect(source(map)?.play.mock.calls.length).toBeGreaterThan(uploads)
    expect(source(map)?.pause.mock.calls.length).toBeGreaterThan(uploads)
    expect(map.layers).toHaveLength(layers)
    expect(map.fitBounds).toHaveBeenCalledTimes(1)
  })

  it('does not redraw the map while the weather stays the same', () => {
    const heatmap = makeHeatmap({ risk: hourly([1, 1, 1], { 6: [1, 1, 3] }) })
    const { map, time } = mount({ heatmap })
    const painted = canvas.painted.length
    const uploads = source(map)?.play.mock.calls.length

    act(() => time.set(3))
    expect(canvas.painted).toHaveLength(painted)
    expect(source(map)?.play.mock.calls).toHaveLength(uploads ?? -1)

    act(() => time.set(6))
    expect(canvas.painted).toHaveLength(painted + 1)
  })

  it('repaints when a different kind of weather is chosen', () => {
    const { map, update } = mount()
    const before = topLeft()

    act(() => update({ heatmapMode: 'snow' }))

    expect(topLeft()).not.toEqual(before)
    expect(map.layers.filter((l) => l.spec.id === 'heatmap')).toHaveLength(1)
  })

  it('is replaced when another heatmap arrives', () => {
    const { map, update } = mount()

    act(() => update({ heatmap: makeHeatmap({ cells: [[-90, 30]] }) }))

    expect(source(map)?.spec).toMatchObject({
      coordinates: [
        [-90.5, 30.5],
        [-89.5, 30.5],
        [-89.5, 29.5],
        [-90.5, 29.5],
      ],
    })
    expect(map.layers.filter((l) => l.spec.id === 'heatmap')).toHaveLength(1)
  })

  it('is removed when there is no heatmap, and stops following the time', () => {
    const { map, time, update } = mount()
    act(() => update({ heatmap: undefined }))
    const painted = canvas.painted.length

    act(() => time.set(3))

    expect(source(map)).toBeUndefined()
    expect(layer(map)).toBeUndefined()
    expect(canvas.painted).toHaveLength(painted)
  })

  it('cleans up when the map goes away', () => {
    const { view, time } = mount()

    view.unmount()

    expect(() => time.set(2)).not.toThrow()
  })
})
