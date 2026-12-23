import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useTripId } from '@/hooks/useTripId'

beforeEach(() => window.history.replaceState(null, '', '/'))

describe('useTripId', () => {
  it('is null when the address has no trip', () => {
    const { result } = renderHook(() => useTripId())

    expect(result.current[0]).toBeNull()
  })

  it('reads the trip from the address', () => {
    window.history.replaceState(null, '', '/?trip=abc-123')

    const { result } = renderHook(() => useTripId())

    expect(result.current[0]).toBe('abc-123')
  })

  it('treats an empty trip as no trip', () => {
    window.history.replaceState(null, '', '/?trip=')

    const { result } = renderHook(() => useTripId())

    expect(result.current[0]).toBeNull()
  })

  it('puts a new trip in the address, as a new history entry', () => {
    const { result } = renderHook(() => useTripId())
    const before = window.history.length

    act(() => result.current[1]('new-trip'))

    expect(result.current[0]).toBe('new-trip')
    expect(window.location.search).toBe('?trip=new-trip')
    expect(window.history.length).toBe(before + 1)
  })

  it('takes the trip out of the address again', () => {
    window.history.replaceState(null, '', '/?trip=abc')
    const { result } = renderHook(() => useTripId())

    act(() => result.current[1](null))

    expect(result.current[0]).toBeNull()
    expect(window.location.search).toBe('')
  })

  it('does not add a history entry when the trip is already the one shown', () => {
    window.history.replaceState(null, '', '/?trip=abc')
    const { result } = renderHook(() => useTripId())
    const before = window.history.length

    act(() => result.current[1]('abc'))

    expect(window.history.length).toBe(before)
  })

  it('follows the Back and Forward buttons', () => {
    const { result } = renderHook(() => useTripId())
    act(() => result.current[1]('first'))
    act(() => result.current[1]('second'))

    act(() => {
      window.history.back()
    })

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(result.current[0]).toBe('first')
        resolve()
      }, 50)
    })
  })

  it('keeps an id with odd characters intact', () => {
    const { result } = renderHook(() => useTripId())

    act(() => result.current[1]('a b&c'))

    expect(window.location.search).toBe('?trip=a+b%26c')
    expect(result.current[0]).toBe('a b&c')
  })
})
