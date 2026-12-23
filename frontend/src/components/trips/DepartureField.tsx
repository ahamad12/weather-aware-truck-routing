import { Select } from '@base-ui/react/select'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  addDays,
  addMonths,
  FORECAST_DAYS,
  formatTime,
  fromDay,
  monthWeeks,
  timeOptions,
  toDay,
} from '@/lib/calendar'
import { cn } from '@/lib/utils'

type Props = {
  /** `YYYY-MM-DDTHH:MM`, on the origin's clock */
  value: string
  onChange: (value: string) => void
  error?: string
  disabled?: boolean
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

const FIELD =
  'flex h-11 items-center gap-2 rounded-md bg-secondary px-3 text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:bg-danger-surface md:h-9 md:text-sm'

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', options).format(fromDay(day))

function Calendar({ selected, onSelect }: { selected: string; onSelect: (day: string) => void }) {
  const [today] = useState(() => toDay(new Date()))
  // The origin's clock can be a day behind this one.
  const first = addDays(today, -1)
  const last = addDays(today, FORECAST_DAYS)
  const clamp = (day: string) => (day < first ? first : day > last ? last : day)
  // The one day Tab reaches; arrows move it.
  const [focused, setFocused] = useState(() => clamp(selected || today))
  const grid = useRef<HTMLTableElement>(null)

  const move = (day: string) => {
    const next = clamp(day)
    setFocused(next)
    // The day may be in a month that is not on screen yet.
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus()
    })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key]
    if (step === undefined) return
    event.preventDefault()
    move(addDays(focused, step))
  }

  const month = focused.slice(0, 7)

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Previous month"
          disabled={month <= first.slice(0, 7)}
          onClick={() => setFocused(clamp(addMonths(focused, -1)))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <p aria-live="polite" className="font-bold">
          {format(focused, { month: 'long', year: 'numeric' })}
        </p>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Next month"
          disabled={month >= last.slice(0, 7)}
          onClick={() => setFocused(clamp(addMonths(focused, 1)))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <table ref={grid} className="w-full table-fixed text-center">
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" className="py-1 text-xs font-normal text-muted-foreground">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(focused).map((week) => (
            <tr key={week.find(Boolean)}>
              {week.map((day, column) => (
                <td key={day ?? column} className="p-0.5">
                  {day && (
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={day === focused ? 0 : -1}
                      disabled={day < first || day > last}
                      aria-label={format(day, { weekday: 'long', month: 'long', day: 'numeric' })}
                      aria-pressed={day === selected}
                      aria-current={day === today ? 'date' : undefined}
                      onClick={() => onSelect(day)}
                      onKeyDown={onKeyDown}
                      className={cn(
                        'size-9 rounded-md focus-visible:outline-2 focus-visible:outline-ring enabled:hover:bg-accent disabled:text-muted-foreground disabled:opacity-40',
                        day === today && 'font-bold text-primary',
                        day === selected &&
                          'bg-primary font-bold text-primary-foreground enabled:hover:bg-primary-hover',
                      )}
                    >
                      {Number(day.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The departure: a date picked from a calendar and a time picked from a list. */
export function DepartureField({ value, onChange, error, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [day = '', time = ''] = value.split('T')
  const invalid = error ? true : undefined
  const describedBy = error ? 'departure-error' : undefined

  return (
    <fieldset className="min-w-0 p-0">
      <legend className="mb-1.5 text-sm leading-none font-medium">
        Departure (origin local time)
      </legend>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            disabled={disabled}
            aria-label={`Departure date: ${day ? format(day, { weekday: 'long', month: 'long', day: 'numeric' }) : 'none'}`}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={FIELD}
          >
            <CalendarDays aria-hidden className="size-4 text-muted-foreground" />
            <span className="truncate">
              {day ? format(day, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Date'}
            </span>
          </PopoverTrigger>
          <PopoverContent align="start" className="bg-secondary p-3 shadow-float">
            <Calendar
              selected={day}
              onSelect={(picked) => {
                onChange(`${picked}T${time || '08:00'}`)
                setOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>

        <Select.Root
          value={time}
          disabled={disabled}
          onValueChange={(next) => {
            if (next) onChange(`${day || toDay(new Date())}T${next}`)
          }}
        >
          <Select.Trigger
            aria-label="Departure time"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={cn(FIELD, 'min-w-32 justify-between')}
          >
            <Select.Value>{(current: string) => formatTime(current)}</Select.Value>
            <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner className="z-50" sideOffset={4} alignItemWithTrigger={false}>
              <Select.Popup className="max-h-64 min-w-(--anchor-width) overflow-y-auto rounded-lg bg-secondary p-1 text-sm text-foreground shadow-float">
                {timeOptions(time).map((option) => (
                  <Select.Item
                    key={option}
                    value={option}
                    className="flex cursor-default items-center justify-between gap-3 rounded-md px-3 py-2 outline-none data-highlighted:bg-accent"
                  >
                    <Select.ItemText>{formatTime(option)}</Select.ItemText>
                    <Select.ItemIndicator>
                      <Check aria-hidden className="size-4 text-primary" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </div>
      {error && (
        <p id="departure-error" className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  )
}
