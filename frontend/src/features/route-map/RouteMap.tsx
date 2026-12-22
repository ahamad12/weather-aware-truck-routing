import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'

setWorkerUrl(workerUrl)

const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
const US_CENTER: [number, number] = [-98.5, 39.8]

export function RouteMap() {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const map = new Map({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: US_CENTER,
      zoom: 3.5,
    })
    map.addControl(new NavigationControl(), 'top-right')

    return () => map.remove()
  }, [])

  return <div ref={containerRef} className="route-map" />
}
