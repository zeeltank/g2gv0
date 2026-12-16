/**
 * The timeline's scale and filters, and the Tasks tab's filter, as they live in the address of a project's page: `?tab=timeline&scale=month&people=12,15&status=pending,late&department=7`.
 *
 * Pure (no React, no Next), tested in lib/support-projects-ui/timeline-url.test.ts. The same rules as the list scaffold's: a value equal to its default is left out so the plain page has a
 * plain address; parameters this module does not own (`tab`) are kept untouched when it writes; anything in the address that is not one of the allowed words or not digits is dropped, never sent to the
 * server. The statuses are words with no space in them (`in-progress`), mapped to the server's own spelling (`IN-PROGRESS`) here and nowhere else.
 */

import type { GanttFilters, GanttScale } from '@/components/domain/gantt'

type ParamReader = { get(name: string): string | null }

export const SCALES: readonly GanttScale[] = ['day', 'week', 'month']
export const DEFAULT_SCALE: GanttScale = 'week'

/** The task statuses of the server and the word each has in the address. */
export const TASK_STATUS_WORDS: ReadonlyArray<{ slug: string; server: string; label: string }> = [
  { slug: 'pending', server: 'PENDING', label: 'Pending' },
  { slug: 'in-progress', server: 'IN-PROGRESS', label: 'In progress' },
  { slug: 'on-hold', server: 'ON HOLD', label: 'On hold' },
  { slug: 'completed', server: 'COMPLETED', label: 'Done' },
]

const ID = /^\d{1,18}$/

export interface TimelineState {
  scale: GanttScale
  filters: GanttFilters
}

const NO_FILTERS: GanttFilters = { assigneeIds: [], statuses: [], departmentId: null }

function ids(raw: string | null): string[] {
  const out: string[] = []
  for (const part of (raw ?? '').split(',')) {
    const id = part.trim()
    if (ID.test(id) && !out.includes(id)) out.push(id)
  }
  return out
}

/** What the address says about the timeline. */
export function readTimeline(params: ParamReader): TimelineState {
  const scale = params.get('scale')
  const statuses: string[] = []
  for (const slug of (params.get('status') ?? '').split(',')) {
    const found = TASK_STATUS_WORDS.find((item) => item.slug === slug.trim())
    if (found && !statuses.includes(found.server)) statuses.push(found.server)
  }
  const department = (params.get('department') ?? '').trim()
  return {
    scale: SCALES.includes(scale as GanttScale) ? (scale as GanttScale) : DEFAULT_SCALE,
    filters: { assigneeIds: ids(params.get('people')), statuses, departmentId: ID.test(department) ? department : null },
  }
}

/** `base` with the timeline's three parameters replaced by the non-default ones. Everything else in `base` is kept. */
export function writeTimeline(base: URLSearchParams, state: TimelineState): URLSearchParams {
  const out = new URLSearchParams(base)
  for (const name of ['scale', 'people', 'status', 'department']) out.delete(name)
  if (state.scale !== DEFAULT_SCALE && SCALES.includes(state.scale)) out.set('scale', state.scale)
  const people = state.filters.assigneeIds.filter((id) => ID.test(id))
  if (people.length > 0) out.set('people', people.join(','))
  const words = state.filters.statuses.map((server) => TASK_STATUS_WORDS.find((item) => item.server === server)?.slug).filter((slug): slug is string => !!slug)
  if (words.length > 0) out.set('status', words.join(','))
  if (state.filters.departmentId !== null && ID.test(state.filters.departmentId)) out.set('department', state.filters.departmentId)
  return out
}

export function isUnfiltered(filters: GanttFilters): boolean {
  return filters.assigneeIds.length === 0 && filters.statuses.length === 0 && filters.departmentId === null
}

export { NO_FILTERS as NO_TIMELINE_FILTERS }

/* ────────────────────────────────────────────────────────────────────────
 * The Tasks tab's filter: which tasks the table lists
 * ──────────────────────────────────────────────────────────────────────── */

export const TASK_SHOWS = ['all', 'late', 'open', 'done'] as const
export type TaskShow = (typeof TASK_SHOWS)[number]

export function readShow(params: ParamReader): TaskShow {
  const value = params.get('show')
  return (TASK_SHOWS as readonly string[]).includes(value ?? '') ? (value as TaskShow) : 'all'
}

export function writeShow(base: URLSearchParams, show: TaskShow): URLSearchParams {
  const out = new URLSearchParams(base)
  out.delete('show')
  if (show !== 'all') out.set('show', show)
  return out
}
