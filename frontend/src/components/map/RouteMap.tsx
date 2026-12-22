import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'
import { BASEMAP_STYLE_URL, DEFAULT_ZOOM, US_CENTER } from '@/constants/map'

setWorkerUrl(workerUrl)

export function RouteMap() {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const map = new Map({
      container: containerRef.current,
      style: BASEMAP_STYLE_URL,
      center: US_CENTER,
      zoom: DEFAULT_ZOOM,
    })
    map.addControl(new NavigationControl(), 'top-right')

    return () => map.remove()
  }, [])

  return <div ref={containerRef} className="h-full w-full" />
}
