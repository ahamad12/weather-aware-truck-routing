import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { addHeatmapLayer, type HeatmapLayer } from '@/components/map/heatmapLayer'
import { MapNotice } from '@/components/map/MapNotice'
import {
  BASEMAP_STYLE_URL,
  DEFAULT_ZOOM,
  PLAIN_STYLE,
  FIT_MAX_ZOOM,
  FIT_PADDING,
  LAYERS,
  OTHER_ROUTE_COLOR,
  SOURCES,
  US_CENTER,
} from '@/constants/map'
import {
  checkpointPoints,
  endpointPoints,
  routeLines,
  selectedRouteSegments,
  tripBounds,
} from '@/lib/mapData'
import type { TimeStore } from '@/lib/timeStore'
import type { Heatmap, HeatmapMode } from '@/types/heatmap'
import type { Checkpoint, Trip } from '@/types/trips'

setWorkerUrl(workerUrl)

type Props = {
  trip?: Trip
  selectedRouteId?: number
  onSelectRoute: (routeId: number) => void
  heatmap?: Heatmap
  heatmapMode?: HeatmapMode
  /** The slider's time. The map follows it without React rendering again. */
  heatmapTime?: TimeStore
}

type SourceData = Parameters<GeoJSONSource['setData']>[0]

type OpenPopup = { container: HTMLElement; checkpoint: Checkpoint }

const EMPTY: SourceData = { type: 'FeatureCollection', features: [] }

function numberProperty(properties: unknown, key: string): number | undefined {
  if (typeof properties !== 'object' || properties === null) return undefined
  const value: unknown = Object.getOwnPropertyDescriptor(properties, key)?.value
  return typeof value === 'number' ? value : undefined
}

function endpointMarker(letter: string): HTMLElement {
  const element = document.createElement('div')
  element.textContent = letter
  element.className =
    'flex size-7 items-center justify-center rounded-full border-2 border-white bg-brand text-xs font-bold text-white shadow'
  return element
}

/** Adds our sources and layers, all below the base map's place names. */
function addRouteLayers(map: MapLibreMap) {
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
  for (const id of Object.values(SOURCES)) map.addSource(id, { type: 'geojson', data: EMPTY })

  const line = { 'line-cap': 'round', 'line-join': 'round' } as const
  // Wide and invisible, so a thin grey line is easy to click.
  map.addLayer(
    {
      id: LAYERS.hit,
      type: 'line',
      source: SOURCES.routes,
      filter: ['==', ['get', 'selected'], false],
      layout: line,
      paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 18 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.other,
      type: 'line',
      source: SOURCES.routes,
      filter: ['==', ['get', 'selected'], false],
      layout: line,
      paint: { 'line-color': OTHER_ROUTE_COLOR, 'line-width': 3, 'line-opacity': 0.85 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.casing,
      type: 'line',
      source: SOURCES.segments,
      layout: line,
      paint: { 'line-color': '#ffffff', 'line-width': 9 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.risk,
      type: 'line',
      source: SOURCES.segments,
      layout: line,
      paint: { 'line-color': ['get', 'color'], 'line-width': 5 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.checkpoints,
      type: 'circle',
      source: SOURCES.checkpoints,
      paint: {
        'circle-radius': 6,
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    },
    firstLabel,
  )
}

function setData(map: MapLibreMap, id: string, data: SourceData) {
  void map.getSource<GeoJSONSource>(id)?.setData(data)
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
  onRetry,
}: Props & { onRetry: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [ready, setReady] = useState(false)
  const [popup, setPopup] = useState<OpenPopup | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const fittedTripId = useRef<string | null>(null)
  const markersRef = useRef<Marker[]>([])
  const heatmapRef = useRef<HeatmapLayer | null>(null)
  const [problem, setProblem] = useState<'background' | 'unsupported' | null>(null)

  // The map handlers outlive a render, so they read the newest values from here.
  const latest = useRef({ trip, selectedRouteId, onSelectRoute })
  useEffect(() => {
    latest.current = { trip, selectedRouteId, onSelectRoute }
  })

  useEffect(() => {
    if (!containerRef.current) return
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: BASEMAP_STYLE_URL,
        center: US_CENTER,
        zoom: DEFAULT_ZOOM,
      })
    } catch {
      // Without WebGL there is no map, but the routes and their risk are still listed. Only trying
      // to build the map tells us that, so this has to be set from the effect.
      // oxlint-disable-next-line react/set-state-in-effect
      setProblem('unsupported')
      return
    }
    mapRef.current = map
    map.addControl(new NavigationControl(), 'top-right')

    // An error before the style has loaded means the background map cannot be had. The routes and
    // heatmap are then drawn on a plain one. Later errors, such as a single tile, do no harm.
    let styled = false
    map.on('style.load', () => {
      styled = true
    })
    map.on('error', () => {
      if (styled) return
      styled = true
      map.setStyle(PLAIN_STYLE)
      setProblem('background')
    })

    map.on('load', () => {
      addRouteLayers(map)

      map.on('click', LAYERS.hit, (event) => {
        // A checkpoint sits on top of its route, and a click on it is not a click on the route.
        if (map.queryRenderedFeatures(event.point, { layers: [LAYERS.checkpoints] }).length > 0)
          return
        const routeId = numberProperty(event.features?.[0]?.properties, 'routeId')
        if (routeId !== undefined) latest.current.onSelectRoute(routeId)
      })

      map.on('click', LAYERS.checkpoints, (event) => {
        const properties = event.features?.[0]?.properties
        const index = numberProperty(properties, 'index')
        const routeId = numberProperty(properties, 'routeId')
        const route = latest.current.trip?.routes.find((r) => r.id === routeId)
        const checkpoint = index === undefined ? undefined : route?.checkpoints[index]
        if (!checkpoint) return

        popupRef.current?.remove()
        const container = document.createElement('div')
        const opened = new Popup({ closeButton: true, offset: 12 })
          .setLngLat(event.lngLat)
          .setDOMContent(container)
          .addTo(map)
        opened.on('close', () => {
          if (popupRef.current === opened) {
            popupRef.current = null
            setPopup(null)
          }
        })
        popupRef.current = opened
        setPopup({ container, checkpoint })
      })

      for (const layer of [LAYERS.hit, LAYERS.checkpoints]) {
        map.on('mouseenter', layer, () => {
          map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', layer, () => {
          map.getCanvas().style.cursor = ''
        })
      }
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

    setData(map, SOURCES.routes, trip ? routeLines(trip, selectedRouteId) : EMPTY)
    setData(map, SOURCES.segments, trip ? selectedRouteSegments(trip, selectedRouteId) : EMPTY)
    setData(map, SOURCES.checkpoints, trip ? checkpointPoints(trip, selectedRouteId) : EMPTY)

    // Details of a checkpoint on another route no longer apply.
    popupRef.current?.remove()
  }, [ready, trip, selectedRouteId])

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
      map.fitBounds(tripBounds(current), { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM })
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
      {popup && createPortal(<CheckpointPopup checkpoint={popup.checkpoint} />, popup.container)}
    </div>
  )
}
