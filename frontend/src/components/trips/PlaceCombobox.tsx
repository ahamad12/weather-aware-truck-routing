import { Command as CommandPrimitive } from 'cmdk'
import { useId, useState } from 'react'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { Button } from '@/components/ui/button'
import { MIN_SEARCH_LENGTH, usePlaceSuggestions } from '@/hooks/usePlaceSuggestions'
import { cn } from '@/lib/utils'
import type { Place } from '@/types/places'

type Props = {
  label: string
  /** The picked place, or null while the driver is still typing */
  value: Place | null
  onChange: (place: Place | null) => void
  error?: string
  disabled?: boolean
  placeholder?: string
}

// The same look as the other form inputs (components/ui/input.tsx).
const INPUT_CLASS =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm'

/** A text box that suggests places as the driver types. Only a picked suggestion counts (R3). */
export function PlaceCombobox({ label, value, onChange, error, disabled, placeholder }: Props) {
  const id = useId()
  const errorId = `${id}-error`
  const [text, setText] = useState(value?.name ?? '')
  const [open, setOpen] = useState(false)

  const suggestions = usePlaceSuggestions(text, open && !value)
  const searching = text.trim().length >= MIN_SEARCH_LENGTH
  const showList = open && !value && searching

  const pick = (place: Place) => {
    setText(place.name)
    onChange(place)
    setOpen(false)
  }

  return (
    <div
      className="grid gap-1.5"
      onBlur={(event) => {
        // Keep the list while focus moves inside it, such as onto Retry.
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      {/* The visible label. The input's accessible name is cmdk's own hidden label, set below. */}
      <span aria-hidden className="text-sm leading-none font-medium">
        {label}
      </span>
      <Command
        label={label}
        shouldFilter={false}
        className="relative overflow-visible bg-transparent p-0"
      >
        <CommandPrimitive.Input
          value={text}
          onValueChange={(next) => {
            setText(next)
            setOpen(true)
            // Typing over a picked place un-picks it.
            if (value) onChange(null)
          }}
          onFocus={() => setOpen(true)}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={INPUT_CLASS}
        />
        {showList && (
          <CommandList
            // Without this the input loses focus on mouse down, and the list closes before the click.
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
          >
            <Suggestions
              places={suggestions.data}
              loading={suggestions.waiting || suggestions.isFetching}
              failed={suggestions.isError}
              onRetry={() => void suggestions.refetch()}
              onPick={pick}
            />
          </CommandList>
        )}
      </Command>
      {error && (
        <p id={errorId} className={cn('text-sm text-destructive')}>
          {error}
        </p>
      )}
    </div>
  )
}

type SuggestionsProps = {
  places: Place[] | undefined
  loading: boolean
  failed: boolean
  onRetry: () => void
  onPick: (place: Place) => void
}

function Suggestions({ places, loading, failed, onRetry, onPick }: SuggestionsProps) {
  if (failed) {
    return (
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
        <span>Place search is not working right now.</span>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }
  if (!places || loading)
    return <p className="px-2 py-1.5 text-sm text-muted-foreground">Searching…</p>
  if (places.length === 0) {
    return (
      <p className="px-2 py-1.5 text-sm text-muted-foreground">
        No matches in the lower 48 states.
      </p>
    )
  }
  return places.map((place) => (
    <CommandItem
      key={`${place.name}|${place.lat}|${place.lon}`}
      value={`${place.name}|${place.lat}|${place.lon}`}
      onSelect={() => onPick(place)}
    >
      {place.name}
    </CommandItem>
  ))
}
