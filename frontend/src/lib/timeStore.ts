export const LAST_HOUR = 48

export type TimeStore = {
  /** Hours after departure, 0 to 48. A fraction while playing. */
  get: () => number
  set: (time: number) => void
  subscribe: (listener: () => void) => () => void
}

/**
 * The heatmap's time, kept outside React state so that moving the slider repaints only the small
 * heatmap canvas and the slider, never the page or the map.
 */
export function createTimeStore(): TimeStore {
  let time = 0
  const listeners = new Set<() => void>()
  return {
    get: () => time,
    set: (next) => {
      const clamped = Math.min(LAST_HOUR, Math.max(0, next))
      if (clamped === time) return
      time = clamped
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
