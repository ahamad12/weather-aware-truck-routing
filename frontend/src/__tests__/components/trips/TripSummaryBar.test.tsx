import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TripSummaryBar } from '@/components/trips/TripSummaryBar'
import { makeTrip } from '@/__tests__/fixtures/trips'

describe('TripSummaryBar', () => {
  it("shows the trip on one line: places, departure in the origin's zone, load and spacing", () => {
    render(
      <TripSummaryBar trip={makeTrip({ load_lb: 35000, interval_miles: 25 })} onEdit={() => {}} />,
    )

    const bar = screen.getByRole('region', { name: 'Planned trip' })
    expect(bar).toHaveTextContent('Denver, Colorado')
    expect(bar).toHaveTextContent('Chicago, Illinois')
    expect(bar).toHaveTextContent('Thu, Dec 24, 6:00 AM MST')
    expect(bar).toHaveTextContent('35,000 lb')
    expect(bar).toHaveTextContent('checkpoints every 25 mi')
  })

  it('opens the form again with Edit', async () => {
    const onEdit = vi.fn<() => void>()
    render(<TripSummaryBar trip={makeTrip()} onEdit={onEdit} />)

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(onEdit).toHaveBeenCalledOnce()
  })
})
