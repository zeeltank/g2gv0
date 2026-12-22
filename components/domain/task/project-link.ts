/**
 * The addresses of Project Management's own screen and of the screens it links to, and what `?project=` and `?view=` mean on it.
 *
 * Projects & Workstreams keeps the open project in memory and has no address of its own for one (see `crm-projects-tab.tsx`), so a link to a project is the list's address told which project to
 * open: `?project=7`. The menu rows are matched by `access_link` (the same string), never by id.
 */

/** Projects & Workstreams, where every project (and every customer implementation) is opened. */
export const MAIN_PROJECTS_PATH = '/module/task-management/projects-and-workstreams'
/** Support → Tickets: where a linked ticket opens, and the menu row whose view right "Link ticket" needs. */
export const TICKETS_PATH = '/module/crm/support/tickets'

const digits = (id: string | number): string => {
  const text = String(id).trim()
  if (!/^\d+$/.test(text)) throw new RangeError(`Not an id: ${JSON.stringify(id)}`)
  return text
}

/** A project: the Projects screen, told which project to open (`?project=`). Throws for anything that is not whole digits, so `../x` can never become part of an address. */
export const projectHref = (id: string | number): string => `${MAIN_PROJECTS_PATH}?project=${digits(id)}`
export const ticketHref = (id: string | number): string => `${TICKETS_PATH}/${digits(id)}`

/**
 * `?project=7` ON THE PROJECTS SCREEN: the project to open straight away. A customer implementation's page links to the project it is part of this way (`projectHref`), and so does the old
 * Support Projects address (`/module/crm/support/projects/7` is sent here with `?project=7`).
 * Only plain digits are taken: anything else in the address is ignored and the list is shown.
 */
export function readProjectParam(search: string): string | null {
  const wanted = new URLSearchParams(search).get('project')
  return wanted !== null && /^\d+$/.test(wanted) ? wanted : null
}

/** The same address without `?project=`, so Back to the list (and a reload after it) lands on the list. `null` when there was nothing to take off. */
export function withoutProjectParam(href: string): string | null {
  const url = new URL(href)
  if (!url.searchParams.has('project')) return null
  url.searchParams.delete('project')
  return `${url.pathname}${url.search}${url.hash}`
}

/** The same address with `?project=` set to this project: what a reload (or a pasted link) opens. `null` for an id that is not whole digits. */
export function withProjectParam(href: string, id: string | number): string | null {
  const text = String(id).trim()
  if (!/^\d+$/.test(text)) return null
  const url = new URL(href)
  url.searchParams.set('project', text)
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * A click that means "open it here": the primary button with no modifier. A link that opens a project in the same screen takes only this click for itself and leaves the others (Ctrl or Cmd
 * click, Shift click, middle click) to the browser, which opens the address in a new tab, where `?project=` opens the project.
 */
export function isPlainClick(event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

/** The two ways to look at the projects: the cards, or the one Gantt of every project the person may see. */
export type ProjectsView = 'projects' | 'timeline'

/** `?view=timeline` is the Timeline; anything else (or nothing) is the Projects cards. */
export function readViewParam(search: string): ProjectsView {
  return new URLSearchParams(search).get('view') === 'timeline' ? 'timeline' : 'projects'
}

/** The same address with the view written in: the default (Projects) leaves `?view=` out, so the plain page has a plain address. */
export function withViewParam(href: string, view: ProjectsView): string {
  const url = new URL(href)
  if (view === 'timeline') url.searchParams.set('view', 'timeline')
  else url.searchParams.delete('view')
  return `${url.pathname}${url.search}${url.hash}`
}
