/**
 * The timeline's scale and filters as they live in the address of a page: `?scale=month&projects=3,9&workstreams=14&people=12,15&types=ticket,event&status=pending,in-progress&from=2026-12-01&to=2027-02-28&department=7`.
 *
 * Pure (no React, no Next), tested in lib/gantt-ui/timeline-url.test.ts. This is the codec of the Support Projects timeline (components/domain/support-projects/timeline-url.ts), widened to the
 * filters of the merged Gantt: the same rules. A value equal to its default is left out so the plain page has a plain address; parameters this module does not own (`tab`, `view`, `project`) are
 * kept untouched when it writes; anything in the address that is not one of the allowed words, not digits or not a real day is dropped, never sent to the server.
 *
 * The statuses are words with no space in them (`in-progress`), mapped to the server's own spelling (`IN-PROGRESS`) here and nowhere else; `in_progress` and `in progress` are read as the same word.
 * A range that ends before it starts is read as no range at all: the server refuses it, and a link that made the timeline fail is worse than one that shows the default window.
 *
 * The names this module owns, so that a host does not use them for anything else: scale, people, status, department, projects, workstreams, types, from, to.
 */

import { parseDay } from '@/lib/gantt/dates'
import { SCALES, type GanttScale } from '@/lib/gantt/scale'
import type { GanttLens } from '@/types/gantt'
import { LENS_OPTIONS, NO_GANTT_FILTERS, hasRange, listOf, type GanttFilters } from './filters'

type ParamReader = { get(name: string): string | null }

export { SCALES }
export const DEFAULT_SCALE: GanttScale = 'week'

/** The task statuses of the server and the word each has in the address. */
export const TASK_STATUS_WORDS: ReadonlyArray<{ slug: string; server: string; label: string }> = [
  { slug: 'pending', server: 'PENDING', label: 'Pending' },
  { slug: 'in-progress', server: 'IN-PROGRESS', label: 'In progress' },
  { slug: 'on-hold', server: 'ON HOLD', label: 'On hold' },
  { slug: 'completed', server: 'COMPLETED', label: 'Completed' },
]

/** The most ids of one kind an address may carry: the server's own limits (50 projects, 100 people) and a sane ceiling for the rest. */
const MAX_PROJECTS = 50
const MAX_PEOPLE = 100
const MAX_WORKSTREAMS = 100

const ID = /^\d{1,18}$/
const OWNED = ['scale', 'people', 'status', 'department', 'projects', 'workstreams', 'types', 'from', 'to'] as const

export interface TimelineState {
  scale: GanttScale
  filters: GanttFilters
}

function ids(raw: string | null, max: number): string[] {
  const out: string[] = []
  for (const part of (raw ?? '').split(',')) {
    const id = part.trim()
    if (ID.test(id) && !out.includes(id) && out.length < max) out.push(id)
  }
  return out
}

function slugOfStatus(word: string): string {
  return word.trim().toLowerCase().replace(/[\s_]+/g, '-')
}

function day(raw: string | null): string | null {
  const text = (raw ?? '').trim()
  return parseDay(text) === null ? null : text
}

/** What the address says about the timeline. */
export function readTimeline(params: ParamReader): TimelineState {
  const scale = params.get('scale')
  const statuses: string[] = []
  for (const slug of (params.get('status') ?? '').split(',')) {
    const found = TASK_STATUS_WORDS.find((item) => item.slug === slugOfStatus(slug))
    if (found && !statuses.includes(found.server)) statuses.push(found.server)
  }
  const types: GanttLens[] = []
  for (const word of (params.get('types') ?? '').split(',')) {
    const found = LENS_OPTIONS.find((item) => item.value === word.trim().toLowerCase())
    if (found && !types.includes(found.value)) types.push(found.value)
  }
  const department = (params.get('department') ?? '').trim()
  let from = day(params.get('from'))
  let to = day(params.get('to'))
  if (from !== null && to !== null && (parseDay(from) as number) > (parseDay(to) as number)) {
    from = null
    to = null
  }
  return {
    scale: SCALES.includes(scale as GanttScale) ? (scale as GanttScale) : DEFAULT_SCALE,
    filters: {
      assigneeIds: ids(params.get('people'), MAX_PEOPLE),
      statuses,
      departmentId: ID.test(department) ? department : null,
      projectIds: ids(params.get('projects'), MAX_PROJECTS),
      workstreamIds: ids(params.get('workstreams'), MAX_WORKSTREAMS),
      types,
      from,
      to,
    },
  }
}

/** `base` with the timeline's parameters replaced by the non-default ones. Everything else in `base` is kept. */
export function writeTimeline(base: URLSearchParams, state: TimelineState): URLSearchParams {
  const out = new URLSearchParams(base)
  for (const name of OWNED) out.delete(name)
  if (state.scale !== DEFAULT_SCALE && SCALES.includes(state.scale)) out.set('scale', state.scale)
  const { filters } = state
  const people = filters.assigneeIds.filter((id) => ID.test(id)).slice(0, MAX_PEOPLE)
  if (people.length > 0) out.set('people', people.join(','))
  const words = [...new Set(filters.statuses.map((status) => TASK_STATUS_WORDS.find((item) => item.slug === slugOfStatus(status))?.slug).filter((slug): slug is string => !!slug))]
  if (words.length > 0) out.set('status', words.join(','))
  if (filters.departmentId !== null && ID.test(filters.departmentId)) out.set('department', filters.departmentId)
  const projects = listOf(filters.projectIds).filter((id) => ID.test(id)).slice(0, MAX_PROJECTS)
  if (projects.length > 0) out.set('projects', projects.join(','))
  const workstreams = listOf(filters.workstreamIds).filter((id) => ID.test(id)).slice(0, MAX_WORKSTREAMS)
  if (workstreams.length > 0) out.set('workstreams', workstreams.join(','))
  const lenses = listOf(filters.types).filter((lens) => LENS_OPTIONS.some((item) => item.value === lens))
  if (lenses.length > 0) out.set('types', [...new Set(lenses)].join(','))
  const from = day(filters.from ?? null)
  const to = day(filters.to ?? null)
  if (!(from !== null && to !== null && (parseDay(from) as number) > (parseDay(to) as number))) {
    if (from !== null) out.set('from', from)
    if (to !== null) out.set('to', to)
  }
  return out
}

export function isUnfiltered(filters: GanttFilters): boolean {
  return (
    filters.assigneeIds.length === 0 &&
    filters.statuses.length === 0 &&
    filters.departmentId === null &&
    listOf(filters.projectIds).length === 0 &&
    listOf(filters.workstreamIds).length === 0 &&
    listOf(filters.types).length === 0 &&
    !hasRange(filters)
  )
}

export { NO_GANTT_FILTERS as NO_TIMELINE_FILTERS }
