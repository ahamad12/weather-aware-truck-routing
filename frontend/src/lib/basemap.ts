import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { MAP_COLORS } from '@/constants/map'

const BRIGHT_NAMES = /^place_(city|state|country)/

function roadColor(id: string): string {
  // The casing and the gaps in a dashed line take the land colour, so only the road itself shows.
  if (/casing|dashline/.test(id)) return MAP_COLORS.land
  return /motorway_(inner|subtle)/.test(id) ? MAP_COLORS.motorway : MAP_COLORS.road
}

function lineColor(id: string, sourceLayer: string | undefined): string | undefined {
  if (sourceLayer === 'waterway') return MAP_COLORS.water
  if (sourceLayer === 'boundary') return MAP_COLORS.border
  if (sourceLayer === 'transportation' || sourceLayer === 'aeroway') return roadColor(id)
  return undefined
}

/** One layer in our colours. A layer of a kind we do not know is left as it was. */
function recolor(layer: LayerSpecification): LayerSpecification {
  if (layer.type === 'background') {
    return { ...layer, paint: { ...layer.paint, 'background-color': MAP_COLORS.land } }
  }
  if (layer.type === 'fill') {
    const source = layer['source-layer']
    if (!source) return layer
    const color =
      source === 'water'
        ? MAP_COLORS.water
        : source === 'transportation'
          ? MAP_COLORS.land
          : MAP_COLORS.area
    return {
      ...layer,
      paint: { ...layer.paint, 'fill-color': color, 'fill-outline-color': color },
    }
  }
  if (layer.type === 'line') {
    const color = lineColor(layer.id, layer['source-layer'])
    return color ? { ...layer, paint: { ...layer.paint, 'line-color': color } } : layer
  }
  if (layer.type === 'symbol') {
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'text-color': BRIGHT_NAMES.test(layer.id) ? MAP_COLORS.name : MAP_COLORS.smallName,
        'text-halo-color': MAP_COLORS.halo,
      },
    }
  }
  return layer
}

/**
 * Turns the neutral dark base map navy, and moves its labels to the top. In the style as published a
 * label sits under the roads, and our routes go just under the first label.
 */
export function navyBasemap(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification,
): StyleSpecification {
  const layers = next.layers.map(recolor)
  return {
    ...next,
    layers: [
      ...layers.filter((layer) => layer.type !== 'symbol'),
      ...layers.filter((layer) => layer.type === 'symbol'),
    ],
  }
}
