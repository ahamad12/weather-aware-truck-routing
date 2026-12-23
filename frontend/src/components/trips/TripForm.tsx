import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Endpoint } from '@/components/app/Endpoint'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { DepartureField } from '@/components/trips/DepartureField'
import { PlaceCombobox } from '@/components/trips/PlaceCombobox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CHECKPOINT_DISTANCES,
  DEFAULT_CHECKPOINT_DISTANCE,
  MAX_LOAD_LB,
  OVER_LIMIT_NOTE_FROM_LB,
  buildRequest,
  errorsFromApi,
  nextWholeHour,
  type FormErrors,
  type TripFormValues,
} from '@/lib/tripForm'
import type { ApiRequestError } from '@/services/api/apiClient'
import type { TripRequest } from '@/types/trips'

type Props = {
  onSubmit: (request: TripRequest) => void
  pending: boolean
  /** The last failed attempt. Messages about a field show beside it. */
  apiError: ApiRequestError | null
  /** What to start with, such as the values of a trip being edited */
  initial?: TripFormValues
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

export function TripForm({ onSubmit, pending, apiError, initial }: Props) {
  const [values, setValues] = useState<TripFormValues>(
    () =>
      initial ?? {
        origin: null,
        destination: null,
        departure: nextWholeHour(new Date()),
        load: '',
        interval: DEFAULT_CHECKPOINT_DISTANCE,
      },
  )
  const [clientErrors, setClientErrors] = useState<FormErrors>({})
  // A message about a field goes away when the driver changes that field.
  const [seenApiError, setSeenApiError] = useState(apiError)
  const [apiErrors, setApiErrors] = useState<FormErrors>(() => errorsFromApi(apiError?.fields))
  if (apiError !== seenApiError) {
    setSeenApiError(apiError)
    setApiErrors(errorsFromApi(apiError?.fields))
  }

  const errors: FormErrors = { ...apiErrors, ...clientErrors }

  const change = <K extends keyof TripFormValues>(field: K, value: TripFormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }))
    const without = (current: FormErrors) => {
      const { [field]: _removed, ...rest } = current
      return rest
    }
    setClientErrors(without)
    setApiErrors(without)
  }

  const load = Number(values.load)
  const overLimit =
    values.load.trim() !== '' && load >= OVER_LIMIT_NOTE_FROM_LB && load <= MAX_LOAD_LB

  return (
    <form
      noValidate
      className="grid gap-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        const result = buildRequest(values)
        if ('errors' in result) {
          setClientErrors(result.errors)
          return
        }
        setClientErrors({})
        onSubmit(result.request)
      }}
    >
      <fieldset disabled={pending} className="grid gap-4 p-0">
        <PlaceCombobox
          label="Origin"
          marker={<Endpoint letter="A" />}
          placeholder="Chicago, Illinois"
          value={values.origin}
          onChange={(place) => change('origin', place)}
          error={errors.origin}
          disabled={pending}
        />
        <PlaceCombobox
          label="Destination"
          marker={<Endpoint letter="B" />}
          placeholder="Denver, Colorado"
          value={values.destination}
          onChange={(place) => change('destination', place)}
          error={errors.destination}
          disabled={pending}
        />

        <DepartureField
          value={values.departure}
          onChange={(departure) => change('departure', departure)}
          error={errors.departure}
          disabled={pending}
        />

        <div className="grid gap-1.5">
          <Label htmlFor="load">Load weight (lb)</Label>
          <Input
            id="load"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_LOAD_LB}
            placeholder="35000"
            value={values.load}
            onChange={(event) => change('load', event.target.value)}
            aria-invalid={errors.load ? true : undefined}
            aria-describedby={errors.load ? 'load-error' : undefined}
          />
          <FieldError id="load-error" message={errors.load} />
          {overLimit && (
            <p className="text-sm text-muted-foreground">
              With the empty truck (assumed 35,000 lb) this is over 80,000 lb in total. Planning
              still works.
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <span id="interval-label" className="text-sm leading-none font-medium">
            Miles between checkpoints
          </span>
          <SegmentedControl
            aria-labelledby="interval-label"
            aria-describedby="interval-help"
            options={CHECKPOINT_DISTANCES.map((miles) => ({
              value: String(miles),
              label: `${miles} mi`,
              name: `${miles} miles`,
            }))}
            value={String(values.interval)}
            onChange={(next) => {
              const miles = CHECKPOINT_DISTANCES.find((option) => String(option) === next)
              if (miles !== undefined) change('interval', miles)
            }}
          />
          <p id="interval-help" className="text-xs text-muted-foreground">
            The forecast is checked this often along each route.
          </p>
          <FieldError id="interval-error" message={errors.interval} />
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending && <Loader2 aria-hidden className="motion-safe:animate-spin" />}
        {pending ? 'Planning…' : 'Plan routes'}
      </Button>
      {pending && (
        <output className="block text-sm text-muted-foreground">
          Finding routes and checking the forecast. Long trips take up to a minute.
        </output>
      )}
    </form>
  )
}
