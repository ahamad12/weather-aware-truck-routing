import { RouteMap } from '@/components/map/RouteMap'
import { TripForm } from '@/components/trips/TripForm'
import { useApiHealth } from '@/hooks'

export default function App() {
  const health = useApiHealth()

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
