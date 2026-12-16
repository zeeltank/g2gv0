/**
 * Support Projects service
 * API calls for Support → Support Projects: the list, one project, create and edit, its options, its linked tickets and a main project's implementations
 * (CONTRACT section 5, D1, D3, D4).
 *
 * Written like `services/task/index.ts`: one object of small typed functions, every call carrying the three keys that identify the caller (`token`, `sub_institute_id`, `syear`),
 * which `apiClient` sends as the server reads them. The Gantt feed and the schedule routes are in `services/task` (`getGanttFeed`, `batchSchedule`) and in `./schedule` (the
 * versions that keep a 409's body); this file is only the Support Projects routes.
 *
 * Nothing here has been called against a running server: the response types follow the contract's field list and the producer's code as read on 15 Dec 2026 (`SupportProjectPresenter`,
 * `SupportProjectTickets`, `routes/support_projects.php`), and the tests answer for the server with a stub `fetch`.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { apiId } from '@/lib/gantt/model'
import type {
  ImplementationsResponse,
  SupportProjectListParams,
  SupportProjectListResponse,
  SupportProjectOptionsResponse,
  SupportProjectPayload,
  SupportProjectResponse,
  SupportProjectTicketOptionsResponse,
  SupportProjectTicketsResponse,
  TicketLinkResponse,
  WireId,
} from '@/types/support-projects'

/** The three keys that say who is asking, as the whole of this module's requests carry them. */
function caller(context: LaravelContext): Record<string, string> {
  return { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear }
}

/** An id as a piece of a path. A value that is not an id (whole digits) throws: `../x` must never become part of an address. Digits need no escaping. */
function segment(id: WireId, what: string): string {
  const clean = apiId(id)
  if (clean === null) throw new RangeError(`${what} is not an id: ${JSON.stringify(id)}`)
  return clean
}

/** An id as a query value or a body field: checked, and as plain text (the query string and the JSON do their own escaping). */
function idParam(id: WireId, what: string): string {
  const clean = apiId(id)
  if (clean === null) throw new RangeError(`${what} is not an id: ${JSON.stringify(id)}`)
  return clean
}

/** A search or filter left out when it is empty, so a cleared box asks for everything and not for the empty string. */
function present(value: string | undefined): string | null {
  const text = value?.trim()
  return text ? text : null
}

export const supportProjectsService = {
  /** The Support Projects list. Filters: search, status, customer, main project, department (CONTRACT section 5); `ProjectController::index` reads them as `customer`, `parent` and `department`. */
  list: (context: LaravelContext, params: SupportProjectListParams = {}) =>
    apiClient.get<SupportProjectListResponse>('/support-projects', {
      ...caller(context),
      ...(present(params.search) ? { search: present(params.search) as string } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.customerId !== undefined ? { customer: idParam(params.customerId, 'customerId') } : {}),
      ...(params.parentId !== undefined ? { parent: idParam(params.parentId, 'parentId') } : {}),
      ...(params.departmentId !== undefined ? { department: idParam(params.departmentId, 'departmentId') } : {}),
      ...(params.includeArchived ? { include_archived: '1' } : {}),
      page: String(params.page ?? 1),
      per_page: String(params.perPage ?? 12),
    }),

  get: (context: LaravelContext, id: WireId) => apiClient.get<SupportProjectResponse>(`/support-projects/${segment(id, 'id')}`, caller(context)),

  /** `name`, `crm_organization_id` and `manager_id` are required; everything else may be left out (a flat tenant has no departments). */
  create: (context: LaravelContext, payload: SupportProjectPayload) =>
    apiClient.post<SupportProjectResponse>('/support-projects', { ...payload, ...caller(context) }),

  /** The same body as create (`ProjectController::update` validates it the same way). */
  update: (context: LaravelContext, id: WireId, payload: SupportProjectPayload) =>
    apiClient.put<SupportProjectResponse>(`/support-projects/${segment(id, 'id')}`, { ...payload, ...caller(context) }),

  archive: (context: LaravelContext, id: WireId) =>
    apiClient.post<{ status: 1; message: string }>(`/support-projects/${segment(id, 'id')}/archive`, caller(context)),

  /** The pickers of the create form: customers (narrowed by `search`), main projects, departments, users. */
  getOptions: (context: LaravelContext, params: { search?: string } = {}) =>
    apiClient.get<SupportProjectOptionsResponse>('/support-projects/options', {
      ...caller(context),
      ...(present(params.search) ? { search: present(params.search) as string } : {}),
    }),

  /** The tickets linked to a Support Project (D3). */
  getTickets: (context: LaravelContext, id: WireId) =>
    apiClient.get<SupportProjectTicketsResponse>(`/support-projects/${segment(id, 'id')}/tickets`, caller(context)),

  /** Link a ticket. It creates no task: a ticket is shown, linked, or turned into work by the existing rule, never copied (D3). */
  linkTicket: (context: LaravelContext, id: WireId, ticketId: WireId) =>
    apiClient.post<TicketLinkResponse>(`/support-projects/${segment(id, 'id')}/tickets`, { ticket_id: idParam(ticketId, 'ticketId'), ...caller(context) }),

  unlinkTicket: (context: LaravelContext, id: WireId, ticketId: WireId) =>
    apiClient.delete<{ status: 1; message: string }>(`/support-projects/${segment(id, 'id')}/tickets/${segment(ticketId, 'ticketId')}`, caller(context)),

  /** Tickets that could be linked, narrowed by `search`; with `projectId` the ones this project may take. */
  getTicketOptions: (context: LaravelContext, params: { search?: string; projectId?: WireId } = {}) =>
    apiClient.get<SupportProjectTicketOptionsResponse>('/support-projects/ticket-options', {
      ...caller(context),
      ...(present(params.search) ? { search: present(params.search) as string } : {}),
      ...(params.projectId !== undefined ? { project_id: idParam(params.projectId, 'projectId') } : {}),
    }),

  /** A main project's Support Projects with counts and progress (D4): "Customer implementations: N active, M late". */
  getImplementations: (context: LaravelContext, projectId: WireId) =>
    apiClient.get<ImplementationsResponse>(`/task-management/projects/${segment(projectId, 'projectId')}/implementations`, caller(context)),
}
