import { RouteMap } from '@/components/map/RouteMap'
import { TripForm } from '@/components/trips/TripForm'
import { useApiHealth } from '@/hooks'

export default function App() {
  const health = useApiHealth()

  return (
    <main className="flex flex-col md:grid md:h-dvh md:grid-cols-[380px_1fr]">
      <aside className="border-slate-200 bg-slate-50 p-5 text-slate-900 md:overflow-y-auto md:border-r">
        <h1 className="mb-5 text-lg font-bold">Weather-Aware Truck Routing</h1>
        <TripForm />
        <p className="mt-4 text-xs text-slate-500">
          API: {health.isPending ? 'checking…' : health.isError ? 'unreachable' : 'connected'}
        </p>
      </aside>
      {/* On phones the map sits above the form. */}
      <div className="order-first h-[50dvh] md:order-none md:h-full md:min-h-0">
        <RouteMap />
      </div>
    </main>
  )
}
