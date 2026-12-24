import { describe, expect, it } from 'vitest'
import { levelSetBy, warningsFor, windWarning } from '@/lib/checkpoint'
import { makeCheckpoint } from '@/__tests__/fixtures/trips'

describe('levelSetBy', () => {
  it('names the one thing that set the level', () => {
    const cp = makeCheckpoint({
      level: 'severe',
      wind_level: 'low',
      rain_level: 'severe',
      snow_level: 'moderate',
    })

    expect(levelSetBy(cp)).toEqual(['rain'])
  })

  it('names everything tied for the worst', () => {
    const cp = makeCheckpoint({
      level: 'high',
      wind_level: 'high',
      rain_level: 'high',
      snow_level: 'low',
    })

    expect(levelSetBy(cp)).toEqual(['wind', 'rain'])
  })

  it('names all three when all three are the worst', () => {
    const cp = makeCheckpoint({
      level: 'moderate',
      wind_level: 'moderate',
      rain_level: 'moderate',
      snow_level: 'moderate',
    })

    expect(levelSetBy(cp)).toEqual(['wind', 'rain', 'snow'])
  })

  it('names nothing when everything is Low', () => {
    expect(levelSetBy(makeCheckpoint())).toEqual([])
  })

  it('is not fooled by the stored overall level: it uses the three parts', () => {
    const cp = makeCheckpoint({ level: 'low', wind_level: 'high' })

    expect(levelSetBy(cp)).toEqual(['wind'])
  })
})

describe('warningsFor', () => {
  it('has none when there are none', () => {
    expect(warningsFor(makeCheckpoint())).toEqual([])
  })

  it('explains a gust warning with the gust speed', () => {
    const warnings = warningsFor(makeCheckpoint({ gust_warning: true, gust_mph: 41.6 }))

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/gusts.*41 mph/i)
  })

  it('explains a light-load warning', () => {
    const warnings = warningsFor(makeCheckpoint({ light_load_warning: true }))

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/light load/i)
  })

  it('lists both, gust first', () => {
    const warnings = warningsFor(makeCheckpoint({ gust_warning: true, light_load_warning: true }))

    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toMatch(/gusts/i)
    expect(warnings[1]).toMatch(/light load/i)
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
