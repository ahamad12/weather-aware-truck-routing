import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DepartureField } from '@/components/trips/DepartureField'
import { addDays, FORECAST_DAYS, fromDay, toDay } from '@/lib/calendar'

const today = toDay(new Date())
const named = (day: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(
    fromDay(day),
  )

async function open(value: string) {
  const onChange = vi.fn<(value: string) => void>()
  render(<DepartureField value={value} onChange={onChange} />)
  await userEvent.click(screen.getByRole('button', { name: /^Departure date/ }))
  return onChange
}

describe('DepartureField', () => {
  it('moves by day and week with the arrow keys, and picks with Enter', async () => {
    const onChange = await open(`${today}T09:30`)
    const start = await screen.findByRole('button', { name: named(today) })
    start.focus()

    await userEvent.keyboard('{ArrowRight}')
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: named(addDays(today, 1)) })).toHaveFocus(),
    )
    await userEvent.keyboard('{ArrowDown}')
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: named(addDays(today, 8)) })).toHaveFocus(),
    )
    await userEvent.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledExactlyOnceWith(`${addDays(today, 8)}T09:30`)
  })

  it('does not offer a day past the forecast', async () => {
    const last = addDays(today, FORECAST_DAYS)
    await open(`${last}T09:00`)

    expect(await screen.findByRole('button', { name: named(last) })).toBeEnabled()
    const after = screen.queryByRole('button', { name: named(addDays(last, 1)) })
    const nextMonth = screen.getByRole<HTMLButtonElement>('button', { name: 'Next month' })
    // The day after is either greyed out or in a month that cannot be reached.
    const reachable = after ? !after.hasAttribute('disabled') : !nextMonth.disabled
    expect(reachable).toBe(false)
  })
})
