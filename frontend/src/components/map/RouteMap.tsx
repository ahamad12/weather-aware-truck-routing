import { Marker, Popup, type LngLat, type Map as MapLibreMap } from 'maplibre-gl'
import { Maximize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CellReadout } from '@/components/map/CellReadout'
import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { createMap } from '@/components/map/createMap'
import { addHeatmapLayer, type HeatmapLayer } from '@/components/map/heatmapLayer'
import { addMapEvents } from '@/components/map/mapEvents'
import { MapNotice } from '@/components/map/MapNotice'
import { addRouteLayers, highlightRoute, showRoutes } from '@/components/map/routeLayers'
import { Button } from '@/components/ui/button'
import { FIT_MAX_ZOOM } from '@/constants/map'
import { cellAtPlace } from '@/lib/heatmap'
import { endpointPoints, tripBounds } from '@/lib/mapData'
import { coveredBy, visiblePadding, type Panels } from '@/lib/mapInsets'
import type { TimeStore } from '@/lib/timeStore'
import type { Heatmap, HeatmapMode } from '@/types/heatmap'
import type { Checkpoint, Trip } from '@/types/trips'

type Props = {
  trip?: Trip
  selectedRouteId?: number
  onSelectRoute: (routeId: number) => void
  heatmap?: Heatmap
  heatmapMode?: HeatmapMode
  /** The slider's time. The map follows it without React rendering again. */
  heatmapTime?: TimeStore
  /** A route being pointed at in the list, drawn brighter. */
  previewRouteId?: number
  /** What floats over the map, so nothing is shown behind it. */
  panels?: Panels
}

type OpenPopup = { container: HTMLElement; checkpoint: Checkpoint; route: number }

function endpointMarker(letter: string): HTMLElement {
  const element = document.createElement('div')
  element.textContent = letter
  element.className =
    'flex size-7 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background shadow-float'
  return element
}

/** The map with its routes and heatmap. Retry after a failed background builds it all again. */
export function RouteMap(props: Props) {
  const [attempt, setAttempt] = useState(0)
  return <MapView key={attempt} {...props} onRetry={() => setAttempt((n) => n + 1)} />
}

function MapView({
  trip,
  selectedRouteId,
  onSelectRoute,
  heatmap,
  heatmapMode = 'risk',
  heatmapTime,
  previewRouteId,
  panels,
  onRetry,
}: Props & { onRetry: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [ready, setReady] = useState(false)
  const [popup, setPopup] = useState<OpenPopup | null>(null)
  const [cell, setCell] = useState(-1)
  const popupRef = useRef<Popup | null>(null)
  const fittedTripId = useRef<string | null>(null)
  const markersRef = useRef<Marker[]>([])
  const heatmapRef = useRef<HeatmapLayer | null>(null)
  const [problem, setProblem] = useState<'background' | 'unsupported' | null>(null)

  // The map handlers outlive a render, so they read the newest values from here.
  const latest = useRef({ trip, selectedRouteId, onSelectRoute, panels, heatmap })
  useEffect(() => {
    latest.current = { trip, selectedRouteId, onSelectRoute, panels, heatmap }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let map: MapLibreMap
    try {
      map = createMap(container, visiblePadding(container, latest.current.panels), () =>
        setProblem('background'),
      )
    } catch {
      // Without WebGL there is no map, but the routes and their risk are still listed. Only trying
      // to build the map tells us that, so this has to be set from the effect.
      // oxlint-disable-next-line react/set-state-in-effect
      setProblem('unsupported')
      return
    }
    mapRef.current = map

    const openCheckpoint = (routeId: number, index: number, at: LngLat) => {
      const route = latest.current.trip?.routes.find((r) => r.id === routeId)
      const checkpoint = route?.checkpoints[index]
      if (!route || !checkpoint) return

      popupRef.current?.remove()
      const content = document.createElement('div')
      const padding = coveredBy(container, latest.current.panels)
      const opened = new Popup({ closeButton: true, offset: 12, padding })
        .setLngLat(at)
        .setDOMContent(content)
        .addTo(map)
      opened.on('close', () => {
        if (popupRef.current === opened) {
          popupRef.current = null
          setPopup(null)
        }
      })
      popupRef.current = opened
      setPopup({ container: content, checkpoint, route: route.rank })
    }

    map.on('load', () => {
      addRouteLayers(map)
      addMapEvents(map, {
        onRoute: (routeId) => latest.current.onSelectRoute(routeId),
        onCheckpoint: openCheckpoint,
        onPoint: (at) => {
          const current = latest.current.heatmap
          setCell(at && current ? cellAtPlace(current, at.lng, at.lat) : -1)
        },
      })
      setReady(true)
    })

    return () => {
      popupRef.current?.remove()
      popupRef.current = null
      mapRef.current = null
      setReady(false)
      map.remove()
    }
  }, [])

  // Show the trip: new data goes into the existing sources, the map is never rebuilt.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    showRoutes(map, trip, selectedRouteId)
    // Details of a checkpoint on another route no longer apply.
    popupRef.current?.remove()
  }, [ready, trip, selectedRouteId])

  useEffect(() => {
    const map = mapRef.current
    if (map && ready) highlightRoute(map, previewRouteId)
  }, [ready, previewRouteId])

  /** Brings the whole trip back into view after zooming or panning. */
  const showTrip = () => {
    const map = mapRef.current
    const container = containerRef.current
    if (!map || !container || !trip) return
    map.fitBounds(tripBounds(trip), {
      padding: visiblePadding(container, panels),
      maxZoom: FIT_MAX_ZOOM,
    })
  }

  // Fit the view and place the ends once per trip, not every time a route is selected.
  const tripId = trip?.id
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    for (const marker of markersRef.current) marker.remove()
    markersRef.current = []
    const current = latest.current.trip
    if (!current || current.id !== tripId) return

    const { origin, destination } = endpointPoints(current)
    markersRef.current = [
      new Marker({ element: endpointMarker('A') }).setLngLat(origin).addTo(map),
      new Marker({ element: endpointMarker('B') }).setLngLat(destination).addTo(map),
    ]
    if (fittedTripId.current !== current.id) {
      fittedTripId.current = current.id
      const padding = containerRef.current
        ? visiblePadding(containerRef.current, latest.current.panels)
        : undefined
      map.fitBounds(tripBounds(current), { padding, maxZoom: FIT_MAX_ZOOM })
    }
  }, [ready, tripId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !heatmap) return
    heatmapRef.current = addHeatmapLayer(map, heatmap)
    return () => {
      // When the whole map is going away, it takes its layers with it.
      if (mapRef.current === map) heatmapRef.current?.remove()
      heatmapRef.current = null
    }
  }, [ready, heatmap])

  useEffect(() => {
    if (!ready || !heatmap) return
    const paint = () => heatmapRef.current?.paint(heatmapMode, heatmapTime?.get() ?? 0)
    paint()
    return heatmapTime?.subscribe(paint)
  }, [ready, heatmap, heatmapMode, heatmapTime])

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      {problem === 'background' && (
        <MapNotice onRetry={onRetry}>
          The background map could not load. Routes and weather are drawn without it.
        </MapNotice>
      )}
      {problem === 'unsupported' && (
        <MapNotice>
          The map cannot be shown in this browser. Routes, risk and checkpoints are still listed.
        </MapNotice>
      )}
      {trip && problem !== 'unsupported' && (
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Show the whole trip"
          title="Show the whole trip"
          onClick={showTrip}
          className="absolute top-28 right-2.5 bg-card shadow-float"
        >
          <Maximize aria-hidden />
        </Button>
      )}
      {problem !== 'unsupported' &&
        !popup &&
        heatmap &&
        heatmapTime &&
        cell >= 0 &&
        cell < heatmap.cells.length && (
          <CellReadout
            heatmap={heatmap}
            cell={cell}
            time={heatmapTime}
            timeZone={trip?.origin_time_zone}
          />
        )}
      {popup &&
        createPortal(
          <CheckpointPopup checkpoint={popup.checkpoint} route={popup.route} />,
          popup.container,
        )}
    </div>
  )
}
