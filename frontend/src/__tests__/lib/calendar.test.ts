import { describe, expect, it } from 'vitest'
import { addDays, addMonths, formatTime, monthWeeks, timeOptions } from '@/lib/calendar'

describe('calendar days', () => {
  it('steps over the end of a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('keeps to the last day of a shorter month', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
  })

  it('lays a month out in weeks from Sunday, blank outside it', () => {
    const weeks = monthWeeks('2027-01-15')

    // 1 January 2027 is a Friday.
    expect(weeks[0]).toEqual([null, null, null, null, null, '2027-01-01', '2027-01-02'])
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks.flat().filter(Boolean)).toHaveLength(31)
  })
})

describe('departure times', () => {
  it('offers every half hour, and an odd time already chosen', () => {
    expect(timeOptions('')).toHaveLength(48)
    expect(timeOptions('06:15').slice(12, 15)).toEqual(['06:00', '06:15', '06:30'])
  })

  it('writes midnight and noon the way a clock reads them', () => {
    expect([formatTime('00:00'), formatTime('12:30'), formatTime('23:00')]).toEqual([
      '12:00 AM',
      '12:30 PM',
      '11:00 PM',
    ])
  })
})
