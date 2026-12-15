/**
 * Runs grouped under the day they belong to, in the ORGANISATION's calendar.
 *
 * The server writes every run time three ways (`utc`, `local`, `label`) and `local` is already the organisation's own clock (`2026-12-19T01:30:00+05:30`), so its first ten
 * characters ARE the organisation's day. Grouping reads those and nothing else: no `Date`, no browser zone. A run at 20:00 UTC on 18 December sits under 19 December for an
 * office in India and under 18 December for one in New York, and each is right for its own office.
 *
 * A run is filed under when it was CREATED, because that is the column the server's `from` filter reads: "Today" then shows exactly one heading, and no run can sit under a
 * day the range excluded.
 *
 * Pure. Tested in lib/automation/grouping.test.ts.
 */

import type { AutomationRun } from '@/lib/platform/automations'
import { dayHeading, dayKeyOfLocal } from './time'

export interface DayGroup<T> {
  /** `2026-12-19`, or `unknown` for runs that carry no time at all. */
  key: string
  heading: string
  items: T[]
}

type RunTimes = Pick<AutomationRun, 'created_at' | 'scheduled_for' | 'started_at' | 'finished_at'>

/** The organisation's day of a run: when it was created, and failing that the nearest time the run does carry. */
export function runDayKey(run: RunTimes): string | null {
  for (const time of [run.created_at, run.scheduled_for, run.started_at, run.finished_at]) {
    const key = dayKeyOfLocal(time?.local)
    if (key) return key
  }

  return null
}

/**
 * Items under their day, newest day first. Inside a day the order they came in is kept (the server sends newest first), and items with no day at all go last under
 * "Unknown day" instead of disappearing. `todayKey` is today in the organisation's zone; without it the headings are written as full dates and never claim "Today".
 */
export function groupByDay<T>(items: readonly T[], dayKeyOf: (item: T) => string | null, todayKey: string | null): Array<DayGroup<T>> {
  const byDay = new Map<string, T[]>()
  for (const item of items) {
    const key = dayKeyOf(item) ?? 'unknown'
    const list = byDay.get(key)
    if (list) list.push(item)
    else byDay.set(key, [item])
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : a < b ? 1 : a > b ? -1 : 0))
    .map(([key, list]) => ({ key, heading: key === 'unknown' ? 'Unknown day' : dayHeading(key, todayKey), items: list }))
}

export function groupRunsByDay<T extends RunTimes>(runs: readonly T[], todayKey: string | null): Array<DayGroup<T>> {
  return groupByDay(runs, runDayKey, todayKey)
}
