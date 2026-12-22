import type { DayString, IdName, WireId, ApiOk } from '@/types/gantt'
import type { ProjectLinkedTask, ProjectMember, ProjectStatus, TaskPagination } from '@/types/task-management'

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
