import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addDays, fromDay, toDay } from '@/lib/calendar'
import type { ReactElement } from 'react'

/** Renders with a fresh query client that does not retry, so a failure shows at once. */
export function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const wrap = (children: ReactElement) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const result = render(wrap(ui))
  return { ...result, rerender: (next: ReactElement) => result.rerender(wrap(next)) }
}

/** Tomorrow as the form writes it, so the picker tests do not go stale. */
export const tomorrow = () => addDays(toDay(new Date()), 1)

/** Picks a departure in the calendar and the time list, as a driver would. */
export async function pickDeparture(day: string, time: string) {
  const name = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(fromDay(day))
  await userEvent.click(screen.getByRole('button', { name: /^Departure date/ }))
  await userEvent.click(await screen.findByRole('button', { name }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Departure time' }))
  await userEvent.click(await screen.findByRole('option', { name: time }))
}
