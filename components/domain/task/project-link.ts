/**
 * `?view=` on the Projects & Workstreams screen: the two ways to look at every project, the cards or the one Gantt of every project the person may see.
 *
 * The screen reads the address once on mount and the Projects | Timeline switch writes it back, so a link opens the same view. A project itself has no address (the screen keeps the open
 * project in memory, see `crm-projects-tab.tsx`).
 */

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
