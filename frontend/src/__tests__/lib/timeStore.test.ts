import { describe, expect, it, vi } from 'vitest'
import { createTimeStore } from '@/lib/timeStore'

describe('createTimeStore', () => {
  it('starts at departure and tells listeners about a new time', () => {
    const store = createTimeStore()
    const listener = vi.fn<() => void>()
    store.subscribe(listener)

    expect(store.get()).toBe(0)
    store.set(5)

    expect(store.get()).toBe(5)
    expect(listener).toHaveBeenCalledOnce()
  })

  it('keeps the time within hours 0 to 48', () => {
    const store = createTimeStore()

    store.set(60)
    expect(store.get()).toBe(48)
    store.set(-3)
    expect(store.get()).toBe(0)
  })

  it('says nothing when the time has not changed, or after unsubscribing', () => {
    const store = createTimeStore()
    const listener = vi.fn<() => void>()
    const unsubscribe = store.subscribe(listener)

    store.set(0)
    unsubscribe()
    store.set(1)

    expect(listener).not.toHaveBeenCalled()
  })
})
