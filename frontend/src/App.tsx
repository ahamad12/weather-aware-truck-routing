import { useQuery } from '@tanstack/react-query'
import { apiGet } from './api/client'
import { RouteMap } from './features/route-map/RouteMap'
import { TripForm } from './features/trip-form/TripForm'

export default function App() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet<{ status: string }>('/health/'),
  })

  return (
    <main className="layout">
      <aside className="sidebar">
        <h1>Weather-Aware Truck Routing</h1>
        <TripForm />
        <p className="status">
          API: {health.isPending ? 'checking…' : health.isError ? 'unreachable' : 'connected'}
        </p>
      </aside>
      <RouteMap />
    </main>
  )
}
