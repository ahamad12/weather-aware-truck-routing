import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { LAYERS, MAP_COLORS, SOURCES } from '@/constants/map'
import { checkpointPoints, riskSegments, routeLines } from '@/lib/mapData'
import type { Trip } from '@/types/trips'

type SourceData = Parameters<GeoJSONSource['setData']>[0]

const EMPTY: SourceData = { type: 'FeatureCollection', features: [] }

// How the routes that are not selected look, at rest and while pointed at in the list.
const OTHER_CASING_WIDTH = 6
const OTHER_OPACITY = 0.65
const POINTED_CASING_WIDTH = 10

/** Adds our sources and layers, all below the base map's place names. */
export function addRouteLayers(map: MapLibreMap) {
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
      paint: { 'line-color': MAP_COLORS.casing, 'line-width': OTHER_CASING_WIDTH },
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
      paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': OTHER_OPACITY },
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

/** Draws a trip, or clears the map: new data goes into the existing sources. */
export function showRoutes(
  map: MapLibreMap,
  trip: Trip | undefined,
  selectedRouteId: number | undefined,
) {
  setData(map, SOURCES.routes, trip ? routeLines(trip, selectedRouteId) : EMPTY)
  setData(map, SOURCES.segments, trip ? riskSegments(trip, selectedRouteId) : EMPTY)
  setData(map, SOURCES.checkpoints, trip ? checkpointPoints(trip, selectedRouteId) : EMPTY)
}

/** Gives one unselected route a teal edge and full strength, keeping its risk colours. */
export function highlightRoute(map: MapLibreMap, routeId: number | undefined) {
  const pointed: ExpressionSpecification = ['==', ['get', 'routeId'], routeId ?? -1]
  map.setPaintProperty(LAYERS.otherCasing, 'line-width', [
    'case',
    pointed,
    POINTED_CASING_WIDTH,
    OTHER_CASING_WIDTH,
  ])
  map.setPaintProperty(LAYERS.otherCasing, 'line-color', [
    'case',
    pointed,
    MAP_COLORS.preview,
    MAP_COLORS.casing,
  ])
  map.setPaintProperty(LAYERS.other, 'line-opacity', ['case', pointed, 1, OTHER_OPACITY])
}
