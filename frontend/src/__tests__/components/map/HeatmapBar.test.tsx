import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HeatmapBar } from '@/components/map/HeatmapBar'
import { createTimeStore } from '@/lib/timeStore'
import { ApiRequestError } from '@/services/api/apiClient'
import type { HeatmapMode } from '@/types/heatmap'
import { hourly, makeHeatmap } from '@/__tests__/fixtures/heatmap'

afterEach(() => vi.useRealTimers())

function show(props: Partial<Parameters<typeof HeatmapBar>[0]> = {}) {
  const time = createTimeStore()
  const onModeChange = vi.fn<(mode: HeatmapMode) => void>()
  const onRetry = vi.fn<() => void>()
  render(
    <HeatmapBar
      heatmap={makeHeatmap()}
      error={null}
      onRetry={onRetry}
      timeZone="America/Denver"
      mode="risk"
      onModeChange={onModeChange}
      time={time}
      {...props}
    />,
  )
  return { time, onModeChange, onRetry }
}

const slider = () => screen.getByRole('slider', { name: 'Hours after departure' })

describe('the slider', () => {
  it('covers hours 0 to 48 and starts at departure', () => {
    show()

    expect(slider()).toHaveAttribute('min', '0')
    expect(slider()).toHaveAttribute('max', '48')
    expect(slider()).toHaveAttribute('step', '1')
    expect(slider()).toHaveValue('0')
  })

  it("shows the date and time the hour stands for, in the origin's time zone", () => {
    show()

    expect(screen.getByText(/Thu, Dec 24, 6:00 AM MST/)).toBeInTheDocument()
  })

  it('moves the time, and says it out loud', () => {
    const { time } = show()

    fireEvent.change(slider(), { target: { value: '5' } })

    expect(time.get()).toBe(5)
    expect(screen.getByText(/Thu, Dec 24, 11:00 AM MST/)).toBeInTheDocument()
    expect(slider()).toHaveAttribute(
      'aria-valuetext',
      'Thu, Dec 24, 11:00 AM MST, 5 hours after departure',
    )
  })
})

describe('what the map shows', () => {
  it('can be risk, wind, rain or snow', async () => {
    const { onModeChange } = show()

    await userEvent.click(screen.getByRole('button', { name: 'Snow' }))

    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('snow')
    expect(screen.getByRole('button', { name: 'Risk' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('cannot be turned off by pressing the chosen one again', async () => {
    const { onModeChange } = show()

    await userEvent.click(screen.getByRole('button', { name: 'Risk' }))

    expect(onModeChange).not.toHaveBeenCalled()
  })

  it('explains the risk colours by name, and says the worst level on the map', () => {
    show({ heatmap: makeHeatmap({ risk: hourly([1, 2, 3]) }) })

    const legend = screen.getByRole('list', { name: 'Map colours' })
    for (const name of ['Low', 'Moderate', 'High', 'Severe', 'No Travel']) {
      expect(legend).toHaveTextContent(name)
    }
    expect(screen.getByText('Worst on the map: High')).toBeInTheDocument()
  })

  it('gives the scale and unit for wind', () => {
    show({ mode: 'wind' })

    expect(screen.getByText('0')).toBeInTheDocument()
    expect(screen.getByText('60+ mph')).toBeInTheDocument()
    expect(screen.getByTestId('ramp').children).toHaveLength(5)
    expect(screen.queryByText(/Worst on the map/)).not.toBeInTheDocument()
  })

  it('says that clear places have no forecast, only when there are some', () => {
    show({ heatmap: makeHeatmap({ risk: hourly([1, 1, 1], { 1: [null, 1, 1] }) }) })
    expect(screen.queryByText(/no forecast/i)).not.toBeInTheDocument()

    fireEvent.change(slider(), { target: { value: '1' } })

    expect(screen.getByText('Clear cells have no forecast.')).toBeInTheDocument()
  })
})

describe('playing', () => {
  it('runs forward through the hours and can be paused', () => {
    vi.useFakeTimers()
    const { time } = show()

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    const reached = time.get()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(reached).toBeGreaterThan(2)
    expect(reached).toBeLessThan(6)
    expect(time.get()).toBe(reached)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('stops at hour 48, and starts again from departure', () => {
    vi.useFakeTimers()
    const { time } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    act(() => {
      vi.advanceTimersByTime(30_000)
    })

    expect(time.get()).toBe(48)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => {
      vi.advanceTimersByTime(100)
    })

    expect(time.get()).toBeLessThan(2)
  })

  it('stops when the driver takes the slider', () => {
    vi.useFakeTimers()
    const { time } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    fireEvent.change(slider(), { target: { value: '20' } })
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(time.get()).toBe(20)
  })
})

describe('before the weather is there', () => {
  it('shows that it is loading, with the slider and play disabled', () => {
    show({ heatmap: undefined })

    expect(screen.getByText('Loading the weather map…')).toBeInTheDocument()
    expect(slider()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
  })

  it('names the failure and retries', async () => {
    const error = new ApiRequestError(503, { code: 'weather_unavailable', message: 'x' })
    const { onRetry } = show({ heatmap: undefined, error })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The weather map is unavailable. The weather forecast is not working right now.',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(onRetry).toHaveBeenCalledOnce()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })
})

describe('an hour with no forecast anywhere', () => {
  it('says so, and gives no worst level', () => {
    show({ heatmap: makeHeatmap({ risk: hourly([null, null, null]) }) })

    expect(screen.getByText('There is no forecast for this hour.')).toBeInTheDocument()
    expect(screen.queryByText(/Worst on the map/)).not.toBeInTheDocument()
    expect(screen.queryByText('Clear cells have no forecast.')).not.toBeInTheDocument()
  })
})
