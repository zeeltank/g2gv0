/**
 * Support Projects and the Gantt feed: the JSON shapes of CONTRACT.md section 5 (15 Dec 2026), as the front end reads and writes them.
 *
 * ── HOW TO READ THIS FILE ───────────────────────────────────────────────────
 *
 * No server answers these routes yet (the back end track is still building them), so every shape below comes from the field lists in the contract, not from a response. Where the contract
 * names a field, the field is typed exactly as named. Where it is silent the type says `ASSUMED:` in its comment and the question is listed in the track B1 report ("Contract questions").
 * Search for `ASSUMED:` to find every one. The place that absorbs a wrong guess is `lib/gantt/model.ts` (`normalizeFeed`), which turns this wire shape into the one model the rest of the
 * Gantt code uses; a type that turns out different on the wire changes there and nowhere else.
 *
 * Dates are dates. Every `DayString` is a local calendar day written `yyyy-MM-dd` (CONTRACT D9). It is never a timestamp, and it is never produced with a UTC conversion.
 */

import type { DependencyType, ProjectLinkedTask, ProjectMember, ProjectStatus, TaskPagination, TaskStatus } from '@/types/task-management'

/** A calendar day, `yyyy-MM-dd`, in the user's own calendar. */
export type DayString = string

/**
 * An id as it arrives. The existing task API sends ids as strings (`(string) $row->id`); a new route may send numbers. Nothing in the front end does arithmetic on an id, and the model
 * turns every id into a string at the one boundary.
 */
export type WireId = string | number

export interface IdName {
  id: WireId
  name: string
}

/* ────────────────────────────────────────────────────────────────────────
 * ENVELOPES
 * ──────────────────────────────────────────────────────────────────────── */

/** `{ status: 1, message, data }`: what `ResolvesTaskContext::ok` writes. `data` is left out by the server when it has nothing to say. */
export interface ApiOk<T> {
  status: 1
  message: string
  data: T
}

/** `{ status: 0, message, errors? }`: what `ResolvesTaskContext::fail` writes, with the HTTP status of the refusal. */
export interface ApiFailBody {
  status: 0
  message: string
  errors?: Record<string, string[]>
}

/* ────────────────────────────────────────────────────────────────────────
 * SCHEDULE: PUT /task-management/workspace/{id}/schedule and POST /task-management/schedule/batch (D5)
 * ──────────────────────────────────────────────────────────────────────── */

/** The two date keys of a schedule write. `due_date` is stored in `task.task_date`. */
export type ScheduleDateKey = 'planned_start_date' | 'due_date'

/**
 * Who asked. The contract writes `"gantt" | "calendar" | …`: the list is open. This code only ever sends `gantt`; the Task Calendar sends no `via` at all (DT-27: byte-identical to today),
 * so `calendar` is here for the server's audit text and for a later move of the Calendar onto the same field.
 */
export type ScheduleVia = 'gantt' | 'calendar'

/**
 * What the sender last saw: a compare-and-set on the DATE VALUES, not on `updated_at`, which has one-second resolution (SP-11). `null` is a value: "I believe this date is empty".
 * Both keys are always sent together, so the server compares both columns.
 */
export interface ScheduleExpected {
  planned_start_date: DayString | null
  due_date: DayString | null
}

/**
 * The body of a Gantt schedule write, before the three context keys (`token`, `sub_institute_id`, `syear`) are added.
 *
 * Only date keys, never `time_start` / `time_end` (CONTRACT D9, DT-07): a task's time of day is untouched by a move. A key that is absent is not changed.
 */
export interface ScheduleWrite {
  planned_start_date?: DayString
  due_date?: DayString
}

export interface ScheduleBody extends ScheduleWrite {
  expected?: ScheduleExpected
  via?: ScheduleVia
  /** `dependencies` asks for the derived state of the moved task's edges in the answer, so a violation shows at once (D5). */
  include?: 'dependencies'
}

/** `data.schedule` of a schedule answer: what `TaskScheduleController::resource` returns today. */
export interface ScheduleResource {
  task_id: string
  planned_start_date: DayString | null
  due_date: DayString | null
  time_start: string | null
  time_end: string | null
  estimated_hours: number | null
  actual_hours: number | null
  remaining_hours: number | null
}

export interface ScheduleData {
  schedule: ScheduleResource
  /** With `include=dependencies` the answer carries the moved task's edges in the same shape as the feed's `dependencies[]` (the contract says only "returns the derived state"; the producer, `TaskScheduleService::dependenciesOf`, was read on 15 Dec 2026: `id, type, lag_days, predecessor, successor, state, implied_date`). */
  dependencies?: GanttDependencyWire[]
}

export type ScheduleResponse = ApiOk<ScheduleData>

/** What the 409 body holds besides the message: the dates as they are now and who set them (D5). */
export interface ScheduleConflictCurrent {
  planned_start_date: DayString | null
  due_date: DayString | null
  updated_by_name: string | null
  /** A server timestamp, UTC wall clock (see `lib/task/server-time.ts`). */
  updated_at: string | null
}

/** The 409 of CONTRACT section 5: `{status: 0, code: "schedule_changed", message, current: {...}}`. */
export interface ScheduleConflictBody {
  status: 0
  code: 'schedule_changed'
  message: string
  current: ScheduleConflictCurrent
}

export interface ScheduleBatchMove extends ScheduleWrite {
  task_id: WireId
  expected?: ScheduleExpected
}

/** `POST /task-management/schedule/batch`: all moves in one transaction, all or nothing (D5, DT-16). */
export interface ScheduleBatchBody {
  via: ScheduleVia
  moves: ScheduleBatchMove[]
}

/**
 * One result per move, as `ScheduleBatchController` writes them (15 Dec 2026): `{index, task_id, ok, moved, schedule?}` on success (`moved` is false for a move that changed nothing),
 * `{index, task_id, ok: false, moved: false, status, code, message, current?}` for a move that was refused (`code` is `forbidden`, `not_found`, `validation`, `refused`,
 * `schedule_changed` with `current` when its version was stale, or `rolled_back` when it was fine but another move of the batch was not).
 */
export interface ScheduleBatchResult {
  index?: number
  task_id: WireId
  ok: boolean
  moved?: boolean
  status?: number
  code?: string
  message?: string
  /** A stale version: the dates that are stored now and who put them there. */
  current?: ScheduleConflictCurrent
  schedule?: ScheduleResource
}

export interface ScheduleBatchData {
  /** The id every audit event of the batch carries in `detail` (D11). */
  batch_id?: string
  results: ScheduleBatchResult[]
}

export type ScheduleBatchResponse = ApiOk<ScheduleBatchData>

/* ────────────────────────────────────────────────────────────────────────
 * GANTT FEED: GET /task-management/gantt (D7)
 * ──────────────────────────────────────────────────────────────────────── */

export type GanttInclude = 'tickets' | 'milestones' | 'dependencies'

/** The query of the feed, in the camelCase the screens hold. `lib/gantt/feed-query.ts` turns it into the contract's parameter names. */
export interface GanttFeedParams {
  /** One project. */
  projectId?: WireId
  /** Several projects together; sent as `project_ids[]`. */
  projectIds?: WireId[]
  /** A main project with its Support Projects (`include_children=1`). */
  includeChildren?: boolean
  /** Archived projects too (`include_archived=1`). */
  includeArchived?: boolean
  assigneeIds?: WireId[]
  /** Task statuses as the server spells them (`PENDING`, `IN-PROGRESS`, `ON HOLD`, `COMPLETED`). */
  statuses?: string[]
  departmentId?: WireId
  from?: DayString
  to?: DayString
  /** What comes with the tasks. Left out: all three (the server's default). An empty list: none of them. */
  include?: GanttInclude[]
}

export type GanttRowKind = 'project' | 'workstream' | 'task' | 'ticket' | 'milestone'

export interface GanttFeedMeta {
  /** The server's idea of today. The Today line and "overdue" use this one value so every screen agrees. */
  today: DayString
  /** 0 to 6, 1 = Monday (the Task Calendar's `firstDay`). 7 is read as Sunday. */
  week_start: number
  /** The days of rest. The contract does not number them; the producer (`GanttFeedService`, 15 Dec 2026) writes `[6, 7]`, Saturday and Sunday as ISO numbers. 0 to 6 with 0 = Sunday, as FullCalendar and JavaScript number them, is read too: 7 and 0 are both Sunday. */
  weekend_days: number[]
  /** What the rows cover: the window that was asked for, else the extent of the dated rows (null where nothing is dated). Used only as a hint for "fit". */
  range?: { from: DayString | null; to: DayString | null } | null
  viewer?: { id: WireId; name?: string | null; /** A privileged role (sees every project, may move any task). */ privileged?: boolean } | null
  /** Whether the ticket-to-task switch is on (`TASK_LINKS_ENABLED`): with it off a ticket is a row with a status and no task. */
  task_links_enabled: boolean
}

/**
 * What every row has. Read from `GanttFeedService` (15 Dec 2026), which is the producer:
 *   - `key` is `kind:id` (`task:7`) and is what the `parent` of a child names. Absent, it is built from the kind and the id.
 *   - `order` is, in the producer's rows, the KIND (`"order": "task"`: the contract's own word for the five kinds) and `position` is the number: 0, 1, 2 ... down the list, which is already
 *     in display order (a depth-first walk). A number in `order` is read as a sibling order, as the contract's wording suggests.
 *   - `parent` is the parent's key, or null for a top-level row. A bare id is read too, when exactly one project or workstream has it.
 */
export interface GanttRowCommon {
  id: WireId
  key?: string
  kind: GanttRowKind
  parent: WireId | null
  order?: number | string
  position?: number
}

/**
 * Where a task came from. The contract writes `source {kind, label, url} | null`; the producer writes `{kind, type, label, url}` with `kind` = `ongoing` or `action` and `type` = `ticket`,
 * `calendar_event`... (as `lib/task/task-source.ts` reads it). Every field is optional here. `kind: 'ongoing'` is what DT-10 keys on.
 */
export interface GanttSourceWire {
  kind?: 'ongoing' | 'action'
  type?: string | null
  id?: WireId
  label?: string | null
  url?: string | null
}

/** The fields of a task that make a bar. A ticket row embeds a smaller set of them for its linked task (D3). */
export interface GanttTaskFields {
  /** The task's own id: the one the schedule route takes. */
  id: WireId
  status: TaskStatus | string
  assignee: { id: WireId; name: string | null; department?: string | null; department_id?: WireId | null } | null
  /** `planned_start_date`. */
  start: DayString | null
  /** `task_date`, the due date. */
  due: DayString | null
  /** A time of day is set (80 of 139 real tenant-6 project tasks have one). A move never sends a time. */
  has_time: boolean
  /** 0 to 100: 0 or 100 by status, or the subtask ratio where the task has subtasks. */
  progress: number
  overdue: boolean
  /** The stored start is after the stored due date (the producer says so; the model works it out from the dates as well). */
  inverted?: boolean
  source?: GanttSourceWire | null
  /** Set when something other than the user owns the dates (a calendar event: DT-11), and by the producer for a completed task. The bar shows a lock and the reason. */
  lock?: { reason: string } | null
  can: { move: boolean; edit: boolean; link: boolean }
  /** The dates as the server last stored them: what a write sends back as `expected`. */
  version: ScheduleExpected
  /** Present when the task is filed in more than one project (D2): every project id, and `also_in` names the ones other than the row's own home. */
  project_ids?: WireId[]
  also_in?: Array<{ id: WireId; name: string | null }>
  /** The workstream the task sits in, and the project it is shown under. */
  workstream_id?: WireId | null
  project_id?: WireId | null
}

export interface GanttTaskRowWire extends GanttRowCommon, GanttTaskFields {
  kind: 'task'
  title: string
}

/** A project or a workstream: a group row. `start` and `due` are its window (the producer fills a workstream's from its tasks when it has none of its own); null for a project with no window (SP-23). */
export interface GanttGroupRowWire extends GanttRowCommon {
  kind: 'project' | 'workstream'
  title: string
  name?: string
  code?: string | null
  status?: string | null
  start: DayString | null
  due: DayString | null
  has_time?: boolean
  /** The server's percentage: the Gantt shows it and never computes its own. A `{percent, done, total}` object is read too. */
  progress?: number | { percent: number; done?: number; total?: number } | null
  progress_basis?: { done: number; total: number; source?: string } | null
  counts?: { tasks?: number; overdue?: number }
  /** A project is past its due date and not finished. */
  overdue?: boolean
  archived?: boolean
  /** Project rows only. */
  project_kind?: 'STANDARD' | 'SUPPORT'
  /** Project rows only: the customer organisation of a Support Project. */
  customer?: IdName | null
  /** Workstream rows only. */
  workstream_kind?: string
  /** Workstream rows only: the span of its tasks. */
  summary?: { start: DayString | null; due: DayString | null }
  can?: { move?: boolean; edit?: boolean; link?: boolean }
  lock?: { reason: string } | null
}

/** What a ticket's embedded task carries (D3): a bar's worth of it. */
export interface GanttTicketTaskWire {
  id: WireId
  title?: string | null
  status: TaskStatus | string
  assignee: { id: WireId; name: string | null } | null
  start: DayString | null
  due: DayString | null
  has_time: boolean
  progress: number
  overdue: boolean
  can: { move: boolean; edit: boolean; link: boolean }
  version: ScheduleExpected
}

/**
 * A ticket is a row; its linked task, when the viewer may see it, is embedded so the bar is drawn on the ticket's row (D3). A viewer without the right to read tickets gets the row with
 * `redacted: true` and no number or title.
 */
export interface GanttTicketRowWire extends GanttRowCommon {
  kind: 'ticket'
  title: string | null
  ticket_no?: string | null
  redacted?: boolean
  status: string
  priority?: string | null
  /** The customer organisation of the ticket. */
  organization?: IdName | null
  assignee?: { id: WireId; name: string | null } | null
  has_task?: boolean
  task: GanttTicketTaskWire | null
  /** The ticket row repeats its task's dates and progress (or has none); the model reads them from `task`. */
  start?: DayString | null
  due?: DayString | null
  has_time?: boolean
  progress?: number
  overdue?: boolean
  can?: { move?: boolean; edit?: boolean; link?: boolean }
  lock?: { reason: string } | null
}

/** A milestone is a point on `due` (its target date, repeated in `start`). Its `version` is its target date, not a pair. */
export interface GanttMilestoneRowWire extends GanttRowCommon {
  kind: 'milestone'
  title: string
  name?: string
  status: 'UPCOMING' | 'AT RISK' | 'COMPLETED' | string
  start?: DayString | null
  due: DayString | null
  has_time?: boolean
  progress?: number
  overdue?: boolean
  can?: { move?: boolean; edit?: boolean; link?: boolean }
  lock?: { reason: string } | null
  version?: { target_date: DayString | null }
}

export type GanttRowWire = GanttGroupRowWire | GanttTaskRowWire | GanttTicketRowWire | GanttMilestoneRowWire

/** The derived state of an edge, computed from the current dates on every read (D6). */
export type GanttEdgeState = 'ok' | 'violated' | 'incomplete'

/**
 * `dependencies[]` of the feed: `id, type, lag_days, predecessor, successor, state, implied_date`. The producer writes `predecessor` and `successor` as task ids (strings) and adds their keys
 * (`task:42`), the project, and whether the edge is blocking; the existing dependency routes send a small object with an `id`, which is read too.
 */
export interface GanttDependencyWire {
  id: WireId
  type: DependencyType
  /** Calendar days, may be negative (-365 to 365). */
  lag_days: number
  predecessor: WireId | { id: WireId }
  successor: WireId | { id: WireId }
  predecessor_key?: string
  successor_key?: string
  project_id?: WireId | null
  state: GanttEdgeState
  /** Where the successor's date should sit, from the predecessor's date, the type and the lag. Null when the dates to compute it are missing. */
  implied_date: DayString | null
  blocking?: boolean
}

export interface GanttFeedData {
  meta: GanttFeedMeta
  /** Flat, parents before children, in display order. */
  rows: GanttRowWire[]
  /** Absent when the request did not ask for `include=dependencies`. */
  dependencies?: GanttDependencyWire[]
  /** The tasks with no due date. The producer writes whole task rows (the same objects as in `rows`); an id is read too. The tray is the union of this list and the task rows that have no due date. */
  unscheduled?: Array<WireId | GanttTaskRowWire>
}

export type GanttFeedResponse = ApiOk<GanttFeedData>

/* ────────────────────────────────────────────────────────────────────────
 * SUPPORT PROJECTS: /api/support-projects (D1, D3, D4, D12)
 *
 * These are the shapes `ProjectController` (through `SupportProjectPresenter`), `SupportProjectTicketController` and `SupportProjectTickets` write (hp_erp, 15 Dec 2026), which the
 * contract's prose does not spell out. Where the producer writes more than the contract lists, the extra is here and optional.
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * One line of the Support Projects list: `id, code, name, status, customer {id,name}, parent {id,name}, manager {id,name}, departments [{id,name,primary}], start, due,
 * progress {percent,done,total}, counts {tasks,overdue,tickets_open}, can {edit}` (CONTRACT section 5), as `SupportProjectPresenter::items` writes it. `customer`, `parent` and `manager` are
 * nullable because the integrity command is written to find a Support Project without a customer, a parentless project is allowed (D1) and a manager can be removed later.
 */
export interface SupportProjectListItem {
  id: WireId
  code: string
  name: string
  status: ProjectStatus
  project_kind?: 'STANDARD' | 'SUPPORT'
  description?: string | null
  priority?: string | null
  customer: IdName | null
  crm_organization_id?: WireId | null
  parent_project_id?: WireId | null
  /** The main project: its dates come with it, so the "this project may run past it" note needs no second request. */
  parent: (IdName & { code?: string | null; start?: DayString | null; due?: DayString | null }) | null
  /** The project runs outside its main project's window: a soft note, never a refusal (D1). */
  outside_parent_window?: boolean
  manager: IdName | null
  sponsor?: IdName | null
  departments: Array<{ id: WireId; name: string | null; primary: boolean }>
  start: DayString | null
  due: DayString | null
  start_date?: DayString | null
  due_date?: DayString | null
  progress: { percent: number; done: number; total: number }
  counts: { tasks: number; overdue: number; tickets_open: number }
  members_count?: number
  archived_at?: string | null
  can: { edit: boolean }
}

/** `GET /support-projects/{id}`: the list line plus what only the detail reads (the team, the workstreams, the filed tasks). */
export interface SupportProjectDetail extends SupportProjectListItem {
  members?: ProjectMember[]
  workstreams?: Array<{ id: WireId; name: string; [column: string]: unknown }>
  task_ids?: string[]
  tasks?: ProjectLinkedTask[]
}

/** The filters the list takes: search, status, customer, main project, department (`ProjectController::index`). The three ids go out as `customer`, `parent` and `department`. */
export interface SupportProjectListParams {
  search?: string
  status?: ProjectStatus
  customerId?: WireId
  parentId?: WireId
  departmentId?: WireId
  includeArchived?: boolean
  page?: number
  perPage?: number
}

export interface SupportProjectListData {
  projects: SupportProjectListItem[]
  pagination: TaskPagination
  filters?: { statuses: string[]; priorities: string[] }
}

/**
 * `POST` and `PUT /api/support-projects`: `name`, `crm_organization_id` (on create) and `manager_id` are required; the rest is optional, and a flat tenant has no departments. The producer reads
 * the primary department from `department_id` or its alias `primary_department_id` (`normaliseDepartmentAlias`). `description`, `priority` and the dates are optional for a Support Project.
 */
export interface SupportProjectPayload {
  name: string
  crm_organization_id: WireId
  manager_id: WireId
  parent_project_id?: WireId | null
  department_ids?: WireId[]
  primary_department_id?: WireId | null
  member_ids?: WireId[]
  sponsor_id?: WireId | null
  start_date?: DayString | null
  due_date?: DayString | null
  description?: string
  priority?: 'High' | 'Medium' | 'Low'
  status?: ProjectStatus
}

/** `GET /api/support-projects/options`: what the "New Support Project" panel offers. `customers` is capped at 50 and says so in `customers_capped`. */
export interface SupportProjectOptions {
  customers: IdName[]
  customers_capped?: boolean
  main_projects: Array<IdName & { code?: string | null; status?: string | null; start?: DayString | null; due?: DayString | null }>
  departments: Array<IdName & { parent_id?: WireId | null }>
  users: Array<IdName & { department_id?: WireId | null }>
  statuses?: string[]
  priorities?: string[]
}

/** A linked ticket as the project's Tickets tab lists it (`SupportProjectTickets::listFor`). With no right to read tickets `title`, `ticket_no` and `organization` are null and `redacted` is true. */
export interface SupportProjectTicket {
  id: WireId
  ticket_no: string | null
  title: string | null
  status: string
  priority?: string | null
  organization: IdName | null
  owner: { id: WireId; name: string | null } | null
  /** The ticket has a task the viewer may see (`task_id`); linking never creates one (D3). */
  has_task: boolean
  task_id: WireId | null
  redacted: boolean
  linked_at?: string | null
}

export interface SupportProjectTicketsData {
  tickets: SupportProjectTicket[]
  viewer?: { can_read_ticket_text: boolean }
  /** With it off a ticket is a row with a status and no task (D3). */
  task_links_enabled?: boolean
}

/** `GET /api/support-projects/ticket-options?search=&project_id=`: tickets that can be linked, the project's own customer first. `linked_project` says where a ticket that is already linked sits. */
export interface SupportProjectTicketOption {
  id: WireId
  ticket_no: string | null
  title: string | null
  status: string
  priority?: string | null
  organization: IdName | null
  same_customer?: boolean
  linked_project: IdName | null
}

export interface SupportProjectTicketOptionsData {
  tickets: SupportProjectTicketOption[]
  /** More than 50 matched: the list is cut. */
  capped?: boolean
}

/** `POST /api/support-projects/{id}/tickets`: the link (201, or 200 when it was already there). */
export interface TicketLinkData {
  ticket_id: WireId
  project_id: WireId
  already_linked: boolean
}

/**
 * `GET /api/task-management/projects/{id}/implementations`: a main project's Support Projects with counts and progress (D4): "Customer implementations: N active, M late" from `summary`. Each
 * entry is a list line. `late` counts the active ones past their own due date or holding work that is.
 */
export interface ImplementationsData {
  project?: { id: WireId; code: string | null; name: string }
  summary: { total: number; active: number; late: number }
  implementations: SupportProjectListItem[]
}

/** Every Support Projects route answers in the common envelope; these are the names the client uses. */
export type SupportProjectListResponse = ApiOk<SupportProjectListData>
export type SupportProjectResponse = ApiOk<SupportProjectDetail>
export type SupportProjectOptionsResponse = ApiOk<SupportProjectOptions>
export type SupportProjectTicketsResponse = ApiOk<SupportProjectTicketsData>
export type SupportProjectTicketOptionsResponse = ApiOk<SupportProjectTicketOptionsData>
export type TicketLinkResponse = ApiOk<TicketLinkData>
export type ImplementationsResponse = ApiOk<ImplementationsData>
