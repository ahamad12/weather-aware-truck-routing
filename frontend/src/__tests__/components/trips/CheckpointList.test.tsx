import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CheckpointList } from '@/components/trips/CheckpointList'
import { makeCheckpoint, makeRoute } from '@/__tests__/fixtures/trips'

const ROUTE = makeRoute({
  id: 12,
  rank: 2,
  checkpoints: [
    makeCheckpoint({ mile: 0 }),
    makeCheckpoint({
      mile: 25,
      level: 'moderate',
      snow_level: 'moderate',
      snow_in_per_hr: 0.69,
      gust_mph: 37,
      gust_warning: true,
    }),
    makeCheckpoint({ mile: 50, level: 'no_travel', wind_level: 'no_travel', wind_mph: 60 }),
  ],
})

/** The `<details>` or `<summary>` around an element, failing clearly when there is none. */
function around(element: HTMLElement, tag: 'details' | 'summary'): HTMLElement {
  const found = element.closest(tag)
  if (!found) throw new Error(`No <${tag}> around "${element.textContent}"`)
  return found
}

describe('CheckpointList', () => {
  it('is collapsed, and says which route and how many checkpoints it holds', () => {
    render(<CheckpointList route={ROUTE} />)

    const summary = screen.getByText(/Checkpoints on Route 2/)
    expect(summary).toHaveTextContent('(3)')
    expect(around(summary, 'details')).not.toHaveAttribute('open')
  })

  it('lists every checkpoint with its mile and its level in words', async () => {
    render(<CheckpointList route={ROUTE} />)
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))

    const rows = screen.getAllByText(/^Mile \d+$/).map((mile) => around(mile, 'summary'))
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Mile 0')
    expect(rows[0]).toHaveTextContent('Low')
    expect(rows[1]).toHaveTextContent('Mile 25')
    expect(rows[1]).toHaveTextContent('Moderate')
    expect(rows[2]).toHaveTextContent('Mile 50')
    expect(rows[2]).toHaveTextContent('No Travel')
  })

  it('opens one checkpoint to show the same details as the map popup', async () => {
    render(<CheckpointList route={ROUTE} />)
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))

    await userEvent.click(screen.getByText('Mile 25'))

    const details = around(screen.getByText('Mile 25'), 'details')
    expect(within(details).getByText('Set by snow')).toBeInTheDocument()
    expect(within(details).getByText(/Snow 0.69 in\/hr/)).toBeInTheDocument()
    expect(within(details).getByText(/Gusts reach 37 mph/)).toBeInTheDocument()
  })

  it('shows the heading of a checkpoint once, not again inside its details', async () => {
    render(<CheckpointList route={ROUTE} />)
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))
    await userEvent.click(screen.getByText('Mile 25'))

    expect(screen.getAllByText('Mile 25')).toHaveLength(1)
  })
})
