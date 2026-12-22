/**
 * Project links service
 * What a Project Management project has beyond its own record: the customer implementations under it, the tickets linked to it, and the choices the "Customer implementation" part of the
 * project form offers (CONTRACT 3.3, Project Management merge, 22 Dec 2026). They are the generic `/task-management/projects/...` routes; the old `/support-projects/...` routes are not used.
 *
 * Written like `services/task/index.ts` (which is not edited for this): one object of small typed functions, every call carrying the three keys that identify the caller (`token`,
 * `sub_institute_id`, `syear`), which `apiClient` sends as the server reads them. Against a back end that does not have a route yet, `apiClient` throws an `ApiError` with status 404:
 * the screens treat that as "this section is not available" (see `isMissingRoute`), never as a failure of the page.
 *
 * The static paths (`implementation-options`, `ticket-options`) are the ones the server declares before `{id}`; an id that is not whole digits throws before a request is made, so `../x` can
 * never become part of an address.
 */

import { apiClient, ApiError } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { apiId } from '@/lib/gantt/model'
import type {
  ImplementationsResponse,
  SupportProjectOptionsResponse,
  SupportProjectTicketOptionsResponse,
  SupportProjectTicketsResponse,
  TicketLinkResponse,
} from '@/types/project-links'
import type { WireId } from '@/types/gantt'

/** The three keys that say who is asking, as the whole of this module's requests carry them. */
function caller(context: LaravelContext): Record<string, string> {
  return { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear }
}

/** An id as a piece of a path or a query value: checked, and as plain text. */
function idPart(id: WireId, what: string): string {
  const clean = apiId(id)
  if (clean === null) throw new RangeError(`${what} is not an id: ${JSON.stringify(id)}`)
  return clean
}

/** A search left out when it is empty, so a cleared box asks for everything and not for the empty string. */
function present(value: string | undefined): string | null {
  const text = value?.trim()
  return text ? text : null
}

/**
 * The server does not know this route (a front end ahead of its back end): 404, or 405 for a path that exists with another method. A section built on the route is then drawn as "not
 * available" and the rest of the page is untouched. A 404 for a project the person cannot see looks the same, and says the same thing: there is nothing to show here.
 */
export function isMissingRoute(reason: unknown): boolean {
  return reason instanceof ApiError && (reason.status === 404 || reason.status === 405)
}

export const projectLinksService = {
  /** A main project's customer implementations with counts and progress: "Customer implementations: N active, M late". */
  getImplementations: (context: LaravelContext, projectId: WireId) =>
    apiClient.get<ImplementationsResponse>(`/task-management/projects/${idPart(projectId, 'projectId')}/implementations`, caller(context)),

  /** The pickers of the "Customer implementation" part of the project form: customers (narrowed by `search`), main projects, departments, users. */
  getImplementationOptions: (context: LaravelContext, params: { search?: string } = {}) =>
    apiClient.get<SupportProjectOptionsResponse>('/task-management/projects/implementation-options', {
      ...caller(context),
      ...(present(params.search) ? { search: present(params.search) as string } : {}),
    }),

  /** The tickets linked to a project. */
  getTickets: (context: LaravelContext, projectId: WireId) =>
    apiClient.get<SupportProjectTicketsResponse>(`/task-management/projects/${idPart(projectId, 'projectId')}/tickets`, caller(context)),

  /** Link a ticket. It creates no task: a ticket is shown, linked, or turned into work by the existing rule, never copied. */
  linkTicket: (context: LaravelContext, projectId: WireId, ticketId: WireId) =>
    apiClient.post<TicketLinkResponse>(`/task-management/projects/${idPart(projectId, 'projectId')}/tickets`, { ticket_id: idPart(ticketId, 'ticketId'), ...caller(context) }),

  unlinkTicket: (context: LaravelContext, projectId: WireId, ticketId: WireId) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/projects/${idPart(projectId, 'projectId')}/tickets/${idPart(ticketId, 'ticketId')}`, caller(context)),

  /** Tickets that could be linked, narrowed by `search`; with `projectId` the ones this project may take (its customer's first). */
  getTicketOptions: (context: LaravelContext, params: { search?: string; projectId?: WireId } = {}) =>
    apiClient.get<SupportProjectTicketOptionsResponse>('/task-management/projects/ticket-options', {
      ...caller(context),
      ...(present(params.search) ? { search: present(params.search) as string } : {}),
      ...(params.projectId !== undefined ? { project_id: idPart(params.projectId, 'projectId') } : {}),
    }),
}
