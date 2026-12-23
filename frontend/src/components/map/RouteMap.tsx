import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Maximize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CellReadout } from '@/components/map/CellReadout'
import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { addHeatmapLayer, type HeatmapLayer } from '@/components/map/heatmapLayer'
import { MapNotice } from '@/components/map/MapNotice'
import { Button } from '@/components/ui/button'
import {
  BASEMAP_STYLE_URL,
  PLAIN_STYLE,
  FIT_MAX_ZOOM,
  LAYERS,
  MAP_COLORS,
  SOURCES,
  US_BOUNDS,
} from '@/constants/map'
import { navyBasemap } from '@/lib/basemap'
import { cellAtPlace } from '@/lib/heatmap'
import {
  checkpointPoints,
  endpointPoints,
  riskSegments,
  routeLines,
  tripBounds,
} from '@/lib/mapData'
import { fitPadding, mapInsets, NO_INSETS, type Panels } from '@/lib/mapInsets'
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
  /** A route being pointed at in the list, drawn brighter. */
  previewRouteId?: number
  /** What floats over the map, so nothing is shown behind it. */
  panels?: Panels
}

type SourceData = Parameters<GeoJSONSource['setData']>[0]

type OpenPopup = { container: HTMLElement; checkpoint: Checkpoint; route: number }

const CHECKPOINT_LAYERS = [LAYERS.checkpoints, LAYERS.otherCheckpoints]

// Open-Meteo's licence (CC BY 4.0) asks to be credited; the base map credits itself.
const DATA_CREDITS = [
  '<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>',
  '<a href="https://www.tomtom.com/" target="_blank" rel="noreferrer">TomTom</a>',
]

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
    'flex size-7 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background shadow-float'
  return element
}

/** How much of the map the panels cover right now. */
function covered(container: HTMLElement, panels: Panels | undefined) {
  if (!panels) return NO_INSETS
  return mapInsets(
    container.getBoundingClientRect(),
    panels.side.current?.getBoundingClientRect(),
    panels.bottom.current?.getBoundingClientRect(),
  )
}

/** The padding that fits something into the part of the map that can be seen. */
function visiblePadding(container: HTMLElement, panels: Panels | undefined) {
  return fitPadding(covered(container, panels), container.getBoundingClientRect())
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
      id: LAYERS.otherCasing,
      type: 'line',
      source: SOURCES.routes,
      filter: ['==', ['get', 'selected'], false],
      layout: line,
      paint: { 'line-color': MAP_COLORS.casing, 'line-width': 6 },
    },
    firstLabel,
  )
  // The other routes show their risk too, thinner and dimmer than the selected one.
  map.addLayer(
    {
      id: LAYERS.other,
      type: 'line',
      source: SOURCES.segments,
      filter: ['==', ['get', 'selected'], false],
      layout: line,
      paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': 0.65 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.otherCheckpoints,
      type: 'circle',
      source: SOURCES.checkpoints,
      filter: ['==', ['get', 'selected'], false],
      paint: {
        // Smaller when zoomed out, so the dots of a long route stay dots.
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2, 6, 3.5],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': MAP_COLORS.casing,
        'circle-stroke-width': 1,
      },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.casing,
      type: 'line',
      source: SOURCES.segments,
      filter: ['==', ['get', 'selected'], true],
      layout: line,
      paint: { 'line-color': MAP_COLORS.casing, 'line-width': 9 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: LAYERS.risk,
      type: 'line',
      source: SOURCES.segments,
      filter: ['==', ['get', 'selected'], true],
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
      filter: ['==', ['get', 'selected'], true],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3, 6, 6],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': MAP_COLORS.casing,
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
      map = new MapLibreMap({
        container,
        style: BASEMAP_STYLE_URL,
        transformStyle: navyBasemap,
        attributionControl: { customAttribution: DATA_CREDITS },
        bounds: US_BOUNDS,
        fitBoundsOptions: { padding: visiblePadding(container, latest.current.panels) },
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
      // A transform waits for the old style to load, which this one never will.
      map.setStyle(PLAIN_STYLE, { diff: false, transformStyle: undefined })
      setProblem('background')
    })

    map.on('load', () => {
      addRouteLayers(map)

      map.on('click', LAYERS.hit, (event) => {
        // A checkpoint sits on top of its route, and a click on it is not a click on the route.
        if (map.queryRenderedFeatures(event.point, { layers: CHECKPOINT_LAYERS }).length > 0) return
        const routeId = numberProperty(event.features?.[0]?.properties, 'routeId')
        if (routeId !== undefined) latest.current.onSelectRoute(routeId)
      })

      const openCheckpoint = (event: MapLayerMouseEvent) => {
        const properties = event.features?.[0]?.properties
        const index = numberProperty(properties, 'index')
        const routeId = numberProperty(properties, 'routeId')
        const route = latest.current.trip?.routes.find((r) => r.id === routeId)
        const checkpoint = index === undefined ? undefined : route?.checkpoints[index]
        if (!route || !checkpoint) return

        popupRef.current?.remove()
        const content = document.createElement('div')
        const padding = covered(container, latest.current.panels)
        const opened = new Popup({ closeButton: true, offset: 12, padding })
          .setLngLat(event.lngLat)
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
      // Where a dot of another route lies under one of the selected route, only the top one opens.
      map.on('click', LAYERS.checkpoints, openCheckpoint)
      map.on('click', LAYERS.otherCheckpoints, (event) => {
        if (map.queryRenderedFeatures(event.point, { layers: [LAYERS.checkpoints] }).length === 0)
          openCheckpoint(event)
      })

      for (const layer of [LAYERS.hit, ...CHECKPOINT_LAYERS]) {
        map.on('mouseenter', layer, () => {
          map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', layer, () => {
          map.getCanvas().style.cursor = ''
        })
      }
      // Pointing shows the forecast of that square. A tap does the same where there is no pointer.
      const show = (event: { lngLat: { lng: number; lat: number } }) => {
        const current = latest.current.heatmap
        setCell(current ? cellAtPlace(current, event.lngLat.lng, event.lngLat.lat) : -1)
      }
      map.on('mousemove', show)
      map.on('click', show)
      map.on('mouseout', () => setCell(-1))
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
    setData(map, SOURCES.segments, trip ? riskSegments(trip, selectedRouteId) : EMPTY)
    setData(map, SOURCES.checkpoints, trip ? checkpointPoints(trip, selectedRouteId) : EMPTY)

    // Details of a checkpoint on another route no longer apply.
    popupRef.current?.remove()
  }, [ready, trip, selectedRouteId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const pointed: ExpressionSpecification = ['==', ['get', 'routeId'], previewRouteId ?? -1]
    // A teal edge and full strength, keeping the risk colours.
    map.setPaintProperty(LAYERS.otherCasing, 'line-width', ['case', pointed, 10, 6])
    map.setPaintProperty(LAYERS.otherCasing, 'line-color', [
      'case',
      pointed,
      MAP_COLORS.preview,
      MAP_COLORS.casing,
    ])
    map.setPaintProperty(LAYERS.other, 'line-opacity', ['case', pointed, 1, 0.65])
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
