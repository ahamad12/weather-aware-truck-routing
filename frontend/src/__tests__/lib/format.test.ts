import { describe, expect, it } from 'vitest'
import {
  formatDuration,
  formatEta,
  formatMiles,
  formatRain,
  formatSnow,
  formatWind,
  riskName,
} from '@/lib/format'

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [0.4, '0 min'],
    [1, '1 min'],
    [45, '45 min'],
    [59.4, '59 min'],
    [59.6, '1 h'],
    [60, '1 h'],
    [61, '1 h 1 min'],
    [864, '14 h 24 min'],
    [2866.7, '47 h 47 min'],
    [1440, '24 h'],
  ])('%f minutes is %s', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected)
  })
})

describe('formatMiles', () => {
  it.each([
    [0, '0 mi'],
    [0.4, '0 mi'],
    [0.5, '1 mi'],
    [247.6, '248 mi'],
    [1016.2, '1,016 mi'],
    [3352.49, '3,352 mi'],
  ])('%f miles is %s', (miles, expected) => {
    expect(formatMiles(miles)).toBe(expected)
  })
})

describe('riskName', () => {
  it.each([
    ['low', 'Low'],
    ['moderate', 'Moderate'],
    ['high', 'High'],
    ['severe', 'Severe'],
    ['no_travel', 'No Travel'],
  ] as const)('%s is shown as %s', (level, name) => {
    expect(riskName(level)).toBe(name)
  })
})

describe('formatEta', () => {
  const ETA = '2026-12-24T13:00:00Z'

  it("shows the time in the checkpoint's own zone, with its abbreviation", () => {
    expect(formatEta(ETA, 'America/Denver')).toBe('Thu, Dec 24, 6:00 AM MST')
    expect(formatEta(ETA, 'America/Chicago')).toBe('Thu, Dec 24, 7:00 AM CST')
    expect(formatEta(ETA, 'America/New_York')).toBe('Thu, Dec 24, 8:00 AM EST')
    expect(formatEta(ETA, 'America/Los_Angeles')).toBe('Thu, Dec 24, 5:00 AM PST')
  })

  it('uses daylight time in summer', () => {
    expect(formatEta('2027-07-01T18:30:00Z', 'America/Denver')).toBe('Thu, Jul 1, 12:30 PM MDT')
  })

  it('can move to the day before or after in another zone', () => {
    expect(formatEta('2026-12-25T03:30:00Z', 'America/Los_Angeles')).toBe(
      'Thu, Dec 24, 7:30 PM PST',
    )
  })

  it('shows Arizona, which has no daylight time, as MST in summer', () => {
    expect(formatEta('2027-07-01T18:30:00Z', 'America/Phoenix')).toBe('Thu, Jul 1, 11:30 AM MST')
  })

  it('uses plain spaces, not the narrow no-break space newer ICU puts before AM', () => {
    expect(formatEta(ETA, 'America/Denver')).not.toMatch(/\u202f|\u00a0/)
  })
})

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
