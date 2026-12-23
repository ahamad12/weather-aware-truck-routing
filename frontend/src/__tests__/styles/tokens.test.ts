/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RISK_LEVELS, RISK_STYLE } from '@/lib/risk'

const css = readFileSync('src/styles/globals.css', 'utf8')

/** The hex value a token has in the :root block. */
function token(name: string): string {
  const value = new RegExp(`\\n  --${name}: (#[0-9a-fA-F]{6});`).exec(css)?.[1]
  if (!value) throw new Error(`--${name} is not a hex colour in :root`)
  return value
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

const SURFACES = ['background', 'well', 'card', 'secondary', 'accent']

const PAIRS: [text: string, surface: string][] = [
  ...SURFACES.map((surface): [string, string] => ['foreground', surface]),
  ...SURFACES.map((surface): [string, string] => ['muted-foreground', surface]),
  ['destructive', 'card'],
  ['destructive', 'secondary'],
  ['primary-foreground', 'primary'],
  ['primary-foreground', 'primary-hover'],
  ['danger-foreground', 'danger-surface'],
  ['warning-foreground', 'warning-surface'],
]

describe('the dark theme', () => {
  it.each(PAIRS)('%s on %s is readable (4.5 to 1)', (text, surface) => {
    expect(contrast(token(text), token(surface))).toBeGreaterThanOrEqual(4.5)
  })

  it('shows the focus ring clearly against every surface (3 to 1)', () => {
    for (const surface of SURFACES) {
      expect(contrast(token('ring'), token(surface))).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('the risk colours', () => {
  it.each(RISK_LEVELS)('%s is the same in the stylesheet and in the map', (level) => {
    const name = `color-risk-${level.replace('_', '-')}`

    expect(token(name).toLowerCase()).toBe(RISK_STYLE[level].hex.toLowerCase())
  })

  it.each(RISK_LEVELS)('%s can be seen on the panels and on the selected row (3 to 1)', (level) => {
    for (const surface of ['card', 'secondary']) {
      expect(contrast(RISK_STYLE[level].hex, token(surface))).toBeGreaterThanOrEqual(3)
    }
  })
})
