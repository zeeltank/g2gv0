/**
 * WHERE THE SCROLL CONTAINER SHOULD BE (pure; no DOM).
 *
 * The container scrolls both ways. Its left block is sticky, so the part of the timeline in view starts `leftWidth` pixels in from the viewport's left edge: the timeline's x at the viewport's
 * left edge of the timeline area is `scrollLeft`, and the visible timeline is `viewportWidth - leftWidth` wide. Everything below is that one fact.
 */

import type { Day } from '@/lib/gantt/dates'
import { dayCenterX, xToDay, type Timeline } from '@/lib/gantt/scale'

function visibleWidth(viewportWidth: number, leftWidth: number): number {
  return Math.max(0, viewportWidth - leftWidth)
}

/** The `scrollLeft` that puts `day` in the middle of the visible timeline. Never negative. */
export function scrollLeftToCenter(timeline: Timeline, day: Day, viewportWidth: number, leftWidth: number): number {
  return Math.max(0, Math.round(dayCenterX(timeline, day) - visibleWidth(viewportWidth, leftWidth) / 2))
}

/** The day in the middle of the visible timeline at this scroll position. */
export function centerDayAt(timeline: Timeline, scrollLeft: number, viewportWidth: number, leftWidth: number): Day {
  return xToDay(timeline, scrollLeft + visibleWidth(viewportWidth, leftWidth) / 2)
}

/** How far "earlier" and "later" move: most of a screen, so the last column of one page is still in view on the next. */
export function pageDelta(viewportWidth: number, leftWidth: number): number {
  return Math.max(40, Math.round(visibleWidth(viewportWidth, leftWidth) * 0.7))
}

/** The `scrollLeft` that brings the span `[x, x + width]` of the timeline into view with the least movement; unchanged when it already is. */
export function scrollLeftToReveal(input: { scrollLeft: number; viewportWidth: number; leftWidth: number; x: number; width: number }): number {
  const visible = visibleWidth(input.viewportWidth, input.leftWidth)
  const margin = 16
  if (input.x - margin < input.scrollLeft) return Math.max(0, Math.round(input.x - margin))
  if (input.x + input.width + margin > input.scrollLeft + visible) return Math.max(0, Math.round(input.x + input.width + margin - visible))
  return input.scrollLeft
}
