import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaceCombobox } from '@/components/trips/PlaceCombobox'
import { AppProviders } from '@/providers/AppProviders'
import { ApiRequestError } from '@/services/api/apiClient'
import { searchPlaces } from '@/services/places/placesService'
import type { Place } from '@/types/places'
import { renderWithClient } from '@/__tests__/testUtils'

vi.mock('@/services/places/placesService')

const DENVER: Place = { name: 'Denver, Colorado', lat: 39.74, lon: -104.98 }
const DENVER_NC: Place = { name: 'Denver, North Carolina', lat: 35.5, lon: -81.0 }

function Harness({
  onChange = () => {},
  error,
}: {
  onChange?: (p: Place | null) => void
  error?: string
}) {
  const [value, setValue] = useState<Place | null>(null)
  return (
    <PlaceCombobox
      label="Origin"
      value={value}
      error={error}
      onChange={(place) => {
        setValue(place)
        onChange(place)
      }}
    />
  )
}

beforeEach(() => {
  vi.mocked(searchPlaces).mockReset()
  vi.mocked(searchPlaces).mockResolvedValue([DENVER, DENVER_NC])
})

describe('PlaceCombobox', () => {
  it('does not search until three characters are typed', async () => {
    renderWithClient(<Harness />)

    await userEvent.type(screen.getByLabelText('Origin'), 'de')
    await new Promise((resolve) => setTimeout(resolve, 400))

    expect(searchPlaces).not.toHaveBeenCalled()
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('shows suggestions after three characters', async () => {
    renderWithClient(<Harness />)

    await userEvent.type(screen.getByLabelText('Origin'), 'den')

    expect(await screen.findByRole('option', { name: 'Denver, Colorado' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Denver, North Carolina' })).toBeInTheDocument()
    expect(searchPlaces).toHaveBeenCalledWith('den')
  })

  it('waits for a pause in typing before searching', async () => {
    renderWithClient(<Harness />)

    await userEvent.type(screen.getByLabelText('Origin'), 'denver')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    expect(searchPlaces).toHaveBeenCalledTimes(1)
    expect(searchPlaces).toHaveBeenCalledWith('denver')
  })

  it('fills the box and hands over the place when one is picked', async () => {
    const onChange = vi.fn<(place: Place | null) => void>()
    renderWithClient(<Harness onChange={onChange} />)

    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await userEvent.click(await screen.findByRole('option', { name: 'Denver, Colorado' }))

    expect(onChange).toHaveBeenLastCalledWith(DENVER)
    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, Colorado')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('picks with the keyboard', async () => {
    const onChange = vi.fn<(place: Place | null) => void>()
    renderWithClient(<Harness onChange={onChange} />)

    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })
    await userEvent.keyboard('{ArrowDown}{Enter}')

    expect(onChange).toHaveBeenLastCalledWith(DENVER_NC)
  })

  it('forgets the pick as soon as the text is changed', async () => {
    const onChange = vi.fn<(place: Place | null) => void>()
    renderWithClient(<Harness onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await userEvent.click(await screen.findByRole('option', { name: 'Denver, Colorado' }))

    await userEvent.type(screen.getByLabelText('Origin'), 'x')

    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('says when nothing matches', async () => {
    vi.mocked(searchPlaces).mockResolvedValue([])
    renderWithClient(<Harness />)

    await userEvent.type(screen.getByLabelText('Origin'), 'zzz')

    expect(await screen.findByText('No matches in the lower 48 states.')).toBeInTheDocument()
  })

  it('names the failure when place search is down, and can try again', async () => {
    vi.mocked(searchPlaces).mockRejectedValueOnce(
      new ApiRequestError(503, { code: 'places_unavailable', message: 'Place search is down.' }),
    )
    renderWithClient(<Harness />)

    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    expect(await screen.findByText(/place search is not working/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('option', { name: 'Denver, Colorado' })).toBeInTheDocument()
  })

  it('says so at once, with the settings the app runs with, instead of retrying unseen', async () => {
    vi.mocked(searchPlaces).mockRejectedValue(
      new ApiRequestError(429, { code: 'too_many_requests', message: 'Too many requests.' }),
    )
    render(
      <AppProviders>
        <Harness />
      </AppProviders>,
    )

    await userEvent.type(screen.getByLabelText('Origin'), 'den')

    expect(await screen.findByText(/place search is not working/i)).toBeInTheDocument()
    expect(searchPlaces).toHaveBeenCalledOnce()
  })

  it('shows a problem beside the box and marks it invalid', () => {
    renderWithClient(<Harness error="Pick a place from the suggestions." />)

    expect(screen.getByText('Pick a place from the suggestions.')).toBeInTheDocument()
    expect(screen.getByLabelText('Origin')).toBeInvalid()
  })

  it('shows nothing wrong when there is no problem', () => {
    renderWithClient(<Harness />)

    expect(screen.getByLabelText('Origin')).toBeValid()
  })

  it('does not search again for the place that was picked', async () => {
    renderWithClient(<Harness />)
    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await userEvent.click(await screen.findByRole('option', { name: 'Denver, Colorado' }))
    await new Promise((resolve) => setTimeout(resolve, 400))

    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(1))
  })
})

describe('PlaceCombobox with a keyboard and a screen reader', () => {
  it('says it is collapsed until suggestions are showing', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')

    expect(input).toHaveAttribute('aria-expanded', 'false')

    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    expect(input).toHaveAttribute('aria-expanded', 'true')
  })

  it('says it is collapsed again once a place is picked', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')

    await userEvent.click(await screen.findByRole('option', { name: 'Denver, Colorado' }))

    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('picks a suggestion with the arrow keys and Enter', async () => {
    const onChange = vi.fn<(p: Place | null) => void>()
    renderWithClient(<Harness onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    await userEvent.keyboard('{ArrowDown}{Enter}')

    expect(onChange).toHaveBeenLastCalledWith(DENVER_NC)
    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, North Carolina')
  })

  it('closes the suggestions with Escape and keeps what was typed', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveValue('den')
    expect(input).toHaveFocus()
  })

  it('opens the suggestions again when typing continues after Escape', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })
    await userEvent.keyboard('{Escape}')

    await userEvent.type(input, 'v')

    expect(await screen.findByRole('option', { name: 'Denver, Colorado' })).toBeInTheDocument()
  })

  it('links the box to its list so a screen reader can follow the highlighted suggestion', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    const list = screen.getByRole('listbox')
    expect(input).toHaveAttribute('aria-controls', list.id)
    await waitFor(() => expect(input).toHaveAttribute('aria-activedescendant'))
    const active = document.getElementById(input.getAttribute('aria-activedescendant') ?? '')
    expect(active).toHaveAccessibleName('Denver, Colorado')
  })

  it('announces how many suggestions there are', async () => {
    renderWithClient(<Harness />)
    await userEvent.type(screen.getByLabelText('Origin'), 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    expect(screen.getByText('2 suggestions')).toHaveAttribute('aria-live', 'polite')
  })
})

describe('PlaceCombobox highlighting', () => {
  it('announces the first suggestion as soon as the list opens', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    await waitFor(() => expect(input).toHaveAttribute('aria-activedescendant'))
    expect(screen.getByRole('option', { name: 'Denver, Colorado' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('moves to the second suggestion on the first arrow key, and back with the up arrow', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: 'Denver, North Carolina' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getByRole('option', { name: 'Denver, Colorado' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('does not point at a suggestion once the list has closed', async () => {
    renderWithClient(<Harness />)
    const input = screen.getByLabelText('Origin')
    await userEvent.type(input, 'den')
    await screen.findByRole('option', { name: 'Denver, Colorado' })

    await userEvent.keyboard('{Escape}')

    expect(input).not.toHaveAttribute('aria-activedescendant')
  })
})
