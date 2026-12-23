// Departure is a wall clock time at the origin, kept as text: `YYYY-MM-DDTHH:MM`. Nothing here
// converts between time zones.

/** The forecast ends this many days out, so later days cannot be planned. */
export const FORECAST_DAYS = 16
const TIME_STEP_MINUTES = 30

const pad = (n: number) => String(n).padStart(2, '0')

export const toDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** A `YYYY-MM-DD` day as a date at noon, safe from clock changes. */
export function fromDay(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date, 12)
}

export function addDays(day: string, days: number): string {
  const date = fromDay(day)
  date.setDate(date.getDate() + days)
  return toDay(date)
}

/** The same day in another month, or that month's last day when it is shorter. */
export function addMonths(day: string, months: number): string {
  const date = fromDay(day)
  const wanted = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(wanted, last))
  return toDay(date)
}

/** The weeks of the month holding `day`, Sunday first, with `null` outside the month. */
export function monthWeeks(day: string): (string | null)[][] {
  const first = fromDay(day)
  first.setDate(1)
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const cells: (string | null)[] = Array.from({ length: first.getDay() }, () => null)
  for (let date = 1; date <= length; date++) {
    cells.push(toDay(new Date(first.getFullYear(), first.getMonth(), date, 12)))
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}

/** Every half hour of a day as `HH:MM`, plus `current` when it falls between two. */
export function timeOptions(current: string): string[] {
  const times = Array.from({ length: (24 * 60) / TIME_STEP_MINUTES }, (_, i) => {
    const minutes = i * TIME_STEP_MINUTES
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
  })
  if (current && !times.includes(current)) times.push(current)
  return times.sort()
}

/** `13:30` as `1:30 PM`. */
export function formatTime(time: string): string {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`
}
