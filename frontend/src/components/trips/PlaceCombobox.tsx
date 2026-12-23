import { Command as CommandPrimitive } from 'cmdk'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { Button } from '@/components/ui/button'
import { MIN_SEARCH_LENGTH, usePlaceSuggestions } from '@/hooks/usePlaceSuggestions'
import { cn } from '@/lib/utils'
import type { Place } from '@/types/places'

type Props = {
  label: string
  /** A small mark before the label */
  marker?: ReactNode
  /** The picked place, or null while the driver is still typing */
  value: Place | null
  onChange: (place: Place | null) => void
  error?: string
  disabled?: boolean
  placeholder?: string
}

// The same look as the other form inputs (components/ui/input.tsx).
const INPUT_CLASS =
  'h-11 w-full min-w-0 rounded-md bg-secondary px-3 py-1 text-base outline-none placeholder:text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:bg-danger-surface md:h-9 md:text-sm'

/** A text box that suggests places as the driver types. Only a picked suggestion counts (R3). */
export function PlaceCombobox({
  label,
  marker,
  value,
  onChange,
  error,
  disabled,
  placeholder,
}: Props) {
  const id = useId()
  const errorId = `${id}-error`
  const [text, setText] = useState(value?.name ?? '')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const suggestions = usePlaceSuggestions(text, open && !value)
  const searching = text.trim().length >= MIN_SEARCH_LENGTH
  const showList = open && !value && searching

  // cmdk always writes aria-expanded="true" on its input and spreads its own props after ours. It also
  // only names the highlighted item after the first key press, and leaves it named after the list has
  // gone. So the real state is written here, for screen readers.
  useEffect(() => {
    const input = inputRef.current
    const root = input?.closest('[cmdk-root]')
    if (!input || !root) return
    const sync = () => {
      input.setAttribute('aria-expanded', String(showList))
      // With the list closed there are no items, so this also clears a name left from before.
      const item = root.querySelector('[cmdk-item][aria-selected="true"]')
      if (item?.id) input.setAttribute('aria-activedescendant', item.id)
      else input.removeAttribute('aria-activedescendant')
    }
    sync()
    // cmdk marks the highlighted item after this effect has run, so keep in step with it.
    const observer = new MutationObserver(sync)
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      // Only the highlight, never the attributes written here, or each write would trigger the next.
      attributeFilter: ['aria-selected'],
    })
    return () => observer.disconnect()
  }, [showList])

  const announcement = !showList
    ? ''
    : suggestions.isError
      ? 'Place search failed'
      : !suggestions.data || suggestions.waiting || suggestions.isFetching
        ? 'Searching'
        : suggestions.data.length === 0
          ? 'No matches'
          : `${suggestions.data.length} ${suggestions.data.length === 1 ? 'suggestion' : 'suggestions'}`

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
      <span aria-hidden className="flex items-center gap-2 text-sm leading-none font-medium">
        {marker}
        {label}
      </span>
      <Command
        label={label}
        shouldFilter={false}
        className="relative overflow-visible bg-transparent p-0"
      >
        <CommandPrimitive.Input
          ref={inputRef}
          value={text}
          onValueChange={(next) => {
            setText(next)
            setOpen(true)
            // Typing over a picked place un-picks it.
            if (value) onChange(null)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            // Escape closes the suggestions and keeps what was typed.
            if (event.key === 'Escape' && showList) {
              event.preventDefault()
              setOpen(false)
            }
          }}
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
            className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 absolute inset-x-0 top-full z-20 mt-1 max-h-52 rounded-lg bg-secondary p-1 text-foreground shadow-float"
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
      {/* Read out as the list changes. Not role=status, so a page has one status message at a time. */}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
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
