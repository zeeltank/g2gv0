/**
 * THE TIMELINE: DAYS TO PIXELS AND BACK, THE HEADER, FIT-TO-RANGE (WP-B2).
 *
 * Three scales. Each is a number of pixels per day and a way of writing the header:
 *
 *   day    40 px a day. Top row: months. Bottom row: one cell per day (`22`).
 *   week   16 px a day. Top row: months. Bottom row: one cell per week, written with the date the week begins (`22 Dec`).
 *   month   5 px a day. Top row: years. Bottom row: one cell per month (`Dec`).
 *
 * A day is a column of `pxPerDay` pixels. A task from day s to day d (both included) occupies columns s..d, so its left edge is the left edge of s and its right edge is the right edge of d:
 * `width = (d - s + 1) * pxPerDay`. A one-day task is one column wide, never zero.
 *
 * Everything is pure. Positions are in CSS pixels from the left edge of the timeline, whatever the screen scrolls to.
 */

import type { DayString } from '@/types/support-projects'
import {
  DEFAULT_WEEKEND_DAYS,
  MONDAY,
  addDays,
  dayWords,
  formatFull,
  formatLong,
  formatMonth,
  formatMonthYear,
  formatShort,
  formatDay,
  formatYear,
  isWeekend,
  parseDay,
  startOfMonth,
  startOfNextMonth,
  startOfNextYear,
  startOfWeek,
  startOfYear,
  type Day,
} from './dates'

export type GanttScale = 'day' | 'week' | 'month'

export const SCALES: readonly GanttScale[] = ['day', 'week', 'month']

/** Pixels in one day column at each scale. */
export const PX_PER_DAY: Readonly<Record<GanttScale, number>> = { day: 40, week: 16, month: 5 }

/** A timeline longer than this is a bug (100 years). It is refused rather than drawn into a million header cells. */
export const MAX_TIMELINE_DAYS = 36_525

/** A guard for fractional pixel sizes: `3 * 3.37 / 3.37` is 2.9999999999999996, which would floor to the day before. */
const EPSILON = 1e-9

export interface Timeline {
  scale: GanttScale
  pxPerDay: number
  /** The first column. */
  startDay: Day
  /** The last column, included. */
  endDay: Day
  dayCount: number
  /** `dayCount * pxPerDay`. */
  width: number
}

export interface TimelineInput {
  scale: GanttScale
  startDay: Day
  endDay: Day
  /** Defaults to the scale's own width; a "fit" passes the width that fits. */
  pxPerDay?: number
}

export function createTimeline(input: TimelineInput): Timeline {
  const { scale, startDay, endDay } = input
  if (!SCALES.includes(scale)) throw new RangeError(`Unknown scale: ${String(scale)}`)
  if (!Number.isInteger(startDay) || !Number.isInteger(endDay)) throw new RangeError('A timeline runs from one whole day to another')
  if (endDay < startDay) throw new RangeError('A timeline cannot end before it starts')
  const dayCount = endDay - startDay + 1
  if (dayCount > MAX_TIMELINE_DAYS) throw new RangeError(`A timeline of ${dayCount} days is too long to draw`)
  const pxPerDay = input.pxPerDay ?? PX_PER_DAY[scale]
  if (!Number.isFinite(pxPerDay) || pxPerDay <= 0) throw new RangeError(`Pixels per day must be above zero, got ${String(pxPerDay)}`)
  return { scale, pxPerDay, startDay, endDay, dayCount, width: dayCount * pxPerDay }
}

/* ────────────────────────────────────────────────────────────────────────
 * Days <-> pixels
 * ──────────────────────────────────────────────────────────────────────── */

/** The left edge of a day's column. A day before the timeline gives a negative number, a day after it one beyond `width`. */
export function dayToX(timeline: Timeline, day: Day): number {
  return (day - timeline.startDay) * timeline.pxPerDay
}

/** The right edge of a day's column. */
export function dayEndX(timeline: Timeline, day: Day): number {
  return dayToX(timeline, day + 1)
}

export function dayCenterX(timeline: Timeline, day: Day): number {
  return dayToX(timeline, day) + timeline.pxPerDay / 2
}

/** The day whose column holds `x`. A column owns its left edge: `x` exactly on a boundary belongs to the day on its right. Outside the timeline it carries on counting. */
export function xToDay(timeline: Timeline, x: number): Day {
  return timeline.startDay + Math.floor(x / timeline.pxPerDay + EPSILON)
}

/**
 * `dayToX` for a date as the feed writes it (`yyyy-MM-dd`) or as a day number. The screens hold dates as text; the arithmetic is on day numbers. Text that is not a day throws: a bar placed at
 * `NaN` is worse than a stack trace.
 */
export function dateToX(timeline: Timeline, date: DayString | Day): number {
  const day = typeof date === 'string' ? parseDay(date) : date
  if (day === null || !Number.isInteger(day)) throw new RangeError(`Not a day: ${JSON.stringify(date)}`)
  return dayToX(timeline, day)
}

/** The date, `yyyy-MM-dd`, whose column holds `x`: what a drop on the timeline writes. */
export function xToDate(timeline: Timeline, x: number): DayString {
  if (!Number.isFinite(x)) throw new RangeError(`Not a position: ${String(x)}`)
  return formatDay(xToDay(timeline, x))
}

/** The left edge of the column holding `x`: a pointer position snapped to a whole day. */
export function snapX(timeline: Timeline, x: number): number {
  return dayToX(timeline, xToDay(timeline, x))
}

/**
 * How many whole days a pointer moved: `dx` pixels, rounded to the nearest day, a half rounds away from zero so a drag right and the same drag left snap alike. Never negative zero (a
 * strict deep-equal tells `-0` from `0`, and `-0` would be sent as a "move" of nothing).
 */
export function deltaDaysFromPx(timeline: Timeline, dx: number): number {
  if (!Number.isFinite(dx)) return 0
  const days = Math.round(Math.abs(dx) / timeline.pxPerDay + EPSILON)
  return dx < 0 && days !== 0 ? -days : days
}

/** The rectangle of days `from` to `to`, both included. A reversed pair is read as the same span. */
export function spanRect(timeline: Timeline, from: Day, to: Day): { x: number; width: number } {
  const first = Math.min(from, to)
  const last = Math.max(from, to)
  return { x: dayToX(timeline, first), width: (last - first + 1) * timeline.pxPerDay }
}

export function containsDay(timeline: Timeline, day: Day): boolean {
  return day >= timeline.startDay && day <= timeline.endDay
}

export function clampDay(timeline: Timeline, day: Day): Day {
  return Math.min(Math.max(day, timeline.startDay), timeline.endDay)
}

/**
 * The days a horizontal scroll window shows, partly shown ones included: for drawing only the header cells and grid lines that are on screen. The window is [scrollLeft, scrollLeft + width),
 * so a column that starts exactly on its right edge has no pixel showing and is not counted.
 */
export function visibleDays(timeline: Timeline, scrollLeft: number, viewportWidth: number): { firstDay: Day; lastDay: Day } {
  const first = clampDay(timeline, xToDay(timeline, Math.max(0, scrollLeft)))
  const lastPixel = Math.max(0, scrollLeft + viewportWidth - 1e-6)
  const last = clampDay(timeline, xToDay(timeline, lastPixel))
  return { firstDay: first, lastDay: Math.max(first, last) }
}

/* ────────────────────────────────────────────────────────────────────────
 * The header
 * ──────────────────────────────────────────────────────────────────────── */

export interface HeaderCell {
  /** Unique across both rows of one timeline. */
  key: string
  label: string
  /** What a screen reader reads: the full date, the week, the month and year. */
  ariaLabel: string
  /** The days the cell covers, clipped to the timeline. */
  startDay: Day
  endDay: Day
  x: number
  width: number
  /** A day cell on a weekend. Always false for a week or month cell. */
  weekend: boolean
  /** The cell holds today. */
  today: boolean
}

export interface TimelineHeader {
  top: HeaderCell[]
  bottom: HeaderCell[]
}

export interface HeaderOptions {
  /** 0 to 6, 1 = Monday. */
  weekStart?: number
  weekendDays?: readonly number[]
  /** The day the Today marker sits on; null for none. */
  today?: Day | null
}

interface TierSpec {
  tier: 'top' | 'bottom'
  /** The first day of the cell that contains the day. */
  floor: (day: Day) => Day
  /** The first day of the cell after the one starting at the day. */
  next: (day: Day) => Day
  describe: (cellStart: Day, cellEnd: Day) => { label: string; ariaLabel: string }
  dayCells: boolean
}

function buildTier(timeline: Timeline, spec: TierSpec, options: Required<Pick<HeaderOptions, 'weekendDays'>> & Pick<HeaderOptions, 'today'>): HeaderCell[] {
  const cells: HeaderCell[] = []
  let cursor = spec.floor(timeline.startDay)
  while (cursor <= timeline.endDay) {
    const following = spec.next(cursor)
    // A header that does not advance would never finish: say so instead of freezing the page.
    if (following <= cursor) throw new RangeError(`The ${spec.tier} header did not advance past day ${cursor}`)
    const startDay = Math.max(cursor, timeline.startDay)
    const endDay = Math.min(following - 1, timeline.endDay)
    const { label, ariaLabel } = spec.describe(cursor, following - 1)
    cells.push({
      key: `${spec.tier}:${timeline.scale}:${cursor}`,
      label,
      ariaLabel,
      startDay,
      endDay,
      x: dayToX(timeline, startDay),
      width: (endDay - startDay + 1) * timeline.pxPerDay,
      weekend: spec.dayCells ? isWeekend(startDay, options.weekendDays) : false,
      today: options.today !== null && options.today !== undefined && options.today >= startDay && options.today <= endDay,
    })
    cursor = following
  }
  return cells
}

const MONTH_ROW: TierSpec = {
  tier: 'top',
  floor: startOfMonth,
  next: startOfNextMonth,
  describe: (start) => ({ label: formatMonthYear(start), ariaLabel: formatMonthYear(start) }),
  dayCells: false,
}

/** Two rows of header cells that tile the timeline exactly: the widths of each row add up to `timeline.width`. */
export function buildHeader(timeline: Timeline, options: HeaderOptions = {}): TimelineHeader {
  const weekStart = options.weekStart ?? MONDAY
  const shared = { weekendDays: options.weekendDays ?? DEFAULT_WEEKEND_DAYS, today: options.today }
  switch (timeline.scale) {
    case 'day':
      return {
        top: buildTier(timeline, MONTH_ROW, shared),
        bottom: buildTier(
          timeline,
          {
            tier: 'bottom',
            floor: (day) => day,
            next: (day) => addDays(day, 1),
            describe: (start) => ({ label: dayWords(start).day, ariaLabel: formatFull(start) }),
            dayCells: true,
          },
          shared,
        ),
      }
    case 'week':
      return {
        top: buildTier(timeline, MONTH_ROW, shared),
        bottom: buildTier(
          timeline,
          {
            tier: 'bottom',
            floor: (day) => startOfWeek(day, weekStart),
            next: (day) => addDays(day, 7),
            describe: (start) => ({ label: formatShort(start), ariaLabel: `Week of ${formatLong(start)}` }),
            dayCells: false,
          },
          shared,
        ),
      }
    case 'month':
      return {
        top: buildTier(
          timeline,
          {
            tier: 'top',
            floor: startOfYear,
            next: startOfNextYear,
            describe: (start) => ({ label: formatYear(start), ariaLabel: formatYear(start) }),
            dayCells: false,
          },
          shared,
        ),
        bottom: buildTier(
          timeline,
          {
            tier: 'bottom',
            floor: startOfMonth,
            next: startOfNextMonth,
            describe: (start) => ({ label: formatMonth(start), ariaLabel: formatMonthYear(start) }),
            dayCells: false,
          },
          shared,
        ),
      }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * Weekend bands and the Today marker
 * ──────────────────────────────────────────────────────────────────────── */

export interface Band {
  startDay: Day
  endDay: Day
  x: number
  width: number
}

/** The weekends as bands behind the rows: a Saturday and the Sunday after it are one band of two columns. Nothing is skipped (DT-22): the days stay where they are. */
export function weekendBands(timeline: Timeline, weekendDays: readonly number[] = DEFAULT_WEEKEND_DAYS): Band[] {
  const bands: Band[] = []
  let open: Day | null = null
  for (let day = timeline.startDay; day <= timeline.endDay + 1; day++) {
    const inside = day <= timeline.endDay && isWeekend(day, weekendDays)
    if (inside && open === null) open = day
    if (!inside && open !== null) {
      bands.push({ startDay: open, endDay: day - 1, x: dayToX(timeline, open), width: (day - open) * timeline.pxPerDay })
      open = null
    }
  }
  return bands
}

/** The Today marker: the column of today and its centre, or null when today is outside the timeline. */
export function todayMarker(timeline: Timeline, today: Day | null | undefined): { day: Day; x: number; centerX: number; width: number } | null {
  if (today === null || today === undefined || !containsDay(timeline, today)) return null
  return { day: today, x: dayToX(timeline, today), centerX: dayCenterX(timeline, today), width: timeline.pxPerDay }
}

/* ────────────────────────────────────────────────────────────────────────
 * Which range, which scale, "fit to range"
 * ──────────────────────────────────────────────────────────────────────── */

/** The scale whose header reads well at a given width of a day: month below 10 px, week below 28 px, else day. The midpoints between the three default widths, so a fit lands on the nearest. */
export function scaleForPxPerDay(pxPerDay: number): GanttScale {
  if (pxPerDay < 10) return 'month'
  if (pxPerDay < 28) return 'week'
  return 'day'
}

export interface FitOptions {
  /** The narrowest a day may be squeezed. Below it the range does not fit and `fits` says so. */
  minPxPerDay?: number
  maxPxPerDay?: number
}

export interface FitResult {
  /** The header that reads well at this density. */
  scale: GanttScale
  pxPerDay: number
  /** Every day of the range is on screen at once. False when even the narrowest day is too wide for the viewport. */
  fits: boolean
}

/**
 * "Fit to range": the widest day that shows `dayCount` days in `viewportWidth` pixels, never wider than a comfortable `maxPxPerDay` (a three-day project does not become 400 pixels a day) and never
 * narrower than `minPxPerDay`. Rounded DOWN to a hundredth so the fitted width cannot be a pixel over the viewport.
 */
export function fitToRange(dayCount: number, viewportWidth: number, options: FitOptions = {}): FitResult {
  const min = options.minPxPerDay ?? 1
  const max = options.maxPxPerDay ?? PX_PER_DAY.day
  if (!Number.isFinite(dayCount) || dayCount < 1) throw new RangeError('A range has at least one day')
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return { scale: scaleForPxPerDay(min), pxPerDay: min, fits: false }
  }
  const exact = Math.floor((viewportWidth / dayCount) * 100) / 100
  const pxPerDay = Math.min(max, Math.max(min, exact))
  return { scale: scaleForPxPerDay(pxPerDay), pxPerDay, fits: exact >= min }
}

/** Widen a span of days to whole cells of the scale, so the header's first and last cells are not cut: whole weeks (by `weekStart`) for week, whole months for month. */
export function alignRange(range: { startDay: Day; endDay: Day }, scale: GanttScale, weekStart: number = MONDAY): { startDay: Day; endDay: Day } {
  switch (scale) {
    case 'day':
      return { ...range }
    case 'week':
      return { startDay: startOfWeek(range.startDay, weekStart), endDay: startOfWeek(range.endDay, weekStart) + 6 }
    case 'month':
      return { startDay: startOfMonth(range.startDay), endDay: startOfNextMonth(range.endDay) - 1 }
  }
}

export interface SuggestRangeInput {
  /** The days the data covers (earliest start or due to latest due), or null when nothing is dated. */
  extent: { startDay: Day; endDay: Day } | null
  today: Day
  scale: GanttScale
  weekStart?: number
  /** Room left of the first date and right of the last. */
  padBeforeDays?: number
  padAfterDays?: number
}

/**
 * The days to draw. The data's extent with some air around it, and TODAY included: a project whose window ended in September still has to let an undated task be dropped on a day near
 * today (SP-16: the real main project's window is over). With no dated work at all, a fortnight back and two months ahead. Aligned to whole header cells.
 */
export function suggestRange(input: SuggestRangeInput): { startDay: Day; endDay: Day } {
  const before = input.padBeforeDays ?? 7
  const after = input.padAfterDays ?? 14
  const base = input.extent
    ? { startDay: Math.min(input.extent.startDay, input.today) - before, endDay: Math.max(input.extent.endDay, input.today) + after }
    : { startDay: input.today - 14, endDay: input.today + 60 }
  return alignRange(base, input.scale, input.weekStart ?? MONDAY)
}
