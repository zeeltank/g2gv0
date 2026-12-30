/**
 * Date helpers for the task detail panel. Every date on the wire is a
 * `YYYY-MM-DD` string with no time or zone, so it is read as LOCAL midnight -
 * `new Date('2026-11-27')` would be UTC midnight, and a day early west of it.
 */

import { relativeAgo } from '@/lib/task/server-time'

export function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null
  const day = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(day.getTime()) ? null : day
}

/** `27 Nov 2026`, or `fallback` when there is no date. */
export function formatDay(value: string | null | undefined, fallback = 'No date'): string {
  const day = parseDay(value)
  return day
    ? day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : fallback
}

/** `27 Nov`, for a range where the year is obvious from the end of it. */
export function formatDayShort(value: string | null | undefined, fallback = '—'): string {
  const day = parseDay(value)
  return day ? day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : fallback
}

/** `YYYY-MM-DD` in local time, `offset` days from today. */
export function localDay(offset = 0): string {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Whole days from today to `value`: negative when it has passed. Null when there is no date. */
export function daysFromToday(value: string | null | undefined): number | null {
  const day = parseDay(value)
  if (!day) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((day.getTime() - today.getTime()) / 86_400_000)
}

export type DueTone = 'overdue' | 'soon' | 'later' | 'done'

/**
 * How to label a due date. A finished task is never "overdue", a paused one (ON HOLD) is not late while it is paused (the one overdue rule, lib/task/overdue.ts), and the label
 * always carries words as well as a colour - colour alone is not a signal.
 */
export function dueBadge(due: string | null | undefined, finished: boolean, paused = false): { label: string; tone: DueTone } | null {
  if (finished) return { label: 'Done', tone: 'done' }
  const days = daysFromToday(due)
  if (days === null) return null
  if (days < 0) return paused ? { label: 'On hold', tone: 'later' } : { label: `Overdue ${Math.abs(days)}d`, tone: 'overdue' }
  if (days === 0) return { label: 'Due today', tone: 'soon' }
  if (days <= 3) return { label: `Due in ${days}d`, tone: 'soon' }
  return { label: `Due in ${days}d`, tone: 'later' }
}

/**
 * `3 min ago`, `2 h ago`, `yesterday`, else the date. A time with no zone ("2026-12-08 07:54:49") is UTC, as the server stores it: read as browser-local it
 * showed "6 h ago" for a task created a moment ago in Kolkata (see lib/task/server-time.ts).
 */
export function relativeTime(value: string | null | undefined, now: Date = new Date()): string {
  return relativeAgo(value, now)
}
