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

  it('groups the route into stretches at the same level', async () => {
    render(
      <CheckpointList
        route={makeRoute({
          rank: 2,
          checkpoints: [
            makeCheckpoint({ mile: 0 }),
            makeCheckpoint({ mile: 25 }),
            makeCheckpoint({ mile: 50, level: 'high' }),
          ],
        })}
      />,
    )
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))

    expect(around(screen.getByText('Miles 0 to 25'), 'summary')).toHaveTextContent('Low')
    expect(
      around(screen.getByText('Mile 50', { selector: 'span.flex' }), 'summary'),
    ).toHaveTextContent('High')
  })

  it('lists every checkpoint inside its stretch', async () => {
    render(<CheckpointList route={ROUTE} />)
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))

    for (const level of ['Low', 'Moderate', 'No Travel']) {
      expect(screen.getByText(level, { selector: 'summary span' })).toBeInTheDocument()
    }
    // Each mile shows twice here: once as its stretch, once as the checkpoint in it.
    expect(screen.getAllByText('Mile 25')).toHaveLength(2)
  })

  it('opens one checkpoint to show the same details as the map popup', async () => {
    render(<CheckpointList route={ROUTE} />)
    await userEvent.click(screen.getByText(/Checkpoints on Route 2/))
    const [stretch, row] = screen.getAllByText('Mile 25')

    await userEvent.click(stretch!)
    await userEvent.click(row!)

    const details = around(row!, 'details')
    expect(within(details).getByText('Set by snow')).toBeInTheDocument()
    expect(within(details).getByText(/Snow 0.69 in\/hr/)).toBeInTheDocument()
    expect(within(details).getByText(/Gusts reach 37 mph/)).toBeInTheDocument()
    // The mile is already on the row, so it is not repeated as a heading.
    expect(within(details).queryByRole('heading')).not.toBeInTheDocument()
  })
})
