const FIELD = 'grid gap-1.5'
const INPUT = 'min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-2'

export function TripForm() {
  return (
    <form className="grid gap-3.5 text-sm" onSubmit={(event) => event.preventDefault()}>
      <label className={FIELD}>
        Origin
        <input className={INPUT} name="origin" placeholder="Chicago, IL" required />
      </label>
      <label className={FIELD}>
        Destination
        <input className={INPUT} name="destination" placeholder="Denver, CO" required />
      </label>
      <label className={FIELD}>
        Departure
        <input className={INPUT} name="departure" type="datetime-local" required />
      </label>
      <label className={FIELD}>
        Load weight (lb)
        <input
          className={INPUT}
          name="loadWeight"
          type="number"
          min="0"
          max="80000"
          step="500"
          placeholder="35000"
          required
        />
      </label>
      {/* Enabled once the trip planning endpoint exists. */}
      <button
        type="submit"
        disabled
        className="rounded-md bg-brand py-2 text-white disabled:opacity-50"
      >
        Plan routes
      </button>
    </form>
  )
}
