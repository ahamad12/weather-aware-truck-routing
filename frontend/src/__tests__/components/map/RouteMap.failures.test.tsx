import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteMap } from '@/components/map/RouteMap'
import { PLAIN_STYLE } from '@/constants/map'
import { FakeMap, resetFakes } from '@/__tests__/fakeMaplibre'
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

beforeEach(resetFakes)

const show = () =>
  render(<RouteMap trip={makeTrip()} selectedRouteId={11} onSelectRoute={() => {}} />)

describe('when the background map cannot be fetched', () => {
  it('draws the routes on a plain background and says so', () => {
    show()
    const map = FakeMap.last()

    act(() => map.fire('error'))
    act(() => map.fire('load'))

    // The navy transform waits for the failed style to load, which it never will, so it is left off.
    expect(map.setStyle).toHaveBeenCalledExactlyOnceWith(PLAIN_STYLE, {
      diff: false,
      transformStyle: undefined,
    })
    expect(screen.getByRole('alert')).toHaveTextContent('The background map could not load')
    expect(map.data('route-lines')).toBeDefined()
  })

  it('tries the background again with Retry, with a new map that fits the trip', async () => {
    show()
    act(() => FakeMap.last().fire('error'))
    act(() => FakeMap.last().fire('load'))

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => FakeMap.last().fire('style.load'))
    act(() => FakeMap.last().fire('load'))

    expect(FakeMap.instances).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(FakeMap.last().fitBounds).toHaveBeenCalledOnce()
    expect(FakeMap.last().data('route-lines')).toBeDefined()
  })

  it('takes an error after the background has loaded, such as one tile, in its stride', () => {
    show()
    const map = FakeMap.last()
    act(() => map.fire('style.load'))
    act(() => map.fire('load'))

    act(() => map.fire('error'))

    expect(map.setStyle).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('when the browser cannot draw a map at all', () => {
  it('says so instead of taking the page down', () => {
    FakeMap.failNext = true

    show()

    expect(screen.getByRole('alert')).toHaveTextContent('The map cannot be shown in this browser')
  })
})
