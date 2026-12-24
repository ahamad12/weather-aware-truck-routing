import type { CanvasSource, Map as MapLibreMap } from 'maplibre-gl'
import { HEATMAP_ID, LAYERS } from '@/constants/map'
import { buildRaster, cellColors, paintRaster } from '@/lib/heatmap'
import type { Heatmap, HeatmapMode } from '@/types/heatmap'

export type HeatmapLayer = {
  paint: (mode: HeatmapMode, time: number) => void
  remove: () => void
}

/**
 * Puts a small canvas of the heatmap on the map, under the routes. It is drawn from the real cell
 * values: MapLibre's own heatmap layer colours by how close points are, which would show the wrong
 * risk. Painting it again uploads only that canvas.
 */
export function addHeatmapLayer(map: MapLibreMap, heatmap: Heatmap): HeatmapLayer | null {
  const raster = buildRaster(heatmap)
  const canvas = document.createElement('canvas')
  canvas.width = raster.width
  canvas.height = raster.height
  const context = canvas.getContext('2d')
  if (!context) return null
  const image = context.createImageData(raster.width, raster.height)

  map.addSource(HEATMAP_ID, {
    type: 'canvas',
    canvas,
    animate: false,
    coordinates: raster.coordinates,
  })
  map.addLayer(
    {
      id: HEATMAP_ID,
      type: 'raster',
      source: HEATMAP_ID,
      paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
    },
    LAYERS.hit,
  )

  let shown: Uint8ClampedArray | undefined
  return {
    paint: (mode, time) => {
      const colors = cellColors(heatmap, mode, time)
      // The weather often holds for hours. The same picture again would redraw the map for nothing.
      if (shown?.every((byte, i) => byte === colors[i])) return
      shown = colors
      paintRaster(raster, colors, image.data)
      context.putImageData(image, 0, 0)
      // A canvas source that does not animate uploads the canvas once on play then pause.
      const source = map.getSource<CanvasSource>(HEATMAP_ID)
      source?.play()
      source?.pause()
    },
    remove: () => {
      map.removeLayer(HEATMAP_ID)
      map.removeSource(HEATMAP_ID)
    },
  }
}
