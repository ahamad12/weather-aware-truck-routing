import { useEffect, useState } from 'react'
import { LAST_HOUR, type TimeStore } from '@/lib/timeStore'

// The 48 hours play through in 12 seconds.
const HOURS_PER_SECOND = 4

/** Moves the time forward frame by frame while playing, and stops at the last hour. */
export function usePlayback(time: TimeStore) {
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    let previous: number | undefined
    let frame = requestAnimationFrame(function step(now) {
      if (previous !== undefined)
        time.set(time.get() + ((now - previous) / 1000) * HOURS_PER_SECOND)
      previous = now
      if (time.get() >= LAST_HOUR) setPlaying(false)
      else frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, time])

  return {
    playing,
    play: () => {
      if (time.get() >= LAST_HOUR) time.set(0)
      setPlaying(true)
    },
    pause: () => setPlaying(false),
  }
}
