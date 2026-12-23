import { describe, expect, it } from 'vitest'
import { fitPadding, mapInsets, type Box } from '@/lib/mapInsets'

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
})

const desktop = box(0, 0, 1440, 900)
const planner = box(12, 12, 380, 600)
const bar = box(404, 738, 1024, 126)
const none = { top: 0, right: 0, bottom: 0, left: 0 }

describe('mapInsets', () => {
  it('counts the planner on the left and the time bar at the bottom', () => {
    expect(mapInsets(desktop, planner, bar)).toEqual({ ...none, left: 392, bottom: 162 })
  })

  it('counts only the planner before there is a time bar', () => {
    expect(mapInsets(desktop, planner)).toEqual({ ...none, left: 392 })
  })

  it('counts nothing on a phone, even with the planner scrolled under the map', () => {
    const phone = box(0, 0, 390, 338)

    expect(mapInsets(phone, box(0, -100, 390, 900), box(0, 200, 390, 126))).toEqual(none)
  })

  it('counts nothing for panels that are not over the map', () => {
    expect(mapInsets(box(400, 0, 500, 500), box(0, 0, 380, 500), box(400, 500, 500, 100))).toEqual(
      none,
    )
  })

  it('counts nothing for a panel that takes no space', () => {
    expect(mapInsets(desktop, box(0, 0, 0, 0), box(0, 0, 0, 0))).toEqual(none)
  })
})

describe('fitPadding', () => {
  it('keeps a margin round the routes, beyond what the panels cover', () => {
    expect(fitPadding({ ...none, left: 392, bottom: 162 }, desktop)).toEqual({
      top: 48,
      right: 48,
      bottom: 210,
      left: 440,
    })
  })

  it('always leaves room for the map in a tiny window', () => {
    const padding = fitPadding({ ...none, left: 340, bottom: 300 }, box(0, 0, 400, 350))

    expect(400 - padding.left - padding.right).toBeGreaterThanOrEqual(160)
    expect(350 - padding.top - padding.bottom).toBeGreaterThanOrEqual(160)
    expect(padding.left).toBeGreaterThan(padding.right)
  })

  it('never asks for negative padding', () => {
    const padding = fitPadding(none, box(0, 0, 100, 100))

    expect(padding).toEqual(none)
  })
})
