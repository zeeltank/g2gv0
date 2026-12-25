/**
 * `?view=` on the Projects & Workstreams screen: the two ways to look at every project, the cards or the one Gantt of every project the person may see.
 *
 * The screen reads the address once on mount and the Projects | Timeline switch writes it back, so a link opens the same view.
 *
 * `?project=<id>` opens one project: the screen keeps the open project in memory, so the address is only a way IN. The screen reads it once on mount, opens that project when the person may
 * see it (an id they cannot see is ignored and the list stays) and takes the key out of the address, so a refresh returns to the list like every other way of leaving a project. The
 * Projects tab of a CRM organization links to it (`crm-projects-tab.tsx`). `&tab=timeline` opens that project on its Gantt (the customer implementation screens link to it).
 */

/** Where the Projects & Workstreams screen lives (the menu row's access link; the sidebar resolves it to the real route). */
export const PROJECTS_ACCESS_LINK = '/module/task-management/projects-and-workstreams'

/** The address that opens one project on the Projects screen. `base` is the screen's own route when the caller has resolved it from the menu. */
export function projectHref(id: string | number, base: string = PROJECTS_ACCESS_LINK, tab?: 'timeline'): string {
  const wanted = String(id).trim()
  if (!/^\d+$/.test(wanted)) return base
  return `${base}?project=${wanted}${tab ? `&tab=${tab}` : ''}`
}

/** The tab a link asks a project to open on: the Gantt (`?tab=timeline`), or null for the project's own first tab. */
export function readProjectTabParam(search: string): 'timeline' | null {
  return new URLSearchParams(search).get('tab') === 'timeline' ? 'timeline' : null
}

/** The project a link asks for (`?project=7`): its id, or null when the address names none or names something that is not a whole number. */
export function readProjectParam(search: string): string | null {
  const wanted = new URLSearchParams(search).get('project')
  return wanted !== null && /^\d+$/.test(wanted) ? wanted : null
}

/** The same address without `?project=` and the `tab` that goes with it (everything else in it stays). */
export function withoutProjectParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete('project')
  url.searchParams.delete('tab')
  return `${url.pathname}${url.search}${url.hash}`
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
