import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const WITHOUT_COMMENTS = /\/\*[\s\S]*?\*\/|(?<![:'"])\/\/.*$/gm
const STRINGS = /'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g
// A border, ring or divider utility, with whatever variants come before it.
const LINE =
  /^((?:[^\s:[\]]*(?:\[[^\s\]]*\])?[^\s:[\]]*:)*)!?(?:border|ring|divide)(?:-[^\s:]+)?!?$/
const DRAWS_NOTHING = /(?:border|ring)(?:-[trblxy])?-(?:0|none|transparent)!?$/

/** The utilities that would draw a line while nothing has the focus. */
function lines(source: string): string[] {
  const found: string[] = []
  for (const match of source.replace(WITHOUT_COMMENTS, '').matchAll(STRINGS)) {
    for (const word of (match[1] ?? match[2] ?? match[3] ?? '').split(/\s+/)) {
      const variants = LINE.exec(word)?.[1]
      if (variants === undefined || DRAWS_NOTHING.test(word)) continue
      if (!variants.includes('focus')) found.push(word)
    }
  }
  return found
}

describe('the borderless look', () => {
  it('notices a line, and leaves focus rings and plain words alone', () => {
    const source = `
      const a = 'rounded-lg border p-2 aria-invalid:ring-3 data-[side=top]:border-t-0'
      const b = 'focus-visible:ring-3 border-transparent [.border-b]:pb-2' // a 'border' here
    `

    expect(lines(source)).toEqual(['border', 'aria-invalid:ring-3'])
  })

  it('has no borders, rings or dividers on anything at rest', () => {
    const found = Object.entries(sources).flatMap(([file, source]) =>
      lines(source).map((word) => `${file}: ${word}`),
    )

    expect(Object.keys(sources).length).toBeGreaterThan(30)
    expect(found).toEqual([])
  })
})
