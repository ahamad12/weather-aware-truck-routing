import { describe, expect, it } from 'vitest'
import { windWarning } from '@/lib/checkpoint'
import { formatRain, formatSnow, formatWind } from '@/lib/format'
import { makeCheckpoint } from '@/__tests__/fixtures/trips'

describe('shown weather values', () => {
  it('never reach a band the level did not', () => {
    expect([formatWind(24.7), formatRain(0.098), formatSnow(0.499)]).toEqual([
      '24 mph',
      '0.09 in/hr',
      '0.49 in/hr',
    ])
  })

  it('keeps exact band edges, and says "over" just above the No Travel limit', () => {
    expect([formatRain(0.25), formatRain(1), formatRain(1.004), formatSnow(3.004)]).toEqual([
      '0.25 in/hr',
      '1.00 in/hr',
      'over 1.00 in/hr',
      'over 3.00 in/hr',
    ])
  })
})

describe('windWarning', () => {
  it('counts the checkpoints with a warning and names the worst gust', () => {
    const checkpoints = [
      makeCheckpoint({ gust_warning: true, gust_mph: 70.4 }),
      makeCheckpoint({ light_load_warning: true, gust_mph: 40 }),
      makeCheckpoint({ gust_mph: 90 }),
    ]

    expect(windWarning(checkpoints)).toBe('Wind warning at 2 checkpoints: gusts up to 70 mph.')
  })

  it('says nothing when there is nothing to warn about', () => {
    expect(windWarning([makeCheckpoint()])).toBeNull()
  })
})
