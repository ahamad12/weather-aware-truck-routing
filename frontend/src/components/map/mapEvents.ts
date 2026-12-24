import type { LngLat, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import { LAYERS } from '@/constants/map'

const CHECKPOINT_LAYERS = [LAYERS.checkpoints, LAYERS.otherCheckpoints]

type Handlers = {
  onRoute: (routeId: number) => void
  /** `index` is the checkpoint's place in its route */
  onCheckpoint: (routeId: number, index: number, at: LngLat) => void
  /** Where the pointer is, or null once it has left the map */
  onPoint: (at: LngLat | null) => void
}

function numberProperty(properties: unknown, key: string): number | undefined {
  if (typeof properties !== 'object' || properties === null) return undefined
  const value: unknown = Object.getOwnPropertyDescriptor(properties, key)?.value
  return typeof value === 'number' ? value : undefined
}

/** Turns clicks and pointing on the map into what they mean: a route, a checkpoint or a place. */
export function addMapEvents(map: MapLibreMap, { onRoute, onCheckpoint, onPoint }: Handlers) {
  const isOver = (event: MapLayerMouseEvent, layers: string[]) =>
    map.queryRenderedFeatures(event.point, { layers }).length > 0

  map.on('click', LAYERS.hit, (event) => {
    // A checkpoint sits on top of its route, and a click on it is not a click on the route.
    if (isOver(event, CHECKPOINT_LAYERS)) return
    const routeId = numberProperty(event.features?.[0]?.properties, 'routeId')
    if (routeId !== undefined) onRoute(routeId)
  })

  const openCheckpoint = (event: MapLayerMouseEvent) => {
    const properties = event.features?.[0]?.properties
    const routeId = numberProperty(properties, 'routeId')
    const index = numberProperty(properties, 'index')
    if (routeId !== undefined && index !== undefined) onCheckpoint(routeId, index, event.lngLat)
  }
  map.on('click', LAYERS.checkpoints, openCheckpoint)
  // Where a dot of another route lies under one of the selected route, only the top one opens.
  map.on('click', LAYERS.otherCheckpoints, (event) => {
    if (!isOver(event, [LAYERS.checkpoints])) openCheckpoint(event)
  })

  for (const layer of [LAYERS.hit, ...CHECKPOINT_LAYERS]) {
    map.on('mouseenter', layer, () => {
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', layer, () => {
      map.getCanvas().style.cursor = ''
    })
  }

  // A tap does the same as pointing where there is no pointer.
  map.on('mousemove', (event) => onPoint(event.lngLat))
  map.on('click', (event) => onPoint(event.lngLat))
  map.on('mouseout', () => onPoint(null))
}
