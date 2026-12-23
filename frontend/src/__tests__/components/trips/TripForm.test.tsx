import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TripForm } from '@/components/trips/TripForm'
import { ApiRequestError } from '@/services/api/apiClient'
import { searchPlaces } from '@/services/places/placesService'
import type { Place } from '@/types/places'
import type { TripRequest } from '@/types/trips'
import { pickDeparture, renderWithClient, tomorrow } from '@/__tests__/testUtils'

vi.mock('@/services/places/placesService')

const DENVER: Place = { name: 'Denver, Colorado', lat: 39.74, lon: -104.98 }
const CHICAGO: Place = { name: 'Chicago, Illinois', lat: 41.88, lon: -87.63 }

beforeEach(() => {
  vi.mocked(searchPlaces).mockReset()
  vi.mocked(searchPlaces).mockImplementation((q) =>
    Promise.resolve(q.startsWith('den') ? [DENVER] : [CHICAGO]),
  )
})

async function pick(label: string, typed: string, name: string) {
  await userEvent.type(screen.getByLabelText(label), typed)
  await userEvent.click(await screen.findByRole('option', { name }))
}

async function fillIn(load = '35000') {
  await pick('Origin', 'den', 'Denver, Colorado')
  await pick('Destination', 'chi', 'Chicago, Illinois')
  await pickDeparture(tomorrow(), '6:00 AM')
  await userEvent.type(screen.getByLabelText('Load weight (lb)'), load)
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Plan routes' }))

describe('TripForm', () => {
  it('asks for every trip input', () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )

    expect(screen.getByLabelText('Origin')).toBeInTheDocument()
    expect(screen.getByLabelText('Destination')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Departure (origin local time)' })).toBeInTheDocument()
    expect(screen.getByLabelText('Load weight (lb)')).toBeInTheDocument()
  })

  it('preselects 25 miles between checkpoints, with 10 and 50 to choose', () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )

    const group = screen.getByRole('group', { name: 'Miles between checkpoints' })
    expect(within(group).getByRole('button', { name: '25 miles' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(group).getByRole('button', { name: '10 miles' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(within(group).getByRole('button', { name: '50 miles' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('always keeps one distance chosen, even when the chosen one is pressed again', async () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: '25 miles' }))
    expect(screen.getByRole('button', { name: '25 miles' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: '10 miles' }))
    expect(screen.getByRole('button', { name: '10 miles' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '25 miles' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('starts the departure at the next whole hour', () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )

    expect(screen.getByRole('button', { name: /^Departure date: \w+day, / })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Departure time' })).toHaveTextContent(
      /^\d{1,2}:00 [AP]M$/,
    )
  })

  it('sends the trip as the API expects it', async () => {
    const onSubmit = vi.fn<(request: TripRequest) => void>()
    renderWithClient(<TripForm onSubmit={onSubmit} pending={false} apiError={null} />)
    await fillIn()
    await userEvent.click(screen.getByRole('button', { name: '50 miles' }))

    await submit()

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      origin: DENVER,
      destination: CHICAGO,
      departure_local: `${tomorrow()}T06:00`,
      load_lb: 35000,
      interval_miles: 50,
    })
  })

  it('does not send a trip when a place was typed but not picked', async () => {
    const onSubmit = vi.fn<(request: TripRequest) => void>()
    renderWithClient(<TripForm onSubmit={onSubmit} pending={false} apiError={null} />)
    await userEvent.type(screen.getByLabelText('Origin'), 'Denver')

    await submit()

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getAllByText('Pick a place from the suggestions.')).toHaveLength(2)
  })

  it('names every problem beside its field', async () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
        initial={{ origin: null, destination: null, departure: '', load: '', interval: 25 }}
      />,
    )

    await submit()

    expect(screen.getByText('Choose a departure date and time.')).toBeInTheDocument()
    expect(screen.getByText(/Enter a whole number of pounds/)).toBeInTheDocument()
    expect(screen.getByLabelText('Load weight (lb)')).toBeInvalid()
  })

  it('clears a problem once its field is changed', async () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )
    await submit()
    expect(screen.getByText(/Enter a whole number of pounds/)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Load weight (lb)'), '5')

    expect(screen.queryByText(/Enter a whole number of pounds/)).not.toBeInTheDocument()
  })

  it.each(['45001', '80000'])(
    'a load of %s shows the note about the 80,000 lb total',
    async (load) => {
      renderWithClient(
        <TripForm
          onSubmit={vi.fn<(request: TripRequest) => void>()}
          pending={false}
          apiError={null}
        />,
      )

      await userEvent.type(screen.getByLabelText('Load weight (lb)'), load)

      expect(screen.getByText(/over 80,000 lb in total/)).toBeInTheDocument()
    },
  )

  it.each(['0', '45000'])('a load of %s shows no such note', async (load) => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )

    await userEvent.type(screen.getByLabelText('Load weight (lb)'), load)

    expect(screen.queryByText(/over 80,000 lb in total/)).not.toBeInTheDocument()
  })

  it('still sends a load that makes the truck heavier than 80,000 lb in total', async () => {
    const onSubmit = vi.fn<(request: TripRequest) => void>()
    renderWithClient(<TripForm onSubmit={onSubmit} pending={false} apiError={null} />)
    await fillIn('80000')

    await submit()

    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('locks the form and says what is happening while a trip is planned', async () => {
    renderWithClient(
      <TripForm onSubmit={vi.fn<(request: TripRequest) => void>()} pending apiError={null} />,
    )

    expect(screen.getByRole('status')).toHaveTextContent(/Finding routes and checking the forecast/)
    expect(screen.getByRole('button', { name: 'Planning…' })).toBeDisabled()
    expect(screen.getByLabelText('Load weight (lb)')).toBeDisabled()
    expect(screen.getByLabelText('Origin')).toBeDisabled()
  })

  it("shows the API's messages beside the fields they are about", () => {
    const error = new ApiRequestError(400, {
      code: 'invalid_input',
      message: 'Some input is missing or invalid.',
      fields: {
        departure_local: 'Pick a time that has not passed.',
        'origin.lat': 'Ensure this value is greater than or equal to 24.',
      },
    })
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={error}
      />,
    )

    expect(screen.getByText('Pick a time that has not passed.')).toBeInTheDocument()
    expect(
      screen.getByText('Ensure this value is greater than or equal to 24.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Departure date/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('keeps what was typed after a failure', async () => {
    const { rerender } = renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
      />,
    )
    await fillIn()
    const failure = new ApiRequestError(503, { code: 'weather_unavailable', message: 'Down.' })

    rerender(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={failure}
      />,
    )

    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, Colorado')
    expect(screen.getByLabelText('Destination')).toHaveValue('Chicago, Illinois')
    expect(screen.getByLabelText('Load weight (lb)')).toHaveValue(35000)
  })
})

describe('TripForm starting values', () => {
  it('can start from an earlier trip, so Edit begins with what was planned', () => {
    renderWithClient(
      <TripForm
        onSubmit={vi.fn<(request: TripRequest) => void>()}
        pending={false}
        apiError={null}
        initial={{
          origin: DENVER,
          destination: CHICAGO,
          departure: '2026-12-24T06:00',
          load: '22000',
          interval: 50,
        }}
      />,
    )

    expect(screen.getByLabelText('Origin')).toHaveValue('Denver, Colorado')
    expect(screen.getByLabelText('Destination')).toHaveValue('Chicago, Illinois')
    expect(screen.getByRole('button', { name: /December 24/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Departure time' })).toHaveTextContent('6:00 AM')
    expect(screen.getByLabelText('Load weight (lb)')).toHaveValue(22000)
    expect(screen.getByRole('button', { name: '50 miles' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('can send an unchanged earlier trip as it is', async () => {
    const onSubmit = vi.fn<(request: TripRequest) => void>()
    renderWithClient(
      <TripForm
        onSubmit={onSubmit}
        pending={false}
        apiError={null}
        initial={{
          origin: DENVER,
          destination: CHICAGO,
          departure: '2026-12-24T06:00',
          load: '22000',
          interval: 50,
        }}
      />,
    )

    await submit()

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      origin: DENVER,
      destination: CHICAGO,
      departure_local: '2026-12-24T06:00',
      load_lb: 22000,
      interval_miles: 50,
    })
  })
})
