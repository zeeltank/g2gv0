/**
 * Fixtures of the Gantt component tests, built on the producer-shaped scenario of lib/gantt/fixtures.ts (which is typed against the wire types).
 *
 * `scenario()` is the feed of CONTRACT section 9: due-only tasks (most of them, SP-13), a task with a start and a due date, a completed one, a late one, a task in two projects, a locked one, a
 * milestone, a ticket with a task and a ticket without, three kinds of edge and one broken. `extras()` adds what the scenario lacks: a one-day task and a project with no window.
 */

import type { GanttFeedData, GanttGroupRowWire, GanttRowWire, GanttTaskRowWire } from '../../types/support-projects'
import { producerFeed } from '../gantt/fixtures'

export function scenario(): GanttFeedData {
  return producerFeed()
}

const person = { id: '9', name: 'Ravi Shah', department: 'Team Alpha', department_id: '3' }

export function taskRow(id: number, title: string, parent: string, position: number, fields: Partial<GanttTaskRowWire> = {}): GanttTaskRowWire {
  const start = fields.start ?? null
  const due = fields.due ?? null
  return {
    key: `task:${id}`, id: String(id), order: 'task', kind: 'task', position, parent, title, status: 'PENDING', assignee: person,
    start, due, has_time: false, inverted: false, progress: 0, overdue: false, source: null, lock: null,
    can: { move: true, edit: true, link: true }, version: { planned_start_date: start, due_date: due },
    workstream_id: null, project_id: '31',
    ...fields,
  }
}

export function groupRow(kind: 'project' | 'workstream', id: number, title: string, parent: string | null, position: number, fields: Partial<GanttGroupRowWire> = {}): GanttGroupRowWire {
  return {
    key: `${kind}:${id}`, id: String(id), order: kind, kind, position, parent, title, name: title, code: null, status: 'IN PROGRESS', start: null, due: null,
    has_time: false, progress: 0, progress_basis: { done: 0, total: 0, source: 'tasks' }, counts: { tasks: 0, overdue: 0 }, overdue: false, archived: false,
    can: { move: false, edit: false, link: false }, lock: null, ...fields,
  }
}

/**
 * The scenario plus a project that has no window, a task that lasts one day (601), a late two-day task (602), a task in progress that is not late (603) and one on hold (604). They are
 * the states the scenario lacks: with these the four statuses and "late" are all on one screen.
 */
export function extras(): GanttFeedData {
  const base = producerFeed()
  const rows: GanttRowWire[] = [
    ...base.rows,
    groupRow('project', 40, 'Roll-out for Org B', null, 18, { project_kind: 'SUPPORT' }),
    taskRow(601, 'Confirm the contract', 'project:40', 19, { start: '2026-12-22', due: '2026-12-22' }),
    taskRow(602, 'Send the welcome pack', 'project:40', 20, { start: '2026-12-10', due: '2026-12-11', overdue: true }),
    taskRow(603, 'Train the first group', 'project:40', 21, { start: '2026-12-16', due: '2026-12-18', status: 'IN-PROGRESS', progress: 50 }),
    taskRow(604, 'Wait for the data-sharing form', 'project:40', 22, { start: '2026-12-17', due: '2026-12-24', status: 'ON HOLD' }),
  ]
  return { ...base, rows }
}

/** `count` dated tasks in one workstream, for the windowing tests. */
export function bigFeed(count: number): GanttFeedData {
  const base = producerFeed()
  const rows: GanttRowWire[] = [
    groupRow('project', 90, 'Large roll-out', null, 0, { project_kind: 'SUPPORT', start: '2026-12-01', due: '2027-02-26' }),
    groupRow('workstream', 91, 'Everything', 'project:90', 1),
  ]
  for (let index = 0; index < count; index += 1) {
    const day = 1 + (index % 28)
    const month = 12 + Math.floor((index % 56) / 28)
    const iso = (d: number, m: number) => `${m > 12 ? 2027 : 2026}-${String(m > 12 ? m - 12 : m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    rows.push(taskRow(1000 + index, `Task number ${index + 1}`, 'workstream:91', 2 + index, { due: iso(day, month) }))
  }
  return { meta: base.meta, rows, dependencies: [], unscheduled: [] }
}
