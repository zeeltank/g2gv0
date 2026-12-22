/**
 * Fixtures for the Gantt tests: feeds written the way CONTRACT.md section 5 describes them.
 *
 * Nothing here is a server answer. No server answers these routes yet, so every shape is built from the contract's own field lists (`id, title, status, assignee {id,name,department}, start,
 * due, has_time, progress, overdue, source, lock, can {move,edit,link}, version {planned_start_date,due_date}`; dependencies `id, type, lag_days, predecessor, successor, state, implied_date`;
 * the 409 `{status:0, code:"schedule_changed", message, current:{...}}`). The values are the scenario of CONTRACT section 9 (the Future Varsity onboarding as a Support Project for Org A) and the
 * real numbers of SP-13 to SP-17 (most tasks carry a due date only; most edges join tasks that share a due date).
 *
 * This file is imported by tests only. It is typed against `types/gantt.ts`, so a change to the wire types that a fixture no longer satisfies is a compile error, not a green test.
 */

import type {
  DayString,
  GanttDependencyWire,
  GanttEventRowWire,
  GanttFeedData,
  GanttFeedMeta,
  GanttGroupRowWire,
  GanttMilestoneRowWire,
  GanttRowWire,
  GanttTaskFields,
  GanttTaskRowWire,
  GanttTicketRowWire,
  GanttTicketTaskWire,
  ScheduleConflictBody,
  ScheduleResource,
  WireId,
} from '@/types/gantt'

/** The day the whole scenario takes place on: a Tuesday. */
export const TODAY: DayString = '2026-12-15'

export const META: GanttFeedMeta = {
  today: TODAY,
  week_start: 1,
  weekend_days: [6, 0],
  range: { from: '2026-12-01', to: '2027-01-15' },
  viewer: { id: '63', name: 'Milan' },
  task_links_enabled: false,
}

interface TaskOptions extends Partial<Omit<GanttTaskFields, 'id'>> {
  parent?: WireId | null
  order?: number
}

/** The fields of a task as the feed writes them. `version` follows the dates unless it is given, as a server that has just read them would write it. */
export function taskFields(id: WireId, o: TaskOptions = {}): GanttTaskFields {
  const start = o.start === undefined ? null : o.start
  const due = o.due === undefined ? null : o.due
  return {
    id,
    status: o.status ?? 'PENDING',
    assignee: o.assignee === undefined ? { id: '9', name: 'Ravi Shah', department: 'Team Alpha' } : o.assignee,
    start,
    due,
    has_time: o.has_time ?? false,
    progress: o.progress ?? 0,
    overdue: o.overdue ?? false,
    source: o.source ?? null,
    lock: o.lock ?? null,
    can: o.can ?? { move: true, edit: true, link: true },
    version: o.version ?? { planned_start_date: start, due_date: due },
    ...(o.project_ids ? { project_ids: o.project_ids } : {}),
    ...(o.types ? { types: o.types } : {}),
  }
}

export function task(id: WireId, title: string, o: TaskOptions = {}): GanttTaskRowWire {
  return { kind: 'task', parent: o.parent ?? null, order: o.order ?? 0, title, ...taskFields(id, o) }
}

interface GroupOptions {
  parent?: WireId | null
  order?: number
  start?: DayString | null
  due?: DayString | null
  status?: string
  progress?: GanttGroupRowWire['progress']
  project_kind?: 'STANDARD' | 'SUPPORT'
  customer?: GanttGroupRowWire['customer']
}

export function project(id: WireId, title: string, o: GroupOptions = {}): GanttGroupRowWire {
  return {
    id, kind: 'project', parent: o.parent ?? null, order: o.order ?? 0, title,
    status: o.status ?? 'IN PROGRESS', start: o.start ?? null, due: o.due ?? null,
    progress: o.progress ?? null, project_kind: o.project_kind ?? 'STANDARD', customer: o.customer ?? null,
  }
}

export function workstream(id: WireId, title: string, o: GroupOptions = {}): GanttGroupRowWire {
  return {
    id, kind: 'workstream', parent: o.parent ?? null, order: o.order ?? 0, title,
    status: o.status ?? 'IN PROGRESS', start: o.start ?? null, due: o.due ?? null, progress: o.progress ?? null,
  }
}

/** A person's header over the tasks they have in no project: `key: group:person:<userId>`, its title their name, no parent, its window the span of its tasks. */
export function personGroup(userId: WireId, name: string, o: { order?: number; start?: DayString | null; due?: DayString | null; tasks?: number; overdue?: number } = {}): GanttGroupRowWire {
  return {
    id: String(userId), key: `group:person:${userId}`, kind: 'group', parent: null, order: o.order ?? 0, title: name,
    start: o.start ?? null, due: o.due ?? null, counts: { tasks: o.tasks ?? 0, overdue: o.overdue ?? 0 },
  }
}

/** A calendar event of a project, as the producer writes it: dates only, locked with the word `event`, nothing it can do. */
export function eventRow(id: WireId, title: string, start: DayString | null, due: DayString | null, o: { parent?: WireId | null; order?: number; lock?: string | null; has_time?: boolean } = {}): GanttEventRowWire {
  return {
    id, key: `event:${id}`, kind: 'event', parent: o.parent ?? null, order: o.order ?? 0, title, start, due,
    has_time: o.has_time ?? false,
    lock: o.lock === null ? null : { reason: o.lock ?? 'event' },
    can: { move: false, edit: false },
  }
}

export function milestone(id: WireId, title: string, due: DayString | null, o: { parent?: WireId | null; order?: number; status?: string; move?: boolean } = {}): GanttMilestoneRowWire {
  return {
    id, kind: 'milestone', parent: o.parent ?? null, order: o.order ?? 0, title,
    status: o.status ?? 'UPCOMING', due, can: { move: o.move ?? true }, lock: null,
  }
}

export function ticket(
  id: WireId,
  title: string,
  o: { parent?: WireId | null; order?: number; status?: string; number?: string; task?: GanttTicketTaskWire | GanttTaskFields | null; redacted?: boolean } = {},
): GanttTicketRowWire {
  const redacted = o.redacted ?? false
  return {
    id, kind: 'ticket', parent: o.parent ?? null, order: o.order ?? 0, title: redacted ? null : title,
    ticket_no: redacted ? null : (o.number ?? `T-${id}`), redacted,
    status: o.status ?? 'OPEN', priority: 'Medium', organization: redacted ? null : { id: '77', name: 'Org A' },
    has_task: o.task != null, task: o.task === undefined ? null : o.task,
  }
}

export function edge(id: WireId, type: GanttDependencyWire['type'], predecessor: WireId, successor: WireId, state: GanttDependencyWire['state'], o: { lag?: number; implied?: DayString | null } = {}): GanttDependencyWire {
  return { id, type, lag_days: o.lag ?? 0, predecessor, successor, state, implied_date: o.implied === undefined ? null : o.implied }
}

export function feed(rows: GanttRowWire[], o: { dependencies?: GanttDependencyWire[]; unscheduled?: GanttFeedData['unscheduled']; meta?: Partial<GanttFeedMeta> } = {}): GanttFeedData {
  return {
    meta: { ...META, ...o.meta },
    rows,
    ...(o.dependencies ? { dependencies: o.dependencies } : {}),
    ...(o.unscheduled ? { unscheduled: o.unscheduled } : {}),
  }
}

/**
 * The scenario of CONTRACT section 9: "G2G - HRMS & Task Management Implementation for Org A", a Support Project of customer Org A under the main project G2G, with the steps of the Future
 * Varsity onboarding as its tasks. Today is 15 Dec 2026.
 *
 *   project:7   G2G (main, STANDARD), window 13 Jul to 5 Sep 2026: already over (SP-16)
 *     task:520  Shared kick-off: filed here AND in the Support Project (legacy two-project task)
 *   project:31  HRMS & Task Management Implementation (SUPPORT, Org A), parent project:7, window 1 Dec 2026 to 26 Feb 2027
 *     workstream:101 Prepare
 *       task:501 Clean the source workbook      1 to 4 Dec, COMPLETED, 100 %
 *       task:502 Create institutes, centres, departments   7 to 11 Dec, IN-PROGRESS, 40 %
 *       task:503 Dry run                        due 14 Dec only, overdue (a diamond)
 *       task:504 Rehearse in a rolled-back transaction   due 18 Dec only
 *       task:505 Apply per institute            21 to 30 Dec
 *       task:510 Sign-off                       28 to 29 Dec (starts before 505 ends: violated)
 *       task:520 Shared kick-off                (also in project:7)
 *     workstream:102 Verify and hand over
 *       task:506 Verify with org check          due 6 Jan 2027 only
 *       task:507 Set reporting lines            no date at all (unscheduled)
 *       task:508 Check the directory in the browser   starts 11 Jan 2027, no due date (unscheduled)
 *       task:509 Calendar-owned date            locked by its source
 *       milestone:21 Go live                    15 Jan 2027
 *       ticket:900 "Branch switch says the delegate record is inconsistent", with task:901 (due 17 Dec)
 *       ticket:901 "Placeholder e-mails need real values", no task
 */
export function scenarioFeed(): GanttFeedData {
  const rows: GanttRowWire[] = [
    project(7, 'G2G', { start: '2026-07-13', due: '2026-09-05', order: 0 }),
    project(31, 'HRMS & Task Management Implementation', {
      parent: 'project:7', order: 0, start: '2026-12-01', due: '2027-02-26', project_kind: 'SUPPORT', customer: { id: '77', name: 'Org A' }, progress: { percent: 20, done: 1, total: 5 },
    }),
    workstream(101, 'Prepare', { parent: 'project:31', order: 0, start: '2026-12-01', due: '2026-12-31' }),
    task(501, 'Clean the source workbook', { parent: 'workstream:101', order: 0, start: '2026-12-01', due: '2026-12-04', status: 'COMPLETED', progress: 100, can: { move: false, edit: true, link: true } }),
    task(502, 'Create institutes, centres, departments', { parent: 'workstream:101', order: 1, start: '2026-12-07', due: '2026-12-11', status: 'IN-PROGRESS', progress: 40, overdue: true, has_time: true }),
    task(503, 'Dry run', { parent: 'workstream:101', order: 2, due: '2026-12-14', overdue: true }),
    task(504, 'Rehearse in a rolled-back transaction', { parent: 'workstream:101', order: 3, due: '2026-12-18' }),
    task(505, 'Apply per institute', { parent: 'workstream:101', order: 4, start: '2026-12-21', due: '2026-12-30' }),
    task(510, 'Sign-off', { parent: 'workstream:101', order: 5, start: '2026-12-28', due: '2026-12-29' }),
    task(520, 'Shared kick-off', { parent: 'workstream:101', order: 6, due: '2026-12-16', project_ids: [31, 7] }),
    workstream(102, 'Verify and hand over', { parent: 'project:31', order: 1, start: '2027-01-04', due: '2027-02-26' }),
    task(506, 'Verify with org check', { parent: 'workstream:102', order: 0, due: '2027-01-06' }),
    task(507, 'Set reporting lines', { parent: 'workstream:102', order: 1 }),
    task(508, 'Check the directory in the browser', { parent: 'workstream:102', order: 2, start: '2027-01-11' }),
    task(509, 'Calendar-owned date', {
      parent: 'workstream:102', order: 3, due: '2027-01-08', lock: { reason: 'The date is set by a calendar event.' }, can: { move: false, edit: true, link: true },
      source: { kind: 'action', type: 'calendar_event', label: 'Calendar event', url: '/module/task-management/task-calendar' },
    }),
    milestone(21, 'Go live', '2027-01-15', { parent: 'workstream:102', order: 4 }),
    ticket(900, 'Branch switch says the delegate record is inconsistent', {
      parent: 'workstream:102', order: 5, number: 'T-900', task: taskFields(901, { due: '2026-12-17', assignee: { id: '12', name: 'Meera Joshi', department: 'Team Alpha' } }),
    }),
    ticket(901, 'Placeholder e-mails need real values', { parent: 'workstream:102', order: 6, number: 'T-901' }),
    task(520, 'Shared kick-off', { parent: 'project:7', order: 0, due: '2026-12-16', project_ids: [31, 7] }),
  ]
  const dependencies: GanttDependencyWire[] = [
    edge(1, 'FS', 501, 502, 'ok', { implied: '2026-12-05' }),
    edge(2, 'FS', 502, 503, 'incomplete', { implied: '2026-12-12' }),
    edge(3, 'FS', 503, 504, 'incomplete', { implied: '2026-12-15' }),
    edge(4, 'FS', 504, 505, 'ok', { implied: '2026-12-19' }),
    edge(5, 'SS', 502, 505, 'ok', { lag: 6, implied: '2026-12-13' }),
    edge(6, 'FS', 505, 510, 'violated', { implied: '2026-12-31' }),
    edge(7, 'FS', 505, 506, 'incomplete', { implied: '2026-12-31' }),
  ]
  return feed(rows, { dependencies, unscheduled: [507, 508] })
}

/** The 409 body of CONTRACT section 5, word for word in its keys. */
export function conflictBody(o: Partial<ScheduleConflictBody['current']> = {}): ScheduleConflictBody {
  return {
    status: 0,
    code: 'schedule_changed',
    message: 'Meera Joshi changed the dates of this task while you were moving it.',
    current: { planned_start_date: '2026-12-21', due_date: '2026-12-24', updated_by_name: 'Meera Joshi', updated_at: '2026-12-15T11:42:07+00:00', ...o },
  }
}

/** `data.schedule` of a 200 answer, as `TaskScheduleController::resource` writes it today. */
export function scheduleResource(taskId: WireId, start: DayString | null, due: DayString | null): ScheduleResource {
  return {
    task_id: String(taskId), planned_start_date: start, due_date: due, time_start: null, time_end: null, estimated_hours: null, actual_hours: null, remaining_hours: null,
  }
}

/**
 * The scenario above, written the way the PRODUCER writes it: `GanttFeedService` of 15 Dec 2026 (hp_erp, Track A), field for field. This is what the real route answers, so it is the shape
 * the model is checked against, and it differs from the contract's prose in ways that matter:
 *
 *   - every row has `key` ("task:7"), `order` = the KIND, `kind`, `position` (0, 1, 2 ...: the display order) and `parent` = the parent's key;
 *   - rows come depth-first with a project's own tasks before its Support Projects, so the shared task 520 (filed in 7 and in 31) is ONE row under the lowest project id, project 7,
 *     with `project_ids` and `also_in` naming the other;
 *   - `weekend_days` is `[6, 7]` (ISO: Saturday and Sunday), `viewer` has `privileged`, `range` is the extent of the dated rows;
 *   - a ticket speaks `ticket_no` and `organization`, and may be `redacted`; its linked task is embedded without a title when redacted;
 *   - a milestone's `version` is its `target_date`; a COMPLETED task carries a `lock`;
 *   - `dependencies[]` name tasks by id and by key; `unscheduled[]` holds whole task rows.
 */
export function producerFeed(o: { redactTickets?: boolean } = {}): GanttFeedData {
  const hrms = 'HRMS & Task Management Implementation'
  const person = { id: '9', name: 'Ravi Shah', department: 'Team Alpha', department_id: '3' }
  const task = (id: number, title: string, parent: string, position: number, fields: Partial<GanttTaskRowWire> = {}): GanttTaskRowWire => {
    const start = fields.start ?? null
    const due = fields.due ?? null
    return {
      key: `task:${id}`, id: String(id), order: 'task', kind: 'task', position, parent, title, status: 'PENDING', assignee: person,
      start, due, has_time: false, inverted: false, progress: 0, overdue: false, source: null, lock: null,
      can: { move: true, edit: true, link: true }, version: { planned_start_date: start, due_date: due },
      workstream_id: parent.startsWith('workstream:') ? parent.slice('workstream:'.length) : null, project_id: parent.startsWith('project:') ? parent.slice('project:'.length) : '31',
      ...fields,
    }
  }
  const done = { reason: 'This task is completed. Reopen it first.' }
  const t520 = task(520, 'Shared kick-off', 'project:7', 1, { due: '2026-12-16', project_id: '7', workstream_id: null, project_ids: ['7', '31'], also_in: [{ id: '31', name: hrms }] })
  const t501 = task(501, 'Clean the source workbook', 'workstream:101', 4, { start: '2026-12-01', due: '2026-12-04', status: 'COMPLETED', progress: 100, lock: done, can: { move: false, edit: true, link: true } })
  const t502 = task(502, 'Create institutes, centres, departments', 'workstream:101', 5, { start: '2026-12-07', due: '2026-12-11', status: 'IN-PROGRESS', progress: 40, overdue: true, has_time: true })
  const t503 = task(503, 'Dry run', 'workstream:101', 6, { due: '2026-12-14', overdue: true })
  const t504 = task(504, 'Rehearse in a rolled-back transaction', 'workstream:101', 7, { due: '2026-12-18' })
  const t505 = task(505, 'Apply per institute', 'workstream:101', 8, { start: '2026-12-21', due: '2026-12-30' })
  const t510 = task(510, 'Sign-off', 'workstream:101', 9, { start: '2026-12-28', due: '2026-12-29' })
  const t506 = task(506, 'Verify with org check', 'workstream:102', 11, { due: '2027-01-06' })
  const t507 = task(507, 'Set reporting lines', 'workstream:102', 12)
  const t508 = task(508, 'Check the directory in the browser', 'workstream:102', 13, { start: '2027-01-11' })
  const t509 = task(509, 'Calendar-owned date', 'workstream:102', 14, {
    due: '2027-01-08', can: { move: false, edit: true, link: true },
    source: { kind: 'action', type: 'calendar_event', label: 'Calendar event', url: '/module/task-management/task-calendar' },
    lock: { reason: 'The date of this task comes from a calendar event. Change it there, and the task follows.' },
  })
  const redact = o.redactTickets === true

  const rows: GanttRowWire[] = [
    {
      key: 'project:7', id: '7', order: 'project', kind: 'project', position: 0, parent: null, title: 'G2G', name: 'G2G', code: 'PRJ-00007', status: 'IN PROGRESS', project_kind: 'STANDARD', customer: null,
      start: '2026-07-13', due: '2026-09-05', has_time: false, progress: 0, progress_basis: { done: 0, total: 1, source: 'tasks' }, counts: { tasks: 1, overdue: 0 },
      overdue: true, archived: false, can: { move: false, edit: true, link: false }, lock: null,
    },
    t520,
    {
      key: 'project:31', id: '31', order: 'project', kind: 'project', position: 2, parent: 'project:7', title: hrms, name: hrms, code: 'PRJ-00031', status: 'IN PROGRESS', project_kind: 'SUPPORT',
      customer: { id: '77', name: 'Org A' }, start: '2026-12-01', due: '2027-02-26', has_time: false, progress: 10, progress_basis: { done: 1, total: 10, source: 'tasks' },
      counts: { tasks: 10, overdue: 2 }, overdue: false, archived: false, can: { move: false, edit: true, link: false }, lock: null,
    },
    {
      key: 'workstream:101', id: '101', order: 'workstream', kind: 'workstream', position: 3, parent: 'project:31', title: 'Prepare', name: 'Prepare', code: null, status: 'IN PROGRESS',
      workstream_kind: 'DELIVERY', start: '2026-12-01', due: '2026-12-31', summary: { start: '2026-12-01', due: '2026-12-30' }, has_time: false, progress: 17,
      progress_basis: { done: 1, total: 6, source: 'tasks' }, counts: { tasks: 6 }, can: { move: false, edit: false, link: false }, lock: null,
    },
    t501, t502, t503, t504, t505, t510,
    {
      key: 'workstream:102', id: '102', order: 'workstream', kind: 'workstream', position: 10, parent: 'project:31', title: 'Verify and hand over', name: 'Verify and hand over', code: null,
      status: 'IN PROGRESS', workstream_kind: 'DELIVERY', start: '2027-01-04', due: '2027-02-26', summary: { start: '2027-01-06', due: '2027-01-08' }, has_time: false, progress: 0,
      progress_basis: { done: 0, total: 4, source: 'tasks' }, counts: { tasks: 4 }, can: { move: false, edit: false, link: false }, lock: null,
    },
    t506, t507, t508, t509,
    {
      key: 'ticket:900', id: '900', order: 'ticket', kind: 'ticket', position: 15, parent: 'project:31', title: redact ? null : 'Branch switch says the delegate record is inconsistent',
      ticket_no: redact ? null : 'T-900', redacted: redact, status: 'OPEN', priority: 'Medium', organization: redact ? null : { id: '77', name: 'Org A' },
      assignee: { id: '12', name: 'Meera Joshi' }, has_task: true,
      task: {
        id: '901', title: redact ? null : 'Look into the delegate record', status: 'PENDING', assignee: { id: '12', name: 'Meera Joshi' }, start: null, due: '2026-12-17', has_time: false,
        progress: 0, overdue: false, can: { move: true, edit: true, link: false }, version: { planned_start_date: null, due_date: '2026-12-17' },
      },
      start: null, due: '2026-12-17', has_time: false, progress: 0, overdue: false, can: { move: true, edit: false, link: false }, lock: null,
    },
    {
      key: 'ticket:901', id: '901', order: 'ticket', kind: 'ticket', position: 16, parent: 'project:31', title: redact ? null : 'Placeholder e-mails need real values',
      ticket_no: redact ? null : 'T-901', redacted: redact, status: 'OPEN', priority: 'Medium', organization: redact ? null : { id: '77', name: 'Org A' }, assignee: null, has_task: false,
      task: null, start: null, due: null, has_time: false, progress: 0, overdue: false, can: { move: false, edit: false, link: false }, lock: null,
    },
    {
      key: 'milestone:21', id: '21', order: 'milestone', kind: 'milestone', position: 17, parent: 'workstream:102', title: 'Go live', name: 'Go live', status: 'UPCOMING', start: '2027-01-15',
      due: '2027-01-15', has_time: false, progress: 0, overdue: false, can: { move: true, edit: true, link: false }, lock: null, version: { target_date: '2027-01-15' },
    },
  ]

  const edge = (id: number, type: 'FS' | 'SS', p: number, s: number, state: 'ok' | 'violated' | 'incomplete', implied: string | null, lag = 0) => ({
    id: String(id), type, lag_days: lag, predecessor: String(p), successor: String(s), predecessor_key: `task:${p}`, successor_key: `task:${s}`, project_id: '31', state, implied_date: implied,
    blocking: true,
  })
  return {
    meta: { today: TODAY, week_start: 1, weekend_days: [6, 7], range: { from: '2026-07-13', to: '2027-02-26' }, viewer: { id: '63', privileged: true }, task_links_enabled: false },
    rows,
    dependencies: [
      edge(1, 'FS', 501, 502, 'ok', '2026-12-05'),
      edge(2, 'FS', 502, 503, 'incomplete', '2026-12-12'),
      edge(3, 'FS', 503, 504, 'incomplete', '2026-12-15'),
      edge(4, 'FS', 504, 505, 'ok', '2026-12-19'),
      edge(5, 'SS', 502, 505, 'ok', '2026-12-13', 6),
      edge(6, 'FS', 505, 510, 'violated', '2026-12-31'),
      edge(7, 'FS', 505, 506, 'incomplete', '2026-12-31'),
    ],
    unscheduled: [t507, t508],
  }
}

/**
 * The feed of the portfolio timeline (`all_visible=1`, with unfiled and events), today 15 Dec 2026:
 *
 *   project:7    Alpha rollout, 1 Dec to 31 Jan
 *     workstream:70  Build
 *       task:701   Design the schema         7 to 11 Dec, in progress           lenses: project
 *       task:702   Review the schema         due 18 Dec                          lenses: project, assigned
 *       ticket:900 Login fails on mobile, its task 703 due 20 Dec               lenses: project, ticket
 *     event:55     Kickoff meeting           16 Dec, locked
 *     milestone:21 Go live                   15 Jan
 *   project:8    Beta, 10 Dec to 28 Feb
 *     task:801   Draft the plan              10 to 12 Dec
 *   group:person:12  Meera Joshi, the tasks she has in no project, 14 to 22 Dec
 *     task:901   Book travel                 due 14 Dec                          lenses: personal
 *     task:902   Renew the licence           18 to 22 Dec                        lenses: personal
 */
export function portfolioFeed(): GanttFeedData {
  const rows: GanttRowWire[] = [
    project(7, 'Alpha rollout', { start: '2026-12-01', due: '2027-01-31', order: 0 }),
    workstream(70, 'Build', { parent: 'project:7', order: 0, start: '2026-12-01', due: '2027-01-15' }),
    task(701, 'Design the schema', { parent: 'workstream:70', order: 0, start: '2026-12-07', due: '2026-12-11', status: 'IN-PROGRESS', progress: 40, types: ['project'] }),
    task(702, 'Review the schema', { parent: 'workstream:70', order: 1, due: '2026-12-18', types: ['project', 'assigned'] }),
    ticket(900, 'Login fails on mobile', { parent: 'workstream:70', order: 2, number: 'T-900', task: taskFields(703, { due: '2026-12-20', types: ['project', 'ticket'] }) }),
    eventRow(55, 'Kickoff meeting', '2026-12-16', '2026-12-16', { parent: 'project:7', order: 3 }),
    milestone(21, 'Go live', '2027-01-15', { parent: 'project:7', order: 4 }),
    project(8, 'Beta', { start: '2026-12-10', due: '2027-02-28', order: 1 }),
    task(801, 'Draft the plan', { parent: 'project:8', order: 0, start: '2026-12-10', due: '2026-12-12', types: ['project'] }),
    personGroup(12, 'Meera Joshi', { order: 2, start: '2026-12-14', due: '2026-12-22', tasks: 2 }),
    task(901, 'Book travel', { parent: 'group:person:12', order: 0, due: '2026-12-14', assignee: { id: '12', name: 'Meera Joshi', department: 'Team Alpha' }, types: ['personal'] }),
    task(902, 'Renew the licence', { parent: 'group:person:12', order: 1, start: '2026-12-18', due: '2026-12-22', assignee: { id: '12', name: 'Meera Joshi', department: 'Team Alpha' }, types: ['personal'] }),
  ]
  return feed(rows, { meta: { scope: 'all_visible', capped: false, range: { from: '2026-11-15', to: '2027-04-14' } } })
}
