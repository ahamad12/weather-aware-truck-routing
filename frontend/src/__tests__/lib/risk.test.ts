import { describe, expect, it } from 'vitest'
import { RISK_LEVELS, RISK_STYLE, worstLevel } from '@/lib/risk'

describe('RISK_LEVELS', () => {
  it('runs from Low to No Travel', () => {
    expect(RISK_LEVELS).toEqual(['low', 'moderate', 'high', 'severe', 'no_travel'])
  })

  it('has a colour class and a name for every level', () => {
    for (const level of RISK_LEVELS) {
      expect(RISK_STYLE[level].bar).toMatch(/^bg-risk-/)
      expect(RISK_STYLE[level].label.length).toBeGreaterThan(0)
    }
  })
})

describe('worstLevel', () => {
  it('is the highest of the levels', () => {
    expect(worstLevel(['low', 'severe', 'moderate'])).toBe('severe')
    expect(worstLevel(['no_travel', 'low'])).toBe('no_travel')
    expect(worstLevel(['low', 'low'])).toBe('low')
  })
})
