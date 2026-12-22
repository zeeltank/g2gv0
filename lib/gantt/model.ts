/**
 * THE GANTT'S ONE MODEL: THE WIRE FEED, CHECKED, AS ROWS THE REST OF THE CODE CAN TRUST (WP-B1 / WP-B3).
 *
 * `types/gantt.ts` says what the contract promises. This file is the one place that turns what a server actually sent into the shape every other module (layout, dependencies,
 * pending moves, intents, keyboard) is written against. The server is one deploy away from this code, and a feed that is slightly wrong must not draw a task on the wrong day or lose a row, so:
 *
 *   - ids are strings, whatever they arrived as; a row's `key` is `kind:id`, unique in the whole feed;
 *   - a date is a strict `yyyy-MM-dd` or `null` (a timestamp, a zero date or `2026-02-30` becomes `null` and is REPORTED, never read by its first ten characters);
 *   - a missing permission is a refusal: `can` that is not there means `{move: false, edit: false, link: false}`;
 *   - a row that cannot be placed (unknown kind, no id) is dropped and reported; a row whose parent cannot be found is shown at the top level and reported; a cycle of parents is broken
 *     and reported. Every row that is kept appears exactly once in the tree. Nothing is thrown for a single bad row, and a kind this code has never heard of (a later back end may add
 *     one) is such a row: it is left out and counted, and the rest of the feed is drawn;
 *   - an ongoing responsibility is dropped and reported (DT-10: never on the Gantt).
 *
 * `problems` is the list of everything that was repaired or dropped. A screen can show "3 items could not be shown"; the tests assert it; Track C's checks can feed a real server
 * answer through `normalizeFeed` and read the list to see where the server and the contract part ways.
 *
 * ── A TASK CAN APPEAR TWICE ──────────────────────────────────────────────────
 *
 * A task filed in two projects (legacy: one real case on tenant 6, SP-26 / DT-20) is two rows, one under each project, with the SAME task id. Their keys differ (`task:42` and `task:42#2`) and
 * everything about the task itself (the dates, a pending move, the "also in" chip) is keyed by `taskId`, so a move changes both rows.
 */

import type { DependencyType } from '@/types/task-management'
import type { DayString, GanttEdgeState, GanttLens, GanttRowKind, ScheduleExpected, WireId } from '@/types/gantt'
import { safeInternalHref } from '@/lib/task/task-source'
import { DEFAULT_WEEKEND_DAYS, MONDAY, normalizeWeekday, normalizeWeekdays, parseDay, todayDay, type Day } from './dates'

export type RowKey = string
export type TaskId = string

/** The two dates of a task, as `yyyy-MM-dd` text: `start` is `planned_start_date`, `due` is `task_date`. */
export interface DateWindow {
  start: DayString | null
  due: DayString | null
}

export interface GanttSource {
  /** `ongoing` or `action` where the server says. */
  kind: 'ongoing' | 'action' | null
  /** `ticket`, `calendar_event`, `lead`, ... where the server says. */
  type: string | null
  label: string
  /** A path on this site, never anything else. */
  url: string | null
}

export interface GanttAssignee {
  id: string
  name: string
  department: string | null
}

/** What makes a bar: the schedulable part of a task. A task row is one; a ticket row may carry one. */
export interface GanttTaskData {
  taskId: TaskId
  status: string
  assignee: GanttAssignee | null
  start: DayString | null
  due: DayString | null
  hasTime: boolean
  /** 0 to 100. */
  progress: number
  overdue: boolean
  source: GanttSource | null
  lock: { reason: string } | null
  can: { move: boolean; edit: boolean; link: boolean }
  /** What a write sends back as `expected`. */
  version: ScheduleExpected
  /** Every project the task is filed in, as ids (empty when it is filed in one). */
  projectIds: string[]
  /** The projects it is filed in other than the one this row sits under, with their names where the feed gives them (the "also in" chip). */
  alsoIn: Array<{ projectId: string; name: string | null }>
  /** The project this row shows the task under, and its workstream, where the feed says. */
  homeProjectId: string | null
  workstreamId: string | null
  /** Every lens the task has (`types[]`): project, personal, assigned, ticket, event, milestone. Empty from a back end that does not say. */
  lenses: GanttLens[]
}

interface RowBase {
  /** `kind:id`, with `#2`, `#3` for a task that appears more than once. Unique in the feed. */
  key: RowKey
  id: string
  parentKey: RowKey | null
  order: number
  /** The position in the feed: the tie-break of `order`. */
  index: number
  title: string
}

export interface GanttGroupRow extends RowBase {
  /** `group` is a person's header over the tasks that are filed in no project: a plain expandable row with its span and its counts. */
  kind: 'project' | 'workstream' | 'group'
  status: string | null
  start: DayString | null
  due: DayString | null
  /** The server's percentage; the Gantt never computes its own. */
  progress: number | null
  /** The arithmetic behind the percentage: items done of items counted. */
  progressBasis: { done: number; total: number } | null
  code: string | null
  /** Tasks counted under it, and how many of them are late. */
  counts: { tasks: number | null; overdue: number | null }
  /** A project that is past its due date and not finished. */
  overdue: boolean
  archived: boolean
  projectKind: 'STANDARD' | 'SUPPORT' | null
  customer: { id: string; name: string } | null
  canEdit: boolean
}

export interface GanttTaskRow extends RowBase {
  kind: 'task'
  task: GanttTaskData
}

export interface GanttTicketRow extends RowBase {
  kind: 'ticket'
  status: string
  number: string | null
  priority: string | null
  customer: { id: string; name: string } | null
  /** The viewer may not read tickets: there is no number or title, only that a ticket is here and what state it is in. */
  redacted: boolean
  /** The linked task, when the viewer may see it (D3). Its bar is drawn on this row. */
  task: GanttTaskData | null
}

export interface GanttMilestoneRow extends RowBase {
  kind: 'milestone'
  status: string
  due: DayString | null
  canMove: boolean
  lock: { reason: string } | null
  /** What a write names as the version it saw: the target date. */
  targetVersion: DayString | null
}

/** A calendar event of a project in scope. Drawn, never dragged: its dates belong to the Task Calendar. */
export interface GanttEventRow extends RowBase {
  kind: 'event'
  start: DayString | null
  due: DayString | null
  hasTime: boolean
  /** Always set: why it cannot be moved, as a sentence. */
  lock: { reason: string }
}

export type GanttRow = GanttGroupRow | GanttTaskRow | GanttTicketRow | GanttMilestoneRow | GanttEventRow

/** What the server's lock word `event` means, said as a person reads it. A reason that is already a sentence is kept. */
export const EVENT_LOCK_REASON = 'Change it in Task Calendar'

export interface GanttEdge {
  id: string
  type: DependencyType
  lagDays: number
  predecessorTaskId: TaskId
  successorTaskId: TaskId
  state: GanttEdgeState
  impliedDate: DayString | null
}

export interface GanttMeta {
  today: Day
  weekStart: number
  weekendDays: number[]
  /** A hint for "fit": the span the server says the data covers. */
  range: { startDay: Day | null; endDay: Day | null } | null
  viewerId: string | null
  /** The viewer holds a privileged role (the producer says so). */
  viewerPrivileged: boolean | null
  taskLinksEnabled: boolean
  /** What the rows were asked of, where the back end says. */
  scope: 'projects' | 'all_visible' | null
  /** The server cut the answer at its cap. */
  capped: boolean
}

export type ProblemCode =
  | 'meta'
  | 'row-kind'
  | 'row-id'
  | 'row-duplicate'
  | 'row-ongoing'
  | 'bad-date'
  | 'no-version'
  | 'no-permissions'
  | 'inverted-dates'
  | 'parent-missing'
  | 'parent-ambiguous'
  | 'parent-not-group'
  | 'parent-cycle'
  | 'edge'
  | 'unscheduled'

export interface FeedProblem {
  code: ProblemCode
  message: string
  rowKey?: RowKey
}

export interface GanttFeed {
  meta: GanttMeta
  /** Every kept row, in the order the feed gave them. */
  rows: GanttRow[]
  byKey: Map<RowKey, GanttRow>
  /** Child keys of each row (the key `null` holds the top level), sorted by `order` then position in the feed. */
  children: Map<RowKey | null, RowKey[]>
  edges: GanttEdge[]
  /** Every row key a task id is shown under (a task filed in two projects has two). */
  keysByTaskId: Map<TaskId, RowKey[]>
  /** Rows whose bar has no due date, to be dropped on a day: the tray. */
  unscheduled: RowKey[]
  problems: FeedProblem[]
}

/** The answer is not a feed at all (not an object, no `rows`). One bad row never throws; this is for an answer that is wholly wrong. */
export class GanttFeedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GanttFeedError'
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * Small readers
 * ──────────────────────────────────────────────────────────────────────── */

type Rec = Record<string, unknown>

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** An id as a string; null for anything that is not a usable id. A number must be a whole non-negative one. */
export function toId(value: unknown): string | null {
  if (typeof value === 'string') {
    const text = value.trim()
    return text === '' ? null : text
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value)
  return null
}

/**
 * An id this app SENDS: whole digits only, as a number or as text. Every id in the schema is an integer, so anything else (a row key, a path, a name, a blank) is a bug in the caller and is
 * refused before it can become part of an address, a body or a filter. `toId`, which READS ids from the server, is more forgiving.
 */
export function apiId(value: unknown): string | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? String(value) : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return /^\d+$/.test(trimmed) ? trimmed : null
  }
  return null
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === '1'
}

function percent(value: unknown): number | null {
  const raw = isRecord(value) ? value.percent : value
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  return Math.min(100, Math.max(0, raw))
}

/** Completed is the one status the Gantt treats specially (DT-13). The server may spell it in any case. */
export function isCompleted(status: string | null | undefined): boolean {
  return typeof status === 'string' && status.trim().toUpperCase() === 'COMPLETED'
}

export function rowKeyOf(kind: GanttRowKind, id: string): RowKey {
  return `${kind}:${id}`
}

export function isGroup(row: GanttRow): row is GanttGroupRow {
  return row.kind === 'project' || row.kind === 'workstream' || row.kind === 'group'
}

/** A project or a workstream: the groups a task is filed under. A person's `group` is a header only; nothing is "in" it the way a task is in a project. */
export function isScopeGroup(row: GanttRow): row is GanttGroupRow & { kind: 'project' | 'workstream' } {
  return row.kind === 'project' || row.kind === 'workstream'
}

/** The schedulable task of a row: a task row's own, a ticket row's linked task, nothing for the rest. */
export function taskOf(row: GanttRow): GanttTaskData | null {
  return row.kind === 'task' || row.kind === 'ticket' ? row.task : null
}

export interface Moveability {
  canMove: boolean
  /** Why not, in a sentence a person reads. Null when it can. */
  reason: string | null
}

/**
 * May this task's dates be changed from the Gantt, and if not, why. Three things say no, and the first that applies gives the sentence:
 * a finished task (DT-13: the route answers "Reopen it first" and the bar is not draggable), a date that something else owns (DT-11: the bar shows a lock and the server's reason), and a
 * viewer without the right to (`can.move`, DT-08). The server still decides; this is what keeps the bar from being offered.
 */
export function moveability(task: GanttTaskData): Moveability {
  if (isCompleted(task.status)) return { canMove: false, reason: 'This task is completed. Reopen it first to change its dates.' }
  if (task.lock) return { canMove: false, reason: task.lock.reason }
  if (!task.can.move) return { canMove: false, reason: 'You cannot change the dates of this task.' }
  return { canMove: true, reason: null }
}

/** An event cannot be moved from the Gantt, ever; the sentence says where it is changed. */
export function eventMoveability(row: GanttEventRow): Moveability {
  return { canMove: false, reason: row.lock.reason }
}

/** The dates a task shows, as the feed gave them. */
export function windowOf(task: GanttTaskData): DateWindow {
  return { start: task.start, due: task.due }
}

/**
 * The dates of every task in a feed, by task id: what a list that has just arrived says. It is what the pending-moves reducer is given with a `refetch` (pending.ts), which decides, task
 * by task, whether this list may be believed. A task on two rows has one entry: its rows carry the same dates.
 */
export function taskWindows(feed: GanttFeed): Map<TaskId, DateWindow> {
  const windows = new Map<TaskId, DateWindow>()
  for (const row of feed.rows) {
    const task = taskOf(row)
    if (task && !windows.has(task.taskId)) windows.set(task.taskId, windowOf(task))
  }
  return windows
}

/* ────────────────────────────────────────────────────────────────────────
 * Meta
 * ──────────────────────────────────────────────────────────────────────── */

function normalizeMeta(raw: unknown, now: Date, problems: FeedProblem[]): GanttMeta {
  const meta = isRecord(raw) ? raw : {}
  if (!isRecord(raw)) problems.push({ code: 'meta', message: 'The feed has no meta; the weekend, week start and today fall back to the defaults and this browser\'s clock.' })

  let today = parseDay(meta.today)
  if (today === null) {
    today = todayDay(now)
    if (isRecord(raw)) problems.push({ code: 'meta', message: 'meta.today is not a day (yyyy-MM-dd); this browser\'s date is used.' })
  }

  let weekStart = MONDAY
  if (meta.week_start !== undefined) {
    const parsed = normalizeWeekday(meta.week_start)
    if (parsed === null) problems.push({ code: 'meta', message: 'meta.week_start is not a weekday (0 to 6); Monday is used.' })
    else weekStart = parsed
  }

  let weekendDays: number[] = [...DEFAULT_WEEKEND_DAYS]
  if (meta.weekend_days !== undefined) {
    const parsed = normalizeWeekdays(meta.weekend_days)
    if (parsed === null) problems.push({ code: 'meta', message: 'meta.weekend_days has no weekday in it; Saturday and Sunday are used.' })
    else weekendDays = parsed
  }

  let range: GanttMeta['range'] = null
  if (isRecord(meta.range)) {
    const startDay = parseDay(meta.range.from)
    const endDay = parseDay(meta.range.to)
    if (startDay !== null || endDay !== null) range = { startDay, endDay }
  }

  const viewer = isRecord(meta.viewer) ? toId(meta.viewer.id) : null
  const privileged = isRecord(meta.viewer) && typeof meta.viewer.privileged === 'boolean' ? meta.viewer.privileged : null
  const scope = meta.scope === 'projects' || meta.scope === 'all_visible' ? meta.scope : null
  return { today, weekStart, weekendDays, range, viewerId: viewer, viewerPrivileged: privileged, taskLinksEnabled: bool(meta.task_links_enabled), scope, capped: bool(meta.capped) }
}

/* ────────────────────────────────────────────────────────────────────────
 * Rows
 * ──────────────────────────────────────────────────────────────────────── */

function dateField(value: unknown, field: string, where: string, problems: FeedProblem[], rowKey?: RowKey): DayString | null {
  if (value === null || value === undefined || value === '') return null
  if (parseDay(value) !== null) return value as DayString
  problems.push({ code: 'bad-date', rowKey, message: `${where}: ${field} is ${JSON.stringify(value)}, not a day (yyyy-MM-dd). It is read as no date.` })
  return null
}

function normalizeSource(raw: unknown): GanttSource | null {
  if (!isRecord(raw)) return null
  const kind = raw.kind === 'ongoing' || raw.kind === 'action' ? raw.kind : null
  const type = typeof raw.type === 'string' && raw.type.trim() !== '' ? raw.type.trim() : null
  const label = text(raw.label)
  const url = safeInternalHref(raw.url)
  if (kind === null && type === null && label === '' && url === null) return null
  return { kind, type, label, url }
}

function normalizeLock(raw: unknown): { reason: string } | null {
  if (raw === null || raw === undefined || raw === false) return null
  if (isRecord(raw)) return { reason: text(raw.reason, '') || 'Something else sets these dates.' }
  return null
}

/** The lock of an event: the server writes the word `event`; a sentence it writes is kept. Either way the event is locked. */
function normalizeEventLock(raw: unknown): { reason: string } {
  const reason = isRecord(raw) ? text(raw.reason) : ''
  return { reason: reason === '' || /^[a-z_]+$/.test(reason) ? EVENT_LOCK_REASON : reason }
}

function lensesOf(raw: unknown): GanttLens[] {
  if (!Array.isArray(raw)) return []
  const known: readonly GanttLens[] = ['project', 'personal', 'assigned', 'ticket', 'event', 'milestone']
  return known.filter((lens) => raw.includes(lens))
}

function normalizeTaskData(raw: Rec, where: string, problems: FeedProblem[], rowKey: RowKey): GanttTaskData | null {
  const taskId = toId(raw.id)
  if (taskId === null) return null
  const start = dateField(raw.start, 'start', where, problems, rowKey)
  const due = dateField(raw.due, 'due', where, problems, rowKey)

  let version: ScheduleExpected
  const rawVersion = raw.version
  if (isRecord(rawVersion) && ('planned_start_date' in rawVersion || 'due_date' in rawVersion)) {
    version = {
      planned_start_date: dateField(rawVersion.planned_start_date, 'version.planned_start_date', where, problems, rowKey),
      due_date: dateField(rawVersion.due_date, 'version.due_date', where, problems, rowKey),
    }
  } else {
    version = { planned_start_date: start, due_date: due }
    problems.push({ code: 'no-version', rowKey, message: `${where}: the row has no version, so the shown dates are used as what the server last stored.` })
  }

  let can = { move: false, edit: false, link: false }
  if (isRecord(raw.can)) can = { move: bool(raw.can.move), edit: bool(raw.can.edit), link: bool(raw.can.link) }
  else problems.push({ code: 'no-permissions', rowKey, message: `${where}: the row has no permissions (can), so it is read as read-only.` })

  if (start !== null && due !== null && (parseDay(start) as number) > (parseDay(due) as number)) {
    problems.push({ code: 'inverted-dates', rowKey, message: `${where}: the start (${start}) is after the due date (${due}).` })
  }

  const assignee = isRecord(raw.assignee) && toId(raw.assignee.id) !== null
    ? {
        id: toId(raw.assignee.id) as string,
        name: text(raw.assignee.name),
        department: typeof raw.assignee.department === 'string' && raw.assignee.department.trim() !== '' ? raw.assignee.department.trim() : null,
      }
    : null

  const projectIds = Array.isArray(raw.project_ids)
    ? [...new Set(raw.project_ids.map(toId).filter((id): id is string => id !== null))]
    : []
  const homeProjectId = toId(raw.project_id)
  const alsoIn = Array.isArray(raw.also_in)
    ? raw.also_in
        .filter(isRecord)
        .map((entry) => ({ projectId: toId(entry.id), name: typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : null }))
        .filter((entry): entry is { projectId: string; name: string | null } => entry.projectId !== null)
    : []

  return {
    taskId,
    status: text(raw.status, 'PENDING') || 'PENDING',
    assignee,
    start,
    due,
    hasTime: bool(raw.has_time),
    progress: percent(raw.progress) ?? 0,
    overdue: bool(raw.overdue),
    source: normalizeSource(raw.source),
    lock: normalizeLock(raw.lock),
    can,
    version,
    projectIds,
    alsoIn,
    homeProjectId,
    workstreamId: toId(raw.workstream_id),
    lenses: lensesOf(raw.types),
  }
}

interface Pending {
  row: GanttRow
  rawParent: unknown
}

function normalizeRow(raw: unknown, index: number, problems: FeedProblem[]): Pending | null {
  if (!isRecord(raw)) {
    problems.push({ code: 'row-kind', message: `Row ${index} is not an object and is left out.` })
    return null
  }
  const kind = raw.kind
  if (kind !== 'project' && kind !== 'workstream' && kind !== 'group' && kind !== 'task' && kind !== 'ticket' && kind !== 'milestone' && kind !== 'event') {
    problems.push({ code: 'row-kind', message: `Row ${index} has kind ${JSON.stringify(kind)}, which is not one of project, workstream, group, task, ticket, milestone, event. It is left out.` })
    return null
  }
  // A person's group may come without an id of its own: its key (`group:person:12`) says whose it is.
  const keyText = typeof raw.key === 'string' ? raw.key.trim() : ''
  const id = toId(raw.id) ?? (kind === 'group' && keyText !== '' ? keyText : null)
  if (id === null) {
    problems.push({ code: 'row-id', message: `Row ${index} (${kind}) has no usable id and is left out.` })
    return null
  }
  // The row's own key is what its children's `parent` names. The producer sends it; without one it is `kind:id`.
  const key = typeof raw.key === 'string' && raw.key.trim() !== '' ? raw.key.trim() : rowKeyOf(kind, id)
  const where = `${kind} ${id}`
  // The producer writes the display position in `position` and the kind in `order`; a number in `order` (the contract's wording) is read as a sibling order.
  const order = typeof raw.position === 'number' && Number.isFinite(raw.position) ? raw.position : typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : 0
  const redacted = kind === 'ticket' && (raw.redacted === true || text(raw.title) === '')
  const title = (kind === 'ticket' && redacted ? 'Support ticket' : text(raw.title)) || `Untitled ${kind}`
  const base = { key, id, parentKey: null as RowKey | null, order, index, title }

  switch (kind) {
    case 'project':
    case 'workstream':
    case 'group': {
      const customer = isRecord(raw.customer) && toId(raw.customer.id) !== null ? { id: toId(raw.customer.id) as string, name: text(raw.customer.name) } : null
      const projectKind = raw.project_kind === 'SUPPORT' || raw.project_kind === 'STANDARD' ? raw.project_kind : null
      const row: GanttGroupRow = {
        ...base,
        kind,
        status: typeof raw.status === 'string' && raw.status.trim() !== '' ? raw.status.trim() : null,
        start: dateField(raw.start, 'start', where, problems, key),
        due: dateField(raw.due, 'due', where, problems, key),
        progress: percent(raw.progress),
        progressBasis: isRecord(raw.progress_basis) && typeof raw.progress_basis.done === 'number' && typeof raw.progress_basis.total === 'number'
          ? { done: raw.progress_basis.done, total: raw.progress_basis.total }
          : null,
        code: typeof raw.code === 'string' && raw.code.trim() !== '' ? raw.code.trim() : null,
        counts: {
          tasks: isRecord(raw.counts) && typeof raw.counts.tasks === 'number' ? raw.counts.tasks : null,
          overdue: isRecord(raw.counts) && typeof raw.counts.overdue === 'number' ? raw.counts.overdue : null,
        },
        overdue: bool(raw.overdue),
        archived: bool(raw.archived),
        projectKind,
        customer,
        canEdit: isRecord(raw.can) && bool(raw.can.edit),
      }
      return { row, rawParent: raw.parent }
    }
    case 'task': {
      const task = normalizeTaskData(raw, where, problems, key)
      if (task === null) {
        problems.push({ code: 'row-id', message: `Row ${index} (task) has no usable id and is left out.` })
        return null
      }
      if (task.source?.kind === 'ongoing') {
        problems.push({ code: 'row-ongoing', rowKey: key, message: `${where} is an ongoing responsibility; it is never drawn on the Gantt and is left out.` })
        return null
      }
      return { row: { ...base, kind, task }, rawParent: raw.parent }
    }
    case 'ticket': {
      let task: GanttTaskData | null = null
      if (isRecord(raw.task)) {
        task = normalizeTaskData(raw.task, `${where} (its task)`, problems, key)
        if (task?.source?.kind === 'ongoing') {
          problems.push({ code: 'row-ongoing', rowKey: key, message: `${where}: its task is an ongoing responsibility; it is never drawn on the Gantt and the ticket is shown without it.` })
          task = null
        }
      }
      // The producer writes `ticket_no` and `organization`; `number` and `customer` are the names the contract's prose suggests, and are read as well.
      const owner = isRecord(raw.organization) ? raw.organization : isRecord(raw.customer) ? raw.customer : null
      const customer = owner && toId(owner.id) !== null ? { id: toId(owner.id) as string, name: text(owner.name) } : null
      const numberText = typeof raw.ticket_no === 'string' ? raw.ticket_no : typeof raw.number === 'string' ? raw.number : ''
      const row: GanttTicketRow = {
        ...base,
        kind,
        status: text(raw.status),
        number: numberText.trim() !== '' ? numberText.trim() : null,
        priority: typeof raw.priority === 'string' && raw.priority.trim() !== '' ? raw.priority.trim() : null,
        customer,
        redacted,
        task,
      }
      return { row, rawParent: raw.parent }
    }
    case 'milestone': {
      const row: GanttMilestoneRow = {
        ...base,
        kind,
        status: text(raw.status),
        due: dateField(raw.due, 'due', where, problems, key),
        canMove: isRecord(raw.can) && bool(raw.can.move),
        lock: normalizeLock(raw.lock),
        targetVersion: isRecord(raw.version) ? (dateField(raw.version.target_date, 'version.target_date', where, problems, key) ?? null) : null,
      }
      return { row, rawParent: raw.parent }
    }
    case 'event': {
      const start = dateField(raw.start, 'start', where, problems, key)
      const due = dateField(raw.due, 'due', where, problems, key)
      const row: GanttEventRow = { ...base, kind, start, due, hasTime: bool(raw.has_time), lock: normalizeEventLock(raw.lock) }
      return { row, rawParent: raw.parent }
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * Parents, children, the tray
 * ──────────────────────────────────────────────────────────────────────── */

function resolveParent(
  raw: unknown,
  row: GanttRow,
  byKey: ReadonlyMap<RowKey, GanttRow>,
  groupsById: ReadonlyMap<string, RowKey[]>,
  problems: FeedProblem[],
): RowKey | null {
  if (raw === null || raw === undefined || raw === '') return null

  let candidate: RowKey | null = null
  if (typeof raw === 'string' && raw.includes(':')) {
    const key = raw.trim()
    if (byKey.has(key)) candidate = key
    else {
      problems.push({ code: 'parent-missing', rowKey: row.key, message: `${row.key}: its parent ${JSON.stringify(raw)} is not in the feed; the row is shown at the top level.` })
      return null
    }
  } else {
    const id = toId(raw)
    const matches = id === null ? [] : (groupsById.get(id) ?? [])
    if (matches.length === 1) candidate = matches[0]
    else if (matches.length > 1) {
      problems.push({ code: 'parent-ambiguous', rowKey: row.key, message: `${row.key}: its parent ${JSON.stringify(raw)} matches both ${matches.join(' and ')}; the row is shown at the top level.` })
      return null
    } else {
      problems.push({ code: 'parent-missing', rowKey: row.key, message: `${row.key}: its parent ${JSON.stringify(raw)} is not in the feed; the row is shown at the top level.` })
      return null
    }
  }

  if (candidate === row.key) {
    problems.push({ code: 'parent-cycle', rowKey: row.key, message: `${row.key} is its own parent; the row is shown at the top level.` })
    return null
  }
  const parent = byKey.get(candidate)
  if (!parent || !isGroup(parent)) {
    problems.push({ code: 'parent-not-group', rowKey: row.key, message: `${row.key}: its parent ${candidate} is not a project, a workstream or a person's group; the row is shown at the top level.` })
    return null
  }
  return candidate
}

function dependencyType(value: unknown): DependencyType | null {
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return upper === 'FS' || upper === 'SS' || upper === 'FF' || upper === 'SF' ? upper : null
}

function endpointId(value: unknown): string | null {
  return isRecord(value) ? toId(value.id) : toId(value)
}

function normalizeEdges(raw: unknown, problems: FeedProblem[]): GanttEdge[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) {
    problems.push({ code: 'edge', message: 'dependencies is not a list; no dependency is drawn.' })
    return []
  }
  const edges: GanttEdge[] = []
  const seen = new Set<string>()
  raw.forEach((entry, position) => {
    if (!isRecord(entry)) {
      problems.push({ code: 'edge', message: `Dependency ${position} is not an object and is left out.` })
      return
    }
    const type = dependencyType(entry.type)
    const predecessorTaskId = endpointId(entry.predecessor)
    const successorTaskId = endpointId(entry.successor)
    const id = toId(entry.id) ?? `edge-${position}`
    if (type === null || predecessorTaskId === null || successorTaskId === null) {
      problems.push({ code: 'edge', message: `Dependency ${id} has no usable type, predecessor or successor and is left out.` })
      return
    }
    if (predecessorTaskId === successorTaskId) {
      problems.push({ code: 'edge', message: `Dependency ${id} joins task ${predecessorTaskId} to itself and is left out.` })
      return
    }
    if (seen.has(id)) {
      problems.push({ code: 'edge', message: `Dependency ${id} appears twice; the second is left out.` })
      return
    }
    seen.add(id)
    let lagDays = 0
    if (typeof entry.lag_days === 'number' && Number.isInteger(entry.lag_days)) lagDays = entry.lag_days
    else if (typeof entry.lag_days === 'string' && /^-?\d+$/.test(entry.lag_days.trim())) lagDays = Number(entry.lag_days)
    else if (entry.lag_days !== undefined && entry.lag_days !== null) problems.push({ code: 'edge', message: `Dependency ${id} has a lag that is not a whole number of days; 0 is used.` })
    const state: GanttEdgeState = entry.state === 'ok' || entry.state === 'violated' || entry.state === 'incomplete' ? entry.state : 'incomplete'
    if (entry.state !== 'ok' && entry.state !== 'violated' && entry.state !== 'incomplete') {
      problems.push({ code: 'edge', message: `Dependency ${id} has state ${JSON.stringify(entry.state)}; it is drawn as incomplete.` })
    }
    const implied = entry.implied_date === null || entry.implied_date === undefined ? null : parseDay(entry.implied_date) !== null ? (entry.implied_date as DayString) : null
    edges.push({ id, type, lagDays, predecessorTaskId, successorTaskId, state, impliedDate: implied })
  })
  return edges
}

/* ────────────────────────────────────────────────────────────────────────
 * The feed
 * ──────────────────────────────────────────────────────────────────────── */

export interface NormalizeOptions {
  /** The clock, for the fallback when the feed's own `today` is missing. */
  now?: Date
}

export function normalizeFeed(input: unknown, options: NormalizeOptions = {}): GanttFeed {
  if (!isRecord(input)) throw new GanttFeedError('The Gantt answer is not an object.')
  if (!Array.isArray(input.rows)) throw new GanttFeedError('The Gantt answer has no list of rows.')

  const problems: FeedProblem[] = []
  const meta = normalizeMeta(input.meta, options.now ?? new Date(), problems)

  // Pass 1: every row that can stand on its own, with a unique key.
  const rows: GanttRow[] = []
  const rawParents = new Map<RowKey, unknown>()
  const byKey = new Map<RowKey, GanttRow>()
  const groupsById = new Map<string, RowKey[]>()
  const occurrences = new Map<RowKey, number>()

  const addRow = (raw: unknown, index: number): void => {
    const normalized = normalizeRow(raw, index, problems)
    if (normalized === null) return
    let { row } = normalized
    const baseKey = row.key
    const count = (occurrences.get(baseKey) ?? 0) + 1
    occurrences.set(baseKey, count)
    if (count > 1) {
      if (isGroup(row) || row.kind === 'event') {
        problems.push({ code: 'row-duplicate', rowKey: baseKey, message: `${baseKey} appears more than once; the later copy is left out.` })
        return
      }
      row = { ...row, key: `${baseKey}#${count}` }
    }
    rows.push(row)
    byKey.set(row.key, row)
    rawParents.set(row.key, normalized.rawParent)
    // A bare id as a parent (the contract's wording) can only mean a project or a workstream: a person's group is always named by its key.
    if (isScopeGroup(row)) groupsById.set(row.id, [...(groupsById.get(row.id) ?? []), row.key])
  }

  input.rows.forEach((raw, index) => addRow(raw, index))

  // A task that the unscheduled list carries as a whole row but the rows do not hold is added to the rows, so it has a place in the tree and in the tray.
  if (Array.isArray(input.unscheduled)) {
    const known = new Set(rows.map((row) => taskOf(row)?.taskId).filter((id): id is string => id !== undefined))
    for (const entry of input.unscheduled as unknown[]) {
      if (!isRecord(entry) || known.has(toId(entry.id) ?? '')) continue
      problems.push({ code: 'unscheduled', message: `Task ${String(toId(entry.id))} is in the unscheduled list but not among the rows; it is added to the rows.` })
      addRow({ kind: 'task', ...entry }, rows.length)
    }
  }

  // Pass 2: parents. A parent is a project or a workstream that is in the feed.
  for (const row of rows) row.parentKey = resolveParent(rawParents.get(row.key), row, byKey, groupsById, problems)

  // A cycle never reaches a top-level row, so its rows would vanish from the tree. Walk every row up; where a walk comes back on itself, the member of that loop that came first in the feed
  // becomes a top-level row. Rows that only lead INTO a loop are not part of it and stay where they are.
  for (const row of rows) {
    const walked: RowKey[] = []
    let cursor: GanttRow | undefined = row
    while (cursor && cursor.parentKey !== null) {
      const seenAt = walked.indexOf(cursor.key)
      if (seenAt !== -1) {
        const loop = walked.slice(seenAt).map((key) => byKey.get(key) as GanttRow)
        const first = loop.reduce((best, member) => (member.index < best.index ? member : best), loop[0])
        first.parentKey = null
        problems.push({ code: 'parent-cycle', rowKey: first.key, message: `${first.key} is inside a loop of parents; the row is shown at the top level.` })
        break
      }
      walked.push(cursor.key)
      cursor = byKey.get(cursor.parentKey)
    }
  }

  const children = new Map<RowKey | null, RowKey[]>()
  for (const row of rows) {
    const list = children.get(row.parentKey) ?? []
    list.push(row.key)
    children.set(row.parentKey, list)
  }
  for (const list of children.values()) {
    list.sort((a, b) => {
      const left = byKey.get(a) as GanttRow
      const right = byKey.get(b) as GanttRow
      return left.order - right.order || left.index - right.index
    })
  }

  const keysByTaskId = new Map<TaskId, RowKey[]>()
  for (const row of rows) {
    const task = taskOf(row)
    if (task) keysByTaskId.set(task.taskId, [...(keysByTaskId.get(task.taskId) ?? []), row.key])
  }

  const edges = normalizeEdges(input.dependencies, problems)

  // The tray: every task without a due date that is not finished, from the rows and from the server's own list.
  const unscheduled: RowKey[] = []
  const inTray = new Set<RowKey>()
  const addToTray = (key: RowKey) => {
    if (inTray.has(key)) return
    inTray.add(key)
    unscheduled.push(key)
  }
  const wantsTray = (row: GanttRow): boolean => {
    const task = taskOf(row)
    return task !== null && task.due === null && !isCompleted(task.status)
  }
  if (Array.isArray(input.unscheduled)) {
    for (const entry of input.unscheduled as unknown[]) {
      const id = endpointId(entry as WireId | { id: WireId })
      const keys = id === null ? undefined : keysByTaskId.get(id)
      if (keys && keys.length > 0) {
        const row = byKey.get(keys[0]) as GanttRow
        if (!isCompleted(taskOf(row)?.status)) addToTray(keys[0])
        continue
      }
      problems.push({ code: 'unscheduled', message: `The unscheduled list names ${JSON.stringify(id)}, which is not a task among the rows; it is left out.` })
    }
  }
  for (const row of rows) if (wantsTray(row)) addToTray(row.key)

  return { meta, rows, byKey, children, edges, keysByTaskId, unscheduled, problems }
}
