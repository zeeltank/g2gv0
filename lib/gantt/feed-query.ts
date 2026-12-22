/**
 * The query of the Gantt feed: `GET /task-management/gantt` (CONTRACT section 5, D7), written in the contract's parameter names.
 *
 * `apiClient.get` takes `Record<string, string>`, which cannot say "the same name twice". PHP reads `project_ids[0]=7&project_ids[1]=9` as the array `[7, 9]` exactly as it reads
 * `project_ids[]=7&project_ids[]=9`, so a list is sent with its position in the key. A value is never dropped silently: a filter that fell away would widen the answer to people and work the
 * person did not ask for, so an id or a day that is not one is a thrown `GanttQueryError`, a programming error to be seen in a test, not a request to be sent.
 */

import type { LaravelContext } from '@/lib/laravel-context'
import type { GanttFeedParams, GanttInclude, GanttLens, WireId } from '@/types/gantt'
import { parseDay } from './dates'
import { apiId } from './model'

export class GanttQueryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GanttQueryError'
  }
}

/** The order `include` is written in, so the same request is always the same text. */
const INCLUDE_ORDER: readonly GanttInclude[] = ['tickets', 'milestones', 'dependencies', 'unfiled', 'events']

/** The lenses of `types[]`, in the order they are written. A word that is not one of these is a bug in the caller. */
export const LENS_ORDER: readonly GanttLens[] = ['project', 'personal', 'assigned', 'ticket', 'event', 'milestone']

function ids(values: ReadonlyArray<WireId | undefined | null>, what: string): string[] {
  const out: string[] = []
  for (const value of values) {
    if (value === undefined || value === null) continue
    const id = apiId(value)
    if (id === null) throw new GanttQueryError(`${what} must be a whole number, got ${JSON.stringify(value)}.`)
    if (!out.includes(id)) out.push(id)
  }
  return out
}

function day(value: string, what: string): string {
  if (parseDay(value) === null) throw new GanttQueryError(`${what} must be a day written yyyy-MM-dd, got ${JSON.stringify(value)}.`)
  return value
}

/** The query string parameters of one Gantt feed request, with the three that identify the caller (`token`, `sub_institute_id`, `syear`). */
export function ganttFeedQuery(context: LaravelContext, params: GanttFeedParams = {}): Record<string, string> {
  const query: Record<string, string> = { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear }

  // One project is `project_id`; several together are `project_ids[n]`.
  const projects = ids([params.projectId, ...(params.projectIds ?? [])], 'A project id')
  if (projects.length === 1) query.project_id = projects[0]
  else projects.forEach((id, position) => { query[`project_ids[${position}]`] = id })
  if (params.includeChildren === true) query.include_children = '1'
  if (params.includeArchived === true) query.include_archived = '1'
  // Every project the viewer may see: a third way to say what to draw. An old back end does not know it and answers its own "Choose a project, a person or a department".
  if (params.allVisible === true) query.all_visible = '1'
  ids(params.workstreamIds ?? [], 'A workstream id').forEach((id, position) => { query[`workstream_id[${position}]`] = id })
  if (params.types !== undefined) {
    const lenses = [...new Set(params.types)]
    const known = LENS_ORDER.filter((lens) => lenses.includes(lens))
    if (known.length !== lenses.length) throw new GanttQueryError(`types may hold ${LENS_ORDER.join(', ')} only.`)
    known.forEach((lens, position) => { query[`types[${position}]`] = lens })
  }

  ids(params.assigneeIds ?? [], 'An assignee id').forEach((id, position) => { query[`assignee_id[${position}]`] = id })
  const statuses = [...new Set((params.statuses ?? []).map((status) => status.trim()).filter((status) => status !== ''))]
  statuses.forEach((status, position) => { query[`status[${position}]`] = status })

  if (params.departmentId !== undefined && params.departmentId !== null && String(params.departmentId).trim() !== '') {
    const department = ids([params.departmentId], 'A department id')[0]
    query.department_id = department
  }

  if (params.from !== undefined) query.from = day(params.from, 'from')
  if (params.to !== undefined) query.to = day(params.to, 'to')
  if (params.from !== undefined && params.to !== undefined && (parseDay(params.from) as number) > (parseDay(params.to) as number)) {
    throw new GanttQueryError('from cannot be after to.')
  }

  // Left out, the server sends all three; `none` asks for none of them.
  if (params.include !== undefined) {
    const wanted = INCLUDE_ORDER.filter((name) => params.include?.includes(name))
    if (wanted.length !== new Set(params.include).size) throw new GanttQueryError(`include may hold ${INCLUDE_ORDER.join(', ')} only.`)
    query.include = wanted.length === 0 ? 'none' : wanted.join(',')
  }
  return query
}
