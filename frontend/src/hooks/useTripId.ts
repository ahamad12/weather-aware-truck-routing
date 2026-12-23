import { useCallback, useEffect, useState } from 'react'

const PARAM = 'trip'

const readTripId = () => new URLSearchParams(window.location.search).get(PARAM) || null

/**
 * The id of the trip in the address (`?trip=...`), so a planned trip can be shared and reopened.
 * Planning a trip adds a history entry, so Back returns to the one before.
 */
export function useTripId(): [string | null, (id: string | null) => void] {
  const [tripId, setTripId] = useState(readTripId)

  useEffect(() => {
    const onNavigate = () => setTripId(readTripId())
    window.addEventListener('popstate', onNavigate)
    return () => window.removeEventListener('popstate', onNavigate)
  }, [])

  const navigate = useCallback((id: string | null) => {
    if (id === readTripId()) return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set(PARAM, id)
    else url.searchParams.delete(PARAM)
    window.history.pushState(null, '', url)
    setTripId(id)
  }, [])

  return [tripId, navigate]
}
