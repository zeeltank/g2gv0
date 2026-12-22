/**
 * THE FILTERS OF THE GANTT (the frozen interface of Docs/support-projects/briefs/B2-split.md, widened for Project Management): controlled by the host so that it can keep them in the URL.
 *
 * Kept in their own file so the toolbar, the controller and the view can all name the type without importing each other. Pure: no React, no DOM.
 *
 * ── SIX FILTERS, ONE OLD ONE ──────────────────────────────────────────────────
 *
 *   Project (several)   Workstream (several)   Person (several)   Type (several lenses)   Status (several)   Date range (from, to)      and the department the Dependencies screen has always had.
 *
 * The person, the statuses and the department are the fields a host written before the merge knows (`assigneeIds`, `statuses`, `departmentId`). The new ones are optional so that such a host,
 * which builds the object itself, still compiles and means "no filter" by leaving them out; everything in this file reads them through `listOf`.
 */

import { addDays, formatDay, parseDay, startOfMonth, startOfNextMonth, todayDay, type Day } from '@/lib/gantt/dates'
import type { DayString, GanttFeedParams, GanttInclude, GanttLens } from '@/types/gantt'

export type { GanttLens }

export interface GanttFilters {
  /** The server's ids as text; [] = everybody. */
  assigneeIds: string[]
  /** The server's words (for example 'PENDING'); [] = all. In progress is one choice in the screen however the server spells it (`IN-PROGRESS`, `IN PROGRESS`, `IN_PROGRESS`). */
  statuses: string[]
  /** One department's tasks; null = all. */
  departmentId: string | null
  /** Only these projects (the portfolio timeline); [] = every project the person may see. */
  projectIds?: string[]
  /** Only these workstreams, with the rows above them; [] = all. */
  workstreamIds?: string[]
  /** Only tasks and rows with one of these lenses; [] = all of them. */
  types?: GanttLens[]
  /** The window asked of the server, `yyyy-MM-dd`; null = the server's own default. */
  from?: DayString | null
  to?: DayString | null
}

/** No filter at all. The fields a host written before the merge does not know are left out, which reads as "none" (`listOf`, `hasRange`), so a host's own filters stay what they were. */
export const NO_GANTT_FILTERS: GanttFilters = { assigneeIds: [], statuses: [], departmentId: null }

/** An optional list as a list. */
export function listOf<T>(value: readonly T[] | undefined | null): readonly T[] {
  return value ?? []
}

/** The Type choices, in the order the screen shows them, with the words a person reads. */
export const LENS_OPTIONS: ReadonlyArray<{ value: GanttLens; label: string }> = [
  { value: 'project', label: 'Project tasks' },
  { value: 'personal', label: 'Personal tasks' },
  { value: 'assigned', label: 'Assigned tasks' },
  { value: 'ticket', label: 'Tickets' },
  { value: 'event', label: 'Events' },
  { value: 'milestone', label: 'Milestones' },
]

export const LENS_WORDS: Readonly<Record<GanttLens, string>> = Object.fromEntries(LENS_OPTIONS.map((option) => [option.value, option.label])) as Record<GanttLens, string>

/** What a lens needs asked for by name, beyond the server's default (`tickets`, `milestones`, `dependencies`). */
const LENS_NEEDS: Readonly<Partial<Record<GanttLens, GanttInclude>>> = { personal: 'unfiled', event: 'events' }

/** The three ways the server spells "in progress"; the screen has one choice for them. */
const IN_PROGRESS_SPELLINGS = ['IN-PROGRESS', 'IN PROGRESS', 'IN_PROGRESS']

export function isInProgress(status: string): boolean {
  return IN_PROGRESS_SPELLINGS.includes(status.trim().toUpperCase())
}

/** Whether a status choice is on, counting every spelling of in progress as the one choice. */
export function statusIsOn(statuses: readonly string[], value: string): boolean {
  return isInProgress(value) ? statuses.some(isInProgress) : statuses.includes(value)
}

/** The statuses with the choice turned on or off. Turning in progress off takes out every spelling of it; turning it on writes the one the server's own filter uses. */
export function toggledStatus(statuses: readonly string[], value: string): string[] {
  if (isInProgress(value)) return statuses.some(isInProgress) ? statuses.filter((status) => !isInProgress(status)) : [...statuses, 'IN-PROGRESS']
  return statuses.includes(value) ? statuses.filter((status) => status !== value) : [...statuses, value]
}

/** The same choices with each spelling of in progress folded into one, in the order they were chosen. */
export function foldedStatuses(statuses: readonly string[]): string[] {
  const out: string[] = []
  for (const status of statuses) {
    const value = isInProgress(status) ? 'IN-PROGRESS' : status
    if (!out.includes(value)) out.push(value)
  }
  return out
}

export function hasRange(filters: GanttFilters): boolean {
  return (filters.from ?? null) !== null || (filters.to ?? null) !== null
}

/** How many filters are narrowing the chart: the number on the Filters button. A group counts once however many values are chosen in it, and the two ends of a date range count once. */
export function activeFilterCount(filters: GanttFilters): number {
  return (
    (filters.assigneeIds.length > 0 ? 1 : 0) +
    (filters.statuses.length > 0 ? 1 : 0) +
    (filters.departmentId !== null && filters.departmentId !== '' ? 1 : 0) +
    (listOf(filters.projectIds).length > 0 ? 1 : 0) +
    (listOf(filters.workstreamIds).length > 0 ? 1 : 0) +
    (listOf(filters.types).length > 0 ? 1 : 0) +
    (hasRange(filters) ? 1 : 0)
  )
}

/** The list with the value in it, or without it if it was there. Order of choosing is kept. */
export function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

/* ────────────────────────────────────────────────────────────────────────
 * The date range
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * The range with one end changed. The server refuses a window that ends before it starts, so the end that was not touched follows the one that was: moving "from" past "to" takes "to" along,
 * moving "to" before "from" takes "from" along. An end that is not a day is read as no end.
 */
export function withRange(filters: GanttFilters, change: { from?: string | null; to?: string | null }): GanttFilters {
  const clean = (value: string | null | undefined): DayString | null => (typeof value === 'string' && parseDay(value) !== null ? value : null)
  let from = 'from' in change ? clean(change.from) : (filters.from ?? null)
  let to = 'to' in change ? clean(change.to) : (filters.to ?? null)
  if (from !== null && to !== null && (parseDay(from) as number) > (parseDay(to) as number)) {
    if ('from' in change && !('to' in change)) to = from
    else from = to
  }
  return { ...filters, from, to }
}

export type RangePreset = 'this-month' | 'next-3-months'

export const RANGE_PRESETS: ReadonlyArray<{ value: RangePreset; label: string }> = [
  { value: 'this-month', label: 'This month' },
  { value: 'next-3-months', label: 'Next 3 months' },
]

/**
 * The days of a preset, worked out from today (the server's own today when the feed has said it). "This month" is the first to the last day of today's month. "Next 3 months" is today to the last
 * day of the second month after this one, so it covers what is left of this month and the two after it.
 */
export function presetRange(preset: RangePreset, today: Day = todayDay()): { from: DayString; to: DayString } {
  if (preset === 'this-month') return { from: formatDay(startOfMonth(today)), to: formatDay(addDays(startOfNextMonth(today), -1)) }
  const firstOfThird = startOfNextMonth(startOfNextMonth(today))
  return { from: formatDay(today), to: formatDay(addDays(startOfNextMonth(firstOfThird), -1)) }
}

/** The preset a range is exactly, so that its button can say it is on. */
export function presetOf(filters: GanttFilters, today: Day = todayDay()): RangePreset | null {
  const from = filters.from ?? null
  const to = filters.to ?? null
  for (const { value } of RANGE_PRESETS) {
    const range = presetRange(value, today)
    if (range.from === from && range.to === to) return value
  }
  return null
}

/* ────────────────────────────────────────────────────────────────────────
 * What the filters ask of the server
 * ──────────────────────────────────────────────────────────────────────── */

/** The three the server sends when `include` is left out. */
const DEFAULT_INCLUDE: readonly GanttInclude[] = ['tickets', 'milestones', 'dependencies']

/**
 * The query the feed is asked: what the host asked for, narrowed by the filters. A filter that is empty leaves the host's own value alone (a host may pin a department or a status
 * itself); a filter that is set replaces it. The result carries nothing the person did not choose.
 *
 * Three things follow from the new filters, and nowhere else:
 *   - a project chosen on the portfolio timeline replaces "every project the person may see": the server is asked for those projects, and the person's own tasks that are in no project are not asked for
 *     unless the Personal lens is chosen (a project filter and a header of loose tasks do not belong together);
 *   - a lens that needs a source asked for by name (Events, Personal tasks) adds it to `include`, whatever the host listed, so choosing it can never come back empty for want of the word;
 *   - the date range is passed as it is; `withRange` keeps the two ends in order before they get here.
 */
export function mergeFilters(params: GanttFeedParams, filters: GanttFilters): GanttFeedParams {
  const merged: GanttFeedParams = { ...params }
  if (filters.assigneeIds.length > 0) merged.assigneeIds = [...filters.assigneeIds]
  if (filters.statuses.length > 0) merged.statuses = foldedStatuses(filters.statuses)
  if (filters.departmentId !== null && filters.departmentId !== '') merged.departmentId = filters.departmentId

  const projects = listOf(filters.projectIds)
  const lenses = listOf(filters.types)
  if (projects.length > 0) {
    merged.projectIds = [...projects]
    delete merged.projectId
    delete merged.allVisible
    if (!lenses.includes('personal') && merged.include?.includes('unfiled')) merged.include = merged.include.filter((name) => name !== 'unfiled')
  }
  if (listOf(filters.workstreamIds).length > 0) merged.workstreamIds = [...listOf(filters.workstreamIds)]
  if (lenses.length > 0) merged.types = [...lenses]
  if ((filters.from ?? null) !== null) merged.from = filters.from as DayString
  if ((filters.to ?? null) !== null) merged.to = filters.to as DayString

  const needs = lenses.map((lens) => LENS_NEEDS[lens]).filter((name): name is GanttInclude => name !== undefined)
  if (needs.length > 0) {
    const have = merged.include ?? [...DEFAULT_INCLUDE]
    const missing = needs.filter((name) => !have.includes(name))
    if (missing.length > 0) merged.include = [...have, ...missing]
  }
  return merged
}
