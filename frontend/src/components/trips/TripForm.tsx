export function TripForm() {
  return (
    <form className="trip-form" onSubmit={(event) => event.preventDefault()}>
      <label>
        Origin
        <input name="origin" placeholder="Chicago, IL" required />
      </label>
      <label>
        Destination
        <input name="destination" placeholder="Denver, CO" required />
      </label>
      <label>
        Departure
        <input name="departure" type="datetime-local" required />
      </label>
      <label>
        Load weight (lb)
        <input name="loadWeight" type="number" min="0" step="500" placeholder="35000" required />
      </label>
      {/* Enabled once the trip planning endpoint exists. */}
      <button type="submit" disabled>
        Plan routes
      </button>
    </form>
  )
}
