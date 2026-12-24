import type { RefObject } from 'react'
import { FIT_MIN_FREE, FIT_PADDING } from '@/constants/map'

export type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>
export type Insets = { top: number; right: number; bottom: number; left: number }

/** The panels that float over the map on a wide screen: the planner and the time bar. */
export type Panels = {
  side: RefObject<HTMLElement | null>
  bottom: RefObject<HTMLElement | null>
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/** How much of each side of the map the panels cover. */
export function mapInsets(map: Box, side?: Box, bottom?: Box): Insets {
  // A planner as wide as the map is stacked under it (a phone), not floating over it, even when
  // scrolling has carried it behind the map.
  if (side && side.width >= map.width - 1) return NO_INSETS
  return {
    ...NO_INSETS,
    left: side && overlaps(map, side) ? side.right - map.left : 0,
    bottom: bottom && overlaps(map, bottom) ? map.bottom - bottom.top : 0,
  }
}

/** Both sides of one direction, shrunk together if they would leave the routes no room. */
function withinRoom(first: number, second: number, size: number): [number, number] {
  const room = Math.max(0, size - FIT_MIN_FREE)
  const scale = Math.min(1, room / (first + second))
  return [Math.floor(first * scale), Math.floor(second * scale)]
}

/** The padding to fit routes into the part of the map that can be seen. */
export function fitPadding(covered: Insets, map: Box): Insets {
  const [left, right] = withinRoom(
    covered.left + FIT_PADDING,
    covered.right + FIT_PADDING,
    map.width,
  )
  const [top, bottom] = withinRoom(
    covered.top + FIT_PADDING,
    covered.bottom + FIT_PADDING,
    map.height,
  )
  return { top, right, bottom, left }
}

/** How much of the map the panels cover right now. */
export function coveredBy(container: HTMLElement, panels: Panels | undefined) {
  if (!panels) return NO_INSETS
  return mapInsets(
    container.getBoundingClientRect(),
    panels.side.current?.getBoundingClientRect(),
    panels.bottom.current?.getBoundingClientRect(),
  )
}

/** The padding that fits something into the part of the map that can be seen. */
export function visiblePadding(container: HTMLElement, panels: Panels | undefined) {
  return fitPadding(coveredBy(container, panels), container.getBoundingClientRect())
}
