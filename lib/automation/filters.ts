/**
 * The filters of the Workflows list and of Run history: what the chips and boxes mean, how they live in the address, and what they ask the server.
 *
 * ── WHY ONE LIST OF RULES FOR TWO PLACES ────────────────────────────────────
 *
 * The same list is drawn in two places. On the Workflows page its filters live in the ADDRESS (`?status=paused&mine=1`), so Back, a refresh and a pasted link open the same
 * view, the way the older Runs tab already does. Inside another screen (the panel in Capability, Learning, HR) the address belongs to the host, which may already use `q`,
 * `status` or `page` for itself, so there the filters live in the component. Both read and change them through the functions below, which is what keeps the two from drifting.
 *
 * ── TWO FILTERS THE SERVER HAS NO WORD FOR ──────────────────────────────────
 *
 * "Needs attention" is not a status: a workflow needs attention when it is paused OR its last run failed, and the server answers one status at a time. The list therefore
 * loads without a status and keeps the rows whose `needs_attention` is true (see `needsClientFilter`). In History, "Needs attention" means two run statuses (failed and
 * missed) and "Running and waiting" means three (queued, running, waiting): the screen asks for each and merges them newest first (lib/automation/merge-runs.ts).
 *
 * Pure: no React, no network (the list-query module it leans on is pure too). Tested in lib/automation/filters.test.ts.
 */

import type { ListQuery, ListQueryConfig, ListQueryPatch } from '@/components/shared/scaffolds/list-query'
import type { AutomationFilters, AutomationRunFilters, AutomationScopeType, AutomationTriggerKind, RunStatus } from '@/lib/platform/automations'
import { startOfDayUtc } from './time'

// ─── the Workflows list ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const STATUS_CHIPS = ['all', 'active', 'paused', 'draft', 'attention'] as const
export type StatusChip = (typeof STATUS_CHIPS)[number]

export const STATUS_CHIP_LABEL: Readonly<Record<StatusChip, string>> = {
  all: 'All',
  active: 'On',
  paused: 'Paused',
  draft: 'Drafts',
  attention: 'Needs attention',
}

export const SCOPE_VALUES = ['all', 'personal', 'team', 'department', 'role', 'tenant'] as const
export type ScopeChoice = (typeof SCOPE_VALUES)[number]

/** "Who it is for": the person's words for the five scopes. */
export const SCOPE_CHOICE_LABEL: Readonly<Record<ScopeChoice, string>> = {
  all: 'Anyone',
  personal: 'One person',
  team: 'A team',
  department: 'A department',
  role: 'A role',
  tenant: 'The whole organisation',
}

export const TRIGGER_VALUES = ['all', 'manual', 'event', 'schedule'] as const
export type TriggerChoice = (typeof TRIGGER_VALUES)[number]

/** "When it starts": the person's words for the three ways a workflow starts. */
export const TRIGGER_CHOICE_LABEL: Readonly<Record<TriggerChoice, string>> = {
  all: 'Any way',
  manual: 'When someone presses Run',
  event: 'When something happens',
  schedule: 'On a schedule',
}

export interface WorkflowFilters {
  /** A word in the name. */
  q: string
  status: StatusChip
  scope: ScopeChoice
  trigger: TriggerChoice
  /** A module key, `platform` ("several areas") or `all`. Meaningless on a screen that fixes the module. */
  area: string
  mine: boolean
}

export const NO_WORKFLOW_FILTERS: Readonly<WorkflowFilters> = { q: '', status: 'all', scope: 'all', trigger: 'all', area: 'all', mine: false }

/** Module-level on purpose: `useListQuery` takes it as a dependency, and a new object on every render would make every consumer run again. */
export const WORKFLOW_LIST_CONFIG: ListQueryConfig = {
  filters: {
    status: { default: 'all', allowed: STATUS_CHIPS },
    scope: { default: 'all', allowed: SCOPE_VALUES },
    trigger: { default: 'all', allowed: TRIGGER_VALUES },
    area: { default: 'all' },
    mine: { default: '0', allowed: ['0', '1'] },
  },
}

/** The filters an address (or any read list state) describes. Anything not allowed has already fallen back to its default in `readListQuery`. */
export function workflowFiltersFromQuery(query: Pick<ListQuery, 'q' | 'filters'>): WorkflowFilters {
  const f = query.filters

  return {
    q: query.q,
    status: f.status as StatusChip,
    scope: f.scope as ScopeChoice,
    trigger: f.trigger as TriggerChoice,
    area: f.area || 'all',
    mine: f.mine === '1',
  }
}

/** A change to the filters as a list-query patch, for `useListQuery().setQuery`. */
export function workflowFiltersToPatch(change: Partial<WorkflowFilters>): ListQueryPatch {
  const filters: Record<string, string> = {}
  if (change.status !== undefined) filters.status = change.status
  if (change.scope !== undefined) filters.scope = change.scope
  if (change.trigger !== undefined) filters.trigger = change.trigger
  if (change.area !== undefined) filters.area = change.area
  if (change.mine !== undefined) filters.mine = change.mine ? '1' : '0'

  return { ...(change.q !== undefined ? { q: change.q } : {}), ...(Object.keys(filters).length > 0 ? { filters } : {}) }
}

/** The same change applied to filters held in a component (the embedded panel), with the same cleaning an address gets. */
export function applyWorkflowChange(current: WorkflowFilters, change: Partial<WorkflowFilters>): WorkflowFilters {
  const next = { ...current, ...change }

  return {
    q: next.q.trim(),
    status: STATUS_CHIPS.includes(next.status) ? next.status : 'all',
    scope: SCOPE_VALUES.includes(next.scope) ? next.scope : 'all',
    trigger: TRIGGER_VALUES.includes(next.trigger) ? next.trigger : 'all',
    area: next.area.trim() === '' ? 'all' : next.area,
    mine: next.mine === true,
  }
}

/**
 * Is the person looking at a narrowed list? That decides between "Nothing here yet" (and an invitation to make the first one) and "Nothing matches" (and "Clear filters").
 * A screen that fixes the module does not count the area, which cannot be changed there.
 */
export function isFilteredView(filters: WorkflowFilters, options: { moduleFixed?: boolean } = {}): boolean {
  return filters.q.trim() !== '' || filters.status !== 'all' || filters.scope !== 'all' || filters.trigger !== 'all' || filters.mine || (!options.moduleFixed && filters.area !== 'all')
}

/** The rows have to be filtered here as well as on the server: "Needs attention" is paused OR last run failed, which no single server status says. */
export function needsClientFilter(filters: WorkflowFilters): boolean {
  return filters.status === 'attention'
}

/** The server's filters for one page of the list. A fixed module always wins over the area box. */
export function toAutomationFilters(filters: WorkflowFilters, module: string | null, page: number, limit: number): AutomationFilters {
  const out: AutomationFilters = { page, limit }
  const area = module ?? (filters.area !== 'all' ? filters.area : null)
  if (area) out.module = area
  if (filters.status === 'active' || filters.status === 'paused' || filters.status === 'draft') out.status = filters.status
  if (filters.scope !== 'all') out.scope = filters.scope as AutomationScopeType
  if (filters.trigger !== 'all') out.trigger = filters.trigger as AutomationTriggerKind
  if (filters.q.trim() !== '') out.q = filters.q.trim()
  if (filters.mine) out.mine = 1

  return out
}

// ─── Run history ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const OUTCOME_CHIPS = ['all', 'attention', 'active', 'done', 'skipped'] as const
export type OutcomeChip = (typeof OUTCOME_CHIPS)[number]

export const OUTCOME_CHIP_LABEL: Readonly<Record<OutcomeChip, string>> = {
  all: 'All',
  attention: 'Needs attention',
  active: 'Running and waiting',
  done: 'Done',
  skipped: 'Skipped',
}

/** The run statuses behind each chip. "All" asks for no status at all, so it is empty here and the screen makes one call. */
export const OUTCOME_STATUSES: Readonly<Record<OutcomeChip, readonly RunStatus[]>> = {
  all: [],
  attention: ['failed', 'missed'],
  active: ['queued', 'running', 'waiting'],
  done: ['succeeded'],
  skipped: ['skipped'],
}

export const RANGES = ['any', 'today', '7d', '30d'] as const
export type RangeChoice = (typeof RANGES)[number]

export const RANGE_LABEL: Readonly<Record<RangeChoice, string>> = {
  any: 'Any time',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
}

/** "7 days" is today and the six days before it, so the list never has more than seven day headings. */
const RANGE_DAYS_BACK: Readonly<Record<Exclude<RangeChoice, 'any'>, number>> = { today: 0, '7d': 6, '30d': 29 }

export interface HistoryFilters {
  outcome: OutcomeChip
  /** One workflow's runs, or null for all. */
  workflow: number | null
  range: RangeChoice
}

export const NO_HISTORY_FILTERS: Readonly<HistoryFilters> = { outcome: 'all', workflow: null, range: 'any' }

export const HISTORY_LIST_CONFIG: ListQueryConfig = {
  filters: {
    outcome: { default: 'all', allowed: OUTCOME_CHIPS },
    workflow: { default: 'all' },
    range: { default: 'any', allowed: RANGES },
  },
}

const workflowId = (value: string | undefined): number | null => (value && /^\d{1,12}$/.test(value) && Number(value) > 0 ? Number(value) : null)

export function historyFiltersFromQuery(query: Pick<ListQuery, 'filters'>): HistoryFilters {
  const f = query.filters

  return { outcome: f.outcome as OutcomeChip, workflow: workflowId(f.workflow), range: f.range as RangeChoice }
}

export function historyFiltersToPatch(change: Partial<HistoryFilters>): ListQueryPatch {
  const filters: Record<string, string> = {}
  if (change.outcome !== undefined) filters.outcome = change.outcome
  if (change.workflow !== undefined) filters.workflow = change.workflow === null ? 'all' : String(change.workflow)
  if (change.range !== undefined) filters.range = change.range

  return Object.keys(filters).length > 0 ? { filters } : {}
}

export function applyHistoryChange(current: HistoryFilters, change: Partial<HistoryFilters>): HistoryFilters {
  const next = { ...current, ...change }

  return {
    outcome: OUTCOME_CHIPS.includes(next.outcome) ? next.outcome : 'all',
    workflow: typeof next.workflow === 'number' && Number.isInteger(next.workflow) && next.workflow > 0 ? next.workflow : null,
    range: RANGES.includes(next.range) ? next.range : 'any',
  }
}

export function isFilteredHistory(filters: HistoryFilters): boolean {
  return filters.outcome !== 'all' || filters.workflow !== null || filters.range !== 'any'
}

/**
 * The start of a quick range as UTC text for the server's `from`, or undefined for "any time".
 *
 * The start is the start of a day in the ORGANISATION's zone: "Today" for an office in India begins at 18:30 UTC the evening before, and a `from` of "midnight UTC" would show
 * five and a half hours of yesterday as today's runs.
 */
export function rangeFrom(range: RangeChoice, zone: string | null | undefined, now: Date): string | undefined {
  return range === 'any' ? undefined : startOfDayUtc(zone, now, RANGE_DAYS_BACK[range])
}

/** The statuses to ask for, or null when the chip asks for no status (one call, every run). */
export function statusesFor(outcome: OutcomeChip): readonly RunStatus[] | null {
  const statuses = OUTCOME_STATUSES[outcome]

  return statuses.length === 0 ? null : statuses
}

/**
 * The server's filters for one page of one status (or of every status when `status` is undefined). `module` is the workflow's own module, which the server filters on, so a
 * module's screen asks for its module's runs and is sent no others.
 */
export function toRunFilters(filters: HistoryFilters, status: RunStatus | undefined, from: string | undefined, page: number, limit: number, module?: string): AutomationRunFilters {
  const out: AutomationRunFilters = { page, limit }
  if (module) out.module = module
  if (status) out.status = status
  if (filters.workflow !== null) out.automation_id = filters.workflow
  if (from) out.from = from

  return out
}
