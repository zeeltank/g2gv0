/**
 * The addresses of the Support Projects screens and of the screens they link to. The menu rows are matched by `access_link` (the same string), never by id (CONTRACT D12).
 */

/** The list, and the base of a project's page: `/module/crm/support/projects/12`. */
export const PROJECTS_PATH = '/module/crm/support/projects'
export const TICKETS_PATH = '/module/crm/support/tickets'
export const ORGANISATIONS_PATH = '/module/crm/support/organizations'
/** Projects & Workstreams, where a main project is opened. It keeps the open project in memory and has no address of its own for one (see `crm-projects-tab.tsx`). */
export const MAIN_PROJECTS_PATH = '/module/task-management/projects-and-workstreams'

const digits = (id: string | number): string => {
  const text = String(id).trim()
  if (!/^\d+$/.test(text)) throw new RangeError(`Not an id: ${JSON.stringify(id)}`)
  return text
}

export const projectHref = (id: string | number): string => `${PROJECTS_PATH}/${digits(id)}`
export const organisationHref = (id: string | number): string => `${ORGANISATIONS_PATH}/${digits(id)}`
export const ticketHref = (id: string | number): string => `${TICKETS_PATH}/${digits(id)}`
/** A main project: the Projects screen, told which project to open (`?project=`). */
export const mainProjectHref = (id: string | number): string => `${MAIN_PROJECTS_PATH}?project=${digits(id)}`
