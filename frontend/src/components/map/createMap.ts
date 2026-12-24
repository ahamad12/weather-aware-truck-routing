import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { BASEMAP_STYLE_URL, PLAIN_STYLE, US_BOUNDS } from '@/constants/map'
import { navyBasemap } from '@/lib/basemap'
import type { Insets } from '@/lib/mapInsets'

setWorkerUrl(workerUrl)

// Open-Meteo's licence (CC BY 4.0) asks to be credited; the base map credits itself.
const DATA_CREDITS = [
  '<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>',
  '<a href="https://www.tomtom.com/" target="_blank" rel="noreferrer">TomTom</a>',
]

/**
 * A map of the lower 48 states on the navy base map. Throws where the browser has no WebGL.
 *
 * If the base map cannot be fetched, a plain background takes its place and `onNoBackground` is
 * called, so routes and weather can still be drawn.
 */
export function createMap(
  container: HTMLElement,
  padding: Insets,
  onNoBackground: () => void,
): MapLibreMap {
  const map = new MapLibreMap({
    container,
    style: BASEMAP_STYLE_URL,
    transformStyle: navyBasemap,
    attributionControl: { customAttribution: DATA_CREDITS },
    bounds: US_BOUNDS,
    fitBoundsOptions: { padding },
  })
  map.addControl(new NavigationControl(), 'top-right')

  // Only an error before the style has loaded means there is no base map. Later errors, such as a
  // single tile, do no harm.
  let styled = false
  map.on('style.load', () => {
    styled = true
  })
  map.on('error', () => {
    if (styled) return
    styled = true
    // A transform waits for the old style to load, which this one never will.
    map.setStyle(PLAIN_STYLE, { diff: false, transformStyle: undefined })
    onNoBackground()
  })

  map.on('load', () => {
    // On a phone the credits start opened out, over the route. Fold them to their (i) button, as
    // MapLibre itself does once the map is dragged.
    container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
  })
  return map
}
