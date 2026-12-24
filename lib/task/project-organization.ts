/**
 * The organization a project belongs to, as the project form (create and edit) holds it and sends it.
 *
 * The server already takes `crm_organization_id` on `POST /task-management/projects` and `PUT /task-management/projects/{id}`: a key that is ABSENT leaves the connection as it is, a number
 * connects the organization, and an explicit `null` removes the connection. The three rules below keep a form from ever changing what the person did not choose:
 *
 *   - the field is only trusted when the organizations list answered: a person without CRM rights (403), a server without the route (404) or a failed read says nothing about what they
 *     want, so the key is left out and the connection stays;
 *   - a new project sends the key only when an organization was chosen (the key is not sent as `null`: there is nothing to remove);
 *   - an edit always sends the current value, `null` when the person cleared it, so clearing really removes the connection.
 */

/** An organization as the form holds it: what the server calls it, and its id. */
export interface OrganizationChoice {
  id: string
  name: string
}

/** `checking`: the list has not answered yet. `ready`: it answered. `unavailable`: refused (403) or missing (404). `error`: it failed for another reason (network, server). */
export type OrganizationAvailability = 'checking' | 'ready' | 'unavailable' | 'error'

/** The status codes that say "this person cannot use the organizations list": the access is not there (403) or the route is not (404). */
export function isRefusal(reason: unknown): boolean {
  const status = (reason as { status?: unknown } | null)?.status
  return status === 403 || status === 404
}

/** What a failed read of the organizations list means for the field. */
export function availabilityAfter(reason: unknown): OrganizationAvailability {
  return isRefusal(reason) ? 'unavailable' : 'error'
}

/** The id the server wants: a whole number. An id that is not one is never sent (a bad key would be read as "remove the connection"). */
function wholeId(id: string): number | null {
  return /^\d+$/.test(id) && Number(id) > 0 ? Number(id) : null
}

/**
 * The part of the request body that carries the organization. Spread it into the body: it is `{}` (the key is absent) whenever the form has nothing to say.
 *
 * `choice` is the organization the form holds now (`null`: none, or cleared). `editing` is true when an existing project is being saved. `recordKnows` is false when the
 * project being edited did not say which organization it holds (a record without the field): the form cannot tell "none" from "not told", so it says nothing.
 */
export function organizationFields(input: { editing: boolean; availability: OrganizationAvailability; choice: OrganizationChoice | null; recordKnows?: boolean }): { crm_organization_id?: number | null } {
  const { editing, availability, choice, recordKnows = true } = input
  if (availability !== 'ready') return {}
  if (editing && !recordKnows) return {}
  if (choice === null) return editing ? { crm_organization_id: null } : {}
  const id = wholeId(choice.id)
  return id === null ? {} : { crm_organization_id: id }
}

/** What an edit starts from: the organization the project holds now, or none. */
export function organizationOf(project: { crm_organization_id: string | null; crm_organization_name: string | null } | null | undefined): OrganizationChoice | null {
  if (!project?.crm_organization_id) return null
  return { id: String(project.crm_organization_id), name: project.crm_organization_name?.trim() || 'This organization' }
}
