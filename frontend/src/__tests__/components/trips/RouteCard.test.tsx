import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RouteCard } from '@/components/trips/RouteCard'
import { makeRoute } from '@/__tests__/fixtures/trips'

function show(overrides = {}, props: Partial<Parameters<typeof RouteCard>[0]> = {}) {
  const onSelect = vi.fn<() => void>()
  render(
    <RouteCard
      route={makeRoute({ travel_minutes: 864, distance_miles: 1016, ...overrides })}
      selected={false}
      recommended={false}
      onSelect={onSelect}
      {...props}
    />,
  )
  return onSelect
}

describe('RouteCard', () => {
  it('shows the rank, time and distance', () => {
    show({ rank: 2 })

    const card = screen.getByRole('button', { name: /Route 2/ })
    expect(card).toHaveTextContent('14 h 24 min')
    expect(card).toHaveTextContent('1,016 mi')
  })

  it('is selected when told so, and says so to assistive technology', () => {
    show({}, { selected: true })

    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  })

  it('is not selected otherwise', () => {
    show()

    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false')
  })

  it('selects its route when clicked or when Enter is pressed', async () => {
    const onSelect = show()

    await userEvent.click(screen.getByRole('button'))
    await userEvent.keyboard('{Enter}')

    expect(onSelect).toHaveBeenCalledTimes(2)
  })

  it('labels a recommended route', () => {
    show({}, { recommended: true })

    expect(screen.getByText('Recommended')).toBeInTheDocument()
  })

  it('labels a generated route, and not a provider one', () => {
    show({ source: 'generated' })

    expect(screen.getByText('Generated')).toBeInTheDocument()
  })

  it('has no labels for a plain route', () => {
    show()

    expect(screen.queryByText('Generated')).not.toBeInTheDocument()
    expect(screen.queryByText('Recommended')).not.toBeInTheDocument()
  })

  it('lists miles by level in words next to the bar, only for levels it has', () => {
    show({
      distance_miles: 100,
      miles_by_level: { low: 60, moderate: 25, high: 0, severe: 15, no_travel: 0 },
    })

    const list = screen.getByRole('list', { name: 'Miles by risk level' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Low 60 mi',
      'Moderate 25 mi',
      'Severe 15 mi',
    ])
  })

  it('draws the bar in proportion to the miles, in the risk colours', () => {
    const { container } = render(
      <RouteCard
        route={makeRoute({
          distance_miles: 100,
          miles_by_level: { low: 50, moderate: 0, high: 0, severe: 30, no_travel: 20 },
        })}
        selected={false}
        recommended={false}
        onSelect={() => {}}
      />,
    )

    const segments = [...container.querySelectorAll<HTMLElement>('[data-segment]')]
    expect(segments.map((s) => s.dataset.segment)).toEqual(['low', 'severe', 'no_travel'])
    expect(segments.map((s) => s.style.width)).toEqual(['50%', '30%', '20%'])
    expect(segments[1]).toHaveClass('bg-risk-severe')
    expect(segments[2]).toHaveClass('bg-risk-no-travel')
  })

  it.each([
    [{ severe: 30, no_travel: 12 }, '30 mi of Severe weather and 12 mi of No Travel weather.'],
    [{ severe: 30, no_travel: 0 }, '30 mi of Severe weather, none at No Travel level.'],
    [{ severe: 0, no_travel: 12 }, '12 mi of No Travel weather, none at Severe level.'],
    [{ severe: 0, no_travel: 0 }, 'No Severe or No Travel weather.'],
  ])('says in words where it is Severe or No Travel: %j', (levels, sentence) => {
    show({
      distance_miles: 100,
      miles_by_level: { low: 58, moderate: 0, high: 0, ...levels },
    })

    expect(screen.getByText(sentence)).toBeInTheDocument()
  })

  it('shows the average risk to three decimals, the precision routes are compared at', () => {
    show({ average_risk: 1.4567 })

    expect(screen.getByText('Average risk 1.457 of 5')).toBeInTheDocument()
  })

  it('does not draw an empty bar for a route with no miles', () => {
    const { container } = render(
      <RouteCard
        route={makeRoute({
          distance_miles: 0,
          miles_by_level: { low: 0, moderate: 0, high: 0, severe: 0, no_travel: 0 },
        })}
        selected={false}
        recommended={false}
        onSelect={() => {}}
      />,
    )

    expect(container.querySelectorAll('[data-segment]')).toHaveLength(0)
  })
})
