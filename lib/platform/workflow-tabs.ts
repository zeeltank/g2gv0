/**
 * The tabs of the Workflows page and the addresses that lead to them.
 *
 * Pure and dependency-free (type-only imports) so the rules can be tested without a browser, and so a Next page file does not have to export them: a
 * `page.tsx` may export only its default component.
 *
 * THE RULES (decision D15 of the Workflows and Schedules work; this page used to be the three-tab page of contract WORKFLOWS-MERGE.md):
 *   - Every view starts with Workflows (the new one engine: personal, team, department, role and organisation workflows, started by hand, by an event or by a schedule),
 *     then Approvals, then Run history. Workflows is the tab a plain address opens.
 *   - Sales & Marketing (`crm`) and the central view (no module) also carry the two old tabs of the Sales engine, renamed Sales automations and Sales runs; they read the
 *     tenant's GTM engine, which has no split by module, so no other module shows them. Their ids are the old ones, so no existing link changes.
 *   - The central view alone carries System jobs, the old Schedules page: what the server runs by itself. A module's own jobs are still reached through
 *     `/platform-services/scheduler?module=`.
 */

import type { DecentralizedModuleKey } from './access-links'

export type WorkflowTabId = 'workflows' | 'approvals' | 'history' | 'automations' | 'runs' | 'system'

export interface WorkflowTab {
  id: WorkflowTabId
  label: string
}

/** Every tab there is, in the order they are drawn. A view draws the ones it carries. */
export const WORKFLOW_TABS: readonly WorkflowTab[] = [
  { id: 'workflows', label: 'Workflows' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'history', label: 'Run history' },
  { id: 'automations', label: 'Sales automations' },
  { id: 'runs', label: 'Sales runs' },
  { id: 'system', label: 'System jobs' },
]

/**
 * Module-level constants, because `useUrlTab` takes its list as a dependency: the FIRST id is the tab a plain address opens, and here the order is also the drawing order.
 */
export const CENTRAL_TAB_IDS: readonly WorkflowTabId[] = ['workflows', 'approvals', 'history', 'automations', 'runs', 'system']
export const CRM_TAB_IDS: readonly WorkflowTabId[] = ['workflows', 'approvals', 'history', 'automations', 'runs']
export const MODULE_TAB_IDS: readonly WorkflowTabId[] = ['workflows', 'approvals', 'history']
/** The central view for a person who holds no Platform Services right: the same tabs without System jobs (the server would refuse them its answer). */
export const CENTRAL_WITHOUT_SYSTEM_TAB_IDS: readonly WorkflowTabId[] = ['workflows', 'approvals', 'history', 'automations', 'runs']

export interface WorkflowTabRules {
  /** What `useUrlTab` accepts; the first one is the default. */
  ids: readonly WorkflowTabId[]
  /** The tabs to draw, in drawing order. */
  tabs: readonly WorkflowTab[]
  defaultTab: WorkflowTabId
  /** Always true now: every view has at least Workflows, Approvals and Run history. Kept so the shell need not change if a view ever has one tab again. */
  showTabBar: boolean
}

export interface WorkflowTabOptions {
  /** Whether the person may use System jobs (any Platform Services right). Only the central view has the tab at all. Defaults to true. */
  showSystem?: boolean
}

export function workflowTabRules(moduleKey: DecentralizedModuleKey | null, options: WorkflowTabOptions = {}): WorkflowTabRules {
  const showSystem = options.showSystem ?? true
  const ids = moduleKey === null ? (showSystem ? CENTRAL_TAB_IDS : CENTRAL_WITHOUT_SYSTEM_TAB_IDS) : moduleKey === 'crm' ? CRM_TAB_IDS : MODULE_TAB_IDS

  return { ids, tabs: WORKFLOW_TABS.filter((tab) => ids.includes(tab.id)), defaultTab: ids[0], showTabBar: ids.length > 1 }
}

export const WORKFLOW_PAGE_PATH = '/platform-services/workflow'

/** An address of the page: the module and, when it is not the one a plain address opens, the tab. Both are always written, so a link reads the same everywhere. */
export function workflowHref(moduleKey: DecentralizedModuleKey | null, tab?: WorkflowTabId): string {
  const params = new URLSearchParams()
  if (moduleKey) params.set('module', moduleKey)
  if (tab) params.set('tab', tab)
  const query = params.toString()

  return query ? `${WORKFLOW_PAGE_PATH}?${query}` : WORKFLOW_PAGE_PATH
}

/**
 * Where the two retired addresses land: the old GTM Workflows page (`/gtm/workflows`) and the old Automation Rules page of Sales & Marketing (a redirect page under
 * app/module/crm/marketing). Both were about automations.
 */
export const AUTOMATIONS_HREF = workflowHref('crm', 'automations')
