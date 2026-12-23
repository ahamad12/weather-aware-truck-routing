import { vi } from 'vitest'

type Handler = (event: unknown) => void
type Listener = { type: string; layer?: string; handler: Handler }

type FakeSource = {
  spec: unknown
  setData: ReturnType<typeof vi.fn<(data: unknown) => void>>
  play: ReturnType<typeof vi.fn<() => void>>
  pause: ReturnType<typeof vi.fn<() => void>>
}

/** A stand-in for MapLibre that records what the app asks of it and lets a test fire events. */
export class FakeMap {
  static instances: FakeMap[] = []
  /** Makes the next map throw, as MapLibre does without WebGL. */
  static failNext = false
  static last() {
    const map = FakeMap.instances.at(-1)
    if (!map) throw new Error('No map was created')
    return map
  }

  options: Record<string, unknown>
  listeners: Listener[] = []
  sources = new Map<string, FakeSource>()
  layers: { spec: { id: string }; beforeId?: string }[] = []
  fitBounds = vi.fn<(bounds: unknown, options: unknown) => void>()
  remove = vi.fn<() => void>()
  addControl = vi.fn<(control: unknown, position: string) => void>()
  rendered: unknown[] = []
  canvas = { style: { cursor: '' } }
  setPaintProperty = vi.fn<(layer: string, name: string, value: unknown) => void>()
  triggerRepaint = vi.fn<() => void>()
  setStyle = vi.fn<(style: unknown, options?: unknown) => void>()

  constructor(options: Record<string, unknown>) {
    if (FakeMap.failNext) {
      FakeMap.failNext = false
      throw new Error('Failed to initialize WebGL')
    }
    this.options = options
    FakeMap.instances.push(this)
  }

  on(type: string, layerOrHandler: string | Handler, handler?: Handler) {
    if (typeof layerOrHandler === 'string' && handler) {
      this.listeners.push({ type, layer: layerOrHandler, handler })
    } else if (typeof layerOrHandler === 'function') {
      this.listeners.push({ type, handler: layerOrHandler })
    }
    return this
  }
  addSource(id: string, spec: unknown) {
    this.sources.set(id, {
      spec,
      setData: vi.fn<(data: unknown) => void>(),
      play: vi.fn<() => void>(),
      pause: vi.fn<() => void>(),
    })
  }
  removeSource(id: string) {
    this.sources.delete(id)
  }
  removeLayer(id: string) {
    this.layers = this.layers.filter((layer) => layer.spec.id !== id)
  }
  getSource(id: string) {
    return this.sources.get(id)
  }
  addLayer(spec: { id: string }, beforeId?: string) {
    this.layers.push({ spec, beforeId })
  }
  getStyle() {
    return {
      layers: [
        { id: 'water', type: 'fill' },
        { id: 'place-labels', type: 'symbol' },
      ],
    }
  }
  getCanvas() {
    return this.canvas
  }
  queryRenderedFeatures() {
    return this.rendered
  }

  /** Fire an event, as MapLibre would. A layer event reaches only listeners for that layer. */
  fire(type: string, event: unknown = {}, layer?: string) {
    for (const listener of this.listeners) {
      if (listener.type === type && listener.layer === layer) listener.handler(event)
    }
  }
  data(sourceId: string): unknown {
    const calls = this.sources.get(sourceId)?.setData.mock.calls ?? []
    return calls.at(-1)?.[0]
  }
}

export class FakePopup {
  static instances: FakePopup[] = []
  lngLat: unknown
  options: unknown
  content: HTMLElement | undefined
  handlers: Record<string, () => void> = {}
  remove = vi.fn<() => FakePopup>(() => {
    this.content?.remove()
    this.handlers.close?.()
    return this
  })
  constructor(options?: unknown) {
    this.options = options
    FakePopup.instances.push(this)
  }
  setLngLat(lngLat: unknown) {
    this.lngLat = lngLat
    return this
  }
  setDOMContent(content: HTMLElement) {
    this.content = content
    return this
  }
  addTo() {
    // The real popup puts its content on the page.
    if (this.content) document.body.append(this.content)
    return this
  }
  on(type: string, handler: () => void) {
    this.handlers[type] = handler
    return this
  }
}

export class FakeMarker {
  static instances: { element: HTMLElement; lngLat?: unknown; removed: boolean }[] = []
  private record: { element: HTMLElement; lngLat?: unknown; removed: boolean }
  constructor(options: { element: HTMLElement }) {
    this.record = { element: options.element, removed: false }
    FakeMarker.instances.push(this.record)
  }
  setLngLat(lngLat: unknown) {
    this.record.lngLat = lngLat
    return this
  }
  addTo() {
    return this
  }
  remove() {
    this.record.removed = true
    return this
  }
}

export function resetFakes() {
  FakeMap.instances = []
  FakeMap.failNext = false
  FakePopup.instances = []
  FakeMarker.instances = []
}
