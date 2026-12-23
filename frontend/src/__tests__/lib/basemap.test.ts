import type { StyleSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { MAP_COLORS, PLAIN_STYLE } from '@/constants/map'
import { navyBasemap } from '@/lib/basemap'

// A cut of OpenFreeMap's dark style, in its order: a label sits below the roads.
const dark = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#0c0c0c' } },
    { id: 'water', type: 'fill', source: 'map', 'source-layer': 'water' },
    { id: 'water_name', type: 'symbol', source: 'map', 'source-layer': 'water_name' },
    { id: 'landuse_park', type: 'fill', source: 'map', 'source-layer': 'landuse' },
    { id: 'highway_minor', type: 'line', source: 'map', 'source-layer': 'transportation' },
    {
      id: 'highway_motorway_inner',
      type: 'line',
      source: 'map',
      'source-layer': 'transportation',
      paint: { 'line-width': 3 },
    },
    {
      id: 'highway_motorway_casing',
      type: 'line',
      source: 'map',
      'source-layer': 'transportation',
    },
    { id: 'boundary_state', type: 'line', source: 'map', 'source-layer': 'boundary' },
    { id: 'place_city', type: 'symbol', source: 'map', 'source-layer': 'place' },
    { id: 'place_village', type: 'symbol', source: 'map', 'source-layer': 'place' },
    { id: 'something_new', type: 'circle', source: 'map', paint: { 'circle-color': '#123456' } },
  ],
})

const styled = () => navyBasemap(undefined, dark())
const paintOf = (id: string) => styled().layers.find((layer) => layer.id === id)?.paint

describe('navyBasemap', () => {
  it('moves every label above the lines, so routes drawn under the labels are above roads', () => {
    const types = styled().layers.map((layer) => layer.type)
    const firstLabel = types.indexOf('symbol')

    expect(types.slice(firstLabel)).toEqual(['symbol', 'symbol', 'symbol'])
    expect(styled().layers).toHaveLength(dark().layers.length)
  })

  it('colours land, water, roads and borders navy, keeping the rest of their paint', () => {
    expect(paintOf('background')).toMatchObject({ 'background-color': MAP_COLORS.land })
    expect(paintOf('water')).toMatchObject({ 'fill-color': MAP_COLORS.water })
    expect(paintOf('landuse_park')).toMatchObject({ 'fill-color': MAP_COLORS.area })
    expect(paintOf('highway_minor')).toMatchObject({ 'line-color': MAP_COLORS.road })
    expect(paintOf('highway_motorway_inner')).toEqual({
      'line-width': 3,
      'line-color': MAP_COLORS.motorway,
    })
    expect(paintOf('highway_motorway_casing')).toMatchObject({ 'line-color': MAP_COLORS.land })
    expect(paintOf('boundary_state')).toMatchObject({ 'line-color': MAP_COLORS.border })
  })

  it('writes city names bright and smaller names quieter', () => {
    expect(paintOf('place_city')).toMatchObject({ 'text-color': MAP_COLORS.name })
    expect(paintOf('place_village')).toMatchObject({ 'text-color': MAP_COLORS.smallName })
  })

  it('leaves a layer it does not know as it was', () => {
    expect(paintOf('something_new')).toEqual({ 'circle-color': '#123456' })
  })

  it('leaves the style it was given alone', () => {
    const given = dark()

    navyBasemap(undefined, given)

    expect(given).toEqual(dark())
  })

  it('leaves the plain background as it is', () => {
    expect(navyBasemap(undefined, PLAIN_STYLE)).toEqual(PLAIN_STYLE)
  })
})
