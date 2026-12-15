/**
 * The addresses the Workflows screens link to each other with.
 *
 * "See it in Run history" on a workflow goes to the History tab of the SAME page with that one workflow picked. Two things keep that link honest: it keeps the page's own
 * `module` (so a module's screen stays that module's screen), and it drops the filters of the tab it came from (`status=paused` on the Workflows tab means nothing on History
 * and would make the address say something the screen does not do).
 *
 * Pure. Tested in lib/automation/links.test.ts.
 */

/**
 * The id of the History tab in the address (`?tab=history`). The page that lists the tabs (lib/platform/workflow-tabs.ts) must use this same id for its History tab, or the
 * link lands on the default tab instead.
 */
export const HISTORY_TAB_ID = 'history'

/** What the Workflows tab keeps in the address, and so what leaves it when the person moves to another tab. */
const WORKFLOW_TAB_PARAMS = ['q', 'status', 'scope', 'trigger', 'area', 'mine', 'sort', 'dir', 'page'] as const

/** The address of the History tab for one workflow (or for all of them), from where the person is now. */
export function historyHref(pathname: string, current: URLSearchParams, workflowId: number | null): string {
  const next = new URLSearchParams(current)
  for (const name of WORKFLOW_TAB_PARAMS) next.delete(name)
  for (const name of ['outcome', 'workflow', 'range']) next.delete(name)
  next.set('tab', HISTORY_TAB_ID)
  if (workflowId !== null) next.set('workflow', String(workflowId))

  const query = next.toString()

  return query ? `${pathname}?${query}` : pathname
}

/** The same screen narrowed to one module (`?module=hrms`), keeping the tab and anything else in the address. Used by the System jobs groups, whose headings open that module's own list. */
export function withModuleHref(pathname: string, current: URLSearchParams, moduleKey: string): string {
  const next = new URLSearchParams(current)
  next.set('module', moduleKey)

  return `${pathname}?${next.toString()}`
}
