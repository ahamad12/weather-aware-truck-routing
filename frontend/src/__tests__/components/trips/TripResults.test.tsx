import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TripResults } from '@/components/trips/TripResults'
import { makeRoute, makeTrip } from '@/__tests__/fixtures/trips'

function show(trip = makeTrip(), props: Partial<Parameters<typeof TripResults>[0]> = {}) {
  const onSelectRoute = vi.fn<(id: number) => void>()
  render(<TripResults trip={trip} selectedRouteId={11} onSelectRoute={onSelectRoute} {...props} />)
  return onSelectRoute
}

describe('the recommendation', () => {
  it('names the route, its time and distance, and gives the reason', () => {
    show()

    const recommendation = screen.getByRole('region', { name: 'Recommendation' })
    expect(recommendation).toHaveTextContent('Route 1')
    expect(recommendation).toHaveTextContent('14 h 24 min')
    expect(recommendation).toHaveTextContent('1,016 mi')
    expect(recommendation).toHaveTextContent('Lowest weather risk, and no other route is faster.')
  })

  it('names the recommended route even when it is not the first card', () => {
    show(makeTrip({ recommended_route_id: 12 }))

    expect(screen.getByRole('region', { name: 'Recommendation' })).toHaveTextContent('Route 2')
  })

  it('turns into a "Do not drive" warning when no route is safe', () => {
    show(
      makeTrip({
        recommended_route_id: null,
        reason: 'Do not drive: every route crosses No Travel weather.',
      }),
    )

    const warning = screen.getByRole('alert')
    expect(warning).toHaveTextContent('Do not drive')
    expect(warning).toHaveTextContent('every route crosses No Travel weather')
    expect(screen.queryByRole('region', { name: 'Recommendation' })).not.toBeInTheDocument()
  })

  it('still lists the routes, ranked, when none is safe', () => {
    show(makeTrip({ recommended_route_id: null }))

    expect(screen.getAllByRole('button', { name: /^Route \d/ })).toHaveLength(3)
    expect(screen.queryByText('Recommended')).not.toBeInTheDocument()
  })
})

describe('the route cards', () => {
  it('come in rank order, whatever order they arrive in', () => {
    const trip = makeTrip()
    show({ ...trip, routes: [...trip.routes].reverse() })

    const names = screen
      .getAllByRole('button', { name: /^Route \d/ })
      .map((b) => b.getAttribute('aria-label') ?? b.textContent)
    expect(names[0]).toContain('Route 1')
    expect(names[1]).toContain('Route 2')
    expect(names[2]).toContain('Route 3')
  })

  it('mark only the recommended route and the generated one', () => {
    show()

    const cards = screen.getAllByRole('button', { name: /^Route \d/ })
    expect(within(cards[0]!).getByText('Recommended')).toBeInTheDocument()
    expect(within(cards[1]!).getByText('Generated')).toBeInTheDocument()
    expect(within(cards[2]!).queryByText('Generated')).not.toBeInTheDocument()
    expect(screen.getAllByText('Recommended')).toHaveLength(1)
  })

  it('show which route is selected', () => {
    show(makeTrip(), { selectedRouteId: 12 })

    const cards = screen.getAllByRole('button', { name: /^Route \d/ })
    expect(cards.map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
  })

  it('pass the id of the clicked route', async () => {
    const onSelectRoute = show()

    await userEvent.click(screen.getByRole('button', { name: /^Route 3/ }))

    expect(onSelectRoute).toHaveBeenCalledWith(13)
  })

  it('show fewer than three when fewer were found', () => {
    show(
      makeTrip({ routes: [makeRoute({ id: 11, rank: 1 })], notices: ['fewer_than_three_routes'] }),
    )

    expect(screen.getAllByRole('button', { name: /^Route \d/ })).toHaveLength(1)
  })
})

describe('notices', () => {
  it('shows nothing when there are none', () => {
    show()

    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it.each([
    ['fewer_than_three_routes', /fewer than three/i],
    ['over_80000_lb_total', /over 80,000 lb/i],
    ['weather_estimated', /estimates/i],
  ] as const)('explains %s', (notice, text) => {
    show(makeTrip({ notices: [notice] }))

    expect(screen.getByRole('note')).toHaveTextContent(text)
  })

  it('shows one note for each notice', () => {
    show(makeTrip({ notices: ['fewer_than_three_routes', 'weather_estimated'] }))

    expect(screen.getAllByRole('note')).toHaveLength(2)
  })
})

describe('the rest of the panel', () => {
  it('says ETAs assume non-stop driving', () => {
    show()

    expect(screen.getByText('ETAs assume non-stop driving.')).toBeInTheDocument()
  })

  it('is dimmed while a new trip is being planned', () => {
    show(makeTrip(), { dimmed: true })

    expect(screen.getByTestId('trip-results')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('trip-results')).toHaveClass('opacity-50')
  })

  it('is not dimmed otherwise', () => {
    show()

    expect(screen.getByTestId('trip-results')).not.toHaveClass('opacity-50')
  })
})

describe('checkpoints', () => {
  it('lists the checkpoints of the selected route, and follows the selection', () => {
    const trip = makeTrip()
    const { rerender } = render(
      <TripResults trip={trip} selectedRouteId={11} onSelectRoute={() => {}} />,
    )
    expect(screen.getByText(/Checkpoints on Route 1/)).toBeInTheDocument()

    rerender(<TripResults trip={trip} selectedRouteId={12} onSelectRoute={() => {}} />)

    expect(screen.getByText(/Checkpoints on Route 2/)).toBeInTheDocument()
    expect(screen.queryByText(/Checkpoints on Route 1/)).not.toBeInTheDocument()
  })
})
