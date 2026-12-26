/**
 * `?task=<id>` on My Tasks: the address that opens ONE task's panel (chain effort, 25 Dec 2026).
 *
 * Two places link to it: the card on a support ticket's page ("Open task") and a CRM record's Schedule tab ("Task in My Tasks", on an event that already has its task). My Tasks reads the key
 * ONCE when it opens, opens that task's panel, and takes the key out of the address, so a refresh returns to the list like every other way out of a panel (the way `?project=` works on
 * the Projects screen). Everything here is pure, so each decision is tested without a browser.
 */

/** The sidebar answers this for a link the person has no menu row for (`resolveAccessLink(TASK_MY_TASKS_ACCESS_LINK)`, from `@/lib/gtg-navigation`). */
const NO_ACCESS = '/dashboard'

/** The task a link asks for (`?task=42`): its id, or null when the address names none or something that is not a whole number. */
export function readTaskParam(search: string): string | null {
  const wanted = new URLSearchParams(search).get('task')
  return wanted !== null && /^[1-9]\d*$/.test(wanted) ? wanted : null
}

/** The same address without `?task=` (everything else in it stays). */
export function withoutTaskParam(href: string): string {
  const url = new URL(href, 'http://local.invalid')
  url.searchParams.delete('task')
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * The address that opens one task in My Tasks, or null when there is none to give: the person has no My Tasks (the sidebar resolved the link to the dashboard), the route is not a plain path
 * in this application, or the id is not a whole number. `base` is My Tasks's own route as the sidebar resolves it.
 */
export function myTasksTaskHref(base: string | null | undefined, id: string | number | null | undefined): string | null {
  const wanted = String(id ?? '').trim()
  if (!/^[1-9]\d*$/.test(wanted)) return null
  const route = typeof base === 'string' ? base.trim() : ''
  if (route === '' || route === NO_ACCESS || !/^\/(?![/\\])[^\s\\]*$/.test(route)) return null
  return `${route}${route.includes('?') ? '&' : '?'}task=${wanted}`
}
