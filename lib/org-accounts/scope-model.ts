import type { ListQuery, ListQueryConfig, ListQueryPatch } from '@/components/shared/scaffolds/list-query'
import type { PageTab } from '@/components/shared/scaffolds/page-tabs'
import { geoActive, geoFilterFromRecord, GEO_FILTER_SPECS } from '@/lib/geo/geo-model'
import type { OrgListParams } from '@/services/org-accounts/api-types'
import type { OrgAccountSummary, OrgLifecycle, OrgListMeta } from '@/services/org-accounts/types'
import { LIFECYCLE_LABELS } from './display'

/**
 * The scope switch of the Organizations list (`?scope=crm|discovered|duplicates`), the filters of the Discovered scope, how they live in the address and
 * how they become a request. Pure, so a link such as `?scope=discovered&lifecycle=target` is proved to read back the way it was written.
 */

/**
 * The scopes. The first is the default and keeps the plain address: today's list, unchanged. `people` (All people, the people of every company) and `suggestions` (the facts
 * an agent or a source suggested, which used to be a scope of the Contacts list) arrived with S18 (25 Nov 2026: Contacts were merged into Organizations); they are offered
 * only to a person who holds the contacts view right.
 */
export const SCOPE_IDS = ['crm', 'discovered', 'duplicates', 'people', 'suggestions'] as const
export type OrgScope = (typeof SCOPE_IDS)[number]
export const SCOPE_PARAM = 'scope'

export const PER_PAGE = 20

// ── The counts on the switch ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ScopeCounts {
  /** Organisations found in Signals or GTM that have no CRM organisation yet; null until the summary has been read. */
  discovered: number | null
  /** Possible duplicates waiting for a person; null until known. */
  duplicates: number | null
  /**
   * People in All people, and facts waiting in Suggestions. A key that is ABSENT means the scope is not offered (the person does not hold the contacts view right);
   * null means it is offered and its count is not known yet.
   */
  people?: number | null
  suggestions?: number | null
}

/**
 * The counts come from the /api/org-accounts summary: the discovered ones are every organisation without a CRM organisation, and the duplicates are
 * the live number when the review has loaded (it falls as pairs are decided), else the summary's own. Nothing is guessed before the summary is there.
 */
export function scopeCounts(summary: OrgAccountSummary | null | undefined, liveDuplicates?: number | null): ScopeCounts {
  if (!summary) return { discovered: null, duplicates: liveDuplicates ?? null }
  return { discovered: Math.max(0, summary.total - summary.with_crm), duplicates: liveDuplicates ?? summary.suggestions }
}

/**
 * The tabs of the switch. The first scope (Companies) carries no count: its own list already says how many there are. All people and Suggestions follow the others and
 * are there only when `counts` has them.
 */
export function scopeTabs(counts: ScopeCounts): PageTab[] {
  const tabs: PageTab[] = [
    { id: 'crm', label: 'Companies' },
    { id: 'discovered', label: 'Discovered', count: counts.discovered },
    { id: 'duplicates', label: 'Possible duplicates', count: counts.duplicates },
  ]
  if (counts.people !== undefined) tabs.push({ id: 'people', label: 'All people', count: counts.people })
  if (counts.suggestions !== undefined) tabs.push({ id: 'suggestions', label: 'Suggestions', count: counts.suggestions })
  return tabs
}

// ── The Discovered scope's filters ──────────────────────────────────────────────────────────────────────────────────────────────────

const LIFECYCLES: readonly OrgLifecycle[] = ['discovered', 'target', 'engaged', 'customer', 'archived']

export interface Choice {
  value: string
  label: string
}

export const LIFECYCLE_CHOICES: Choice[] = [
  { value: 'all', label: 'All' },
  ...LIFECYCLES.map((value) => ({ value, label: LIFECYCLE_LABELS[value] })),
]

/** Defined once, outside any component (useListQuery depends on it). */
export const DISCOVERED_QUERY: ListQueryConfig = {
  // Region, State and City (GEO-CONTRACT 9.3) are three more filters of this list; the request carries them through useGeoListFilter, so discoveredParams stays as it was.
  filters: { lifecycle: { default: 'all', allowed: LIFECYCLE_CHOICES.map((c) => c.value) }, ...GEO_FILTER_SPECS },
}

/**
 * The request for what the address describes. Every request of this scope asks for the organisations with NO CRM organisation (`has_crm: 0`); a facet left
 * on "All" sends nothing, so the server applies no filter for it.
 */
export function discoveredParams(query: ListQuery, perPage: number = PER_PAGE): OrgListParams {
  const params: OrgListParams = { has_crm: 0, page: query.page, per_page: perPage }
  if (query.q !== '') params.q = query.q
  const lifecycle = query.filters.lifecycle
  if (lifecycle && lifecycle !== 'all' && (LIFECYCLES as readonly string[]).includes(lifecycle)) params.lifecycle = lifecycle as OrgLifecycle
  return params
}

/** True when the search or the Lifecycle choice narrows the list. */
export function isNarrowed(query: ListQuery): boolean {
  return query.q !== '' || (query.filters.lifecycle ?? 'all') !== 'all' || geoActive(geoFilterFromRecord(query.filters))
}

export function clearFiltersPatch(): ListQueryPatch {
  return { q: '', filters: { lifecycle: 'all', zone: '', state: '', city: '' } }
}

export type DiscoveredState = 'loading' | 'forbidden' | 'unavailable' | 'error' | 'empty' | 'filtered-empty' | 'ready'

/**
 * Which of the states the Discovered list is in. "empty" is only for an organisation with nothing left to discover (the server's own total is 0 and
 * nothing narrows the list); an empty answer to a search or a facet is "filtered-empty", with a way to clear it. A 403 and a 503 are their own states,
 * not errors: retrying cannot help.
 */
export function discoveredState(input: { loaded: boolean; forbidden: boolean; unavailable: boolean; error: string; rows: number; query: ListQuery }): DiscoveredState {
  if (input.forbidden) return 'forbidden'
  if (input.unavailable) return 'unavailable'
  if (input.error) return 'error'
  if (!input.loaded) return 'loading'
  if (input.rows > 0) return 'ready'
  return isNarrowed(input.query) ? 'filtered-empty' : 'empty'
}

/** "Showing 21–40 of 73", or null when there is nothing to count. */
export function rangeText(meta: OrgListMeta | null | undefined, rows: number): string | null {
  if (!meta || meta.total <= 0 || rows <= 0) return null
  const from = (meta.page - 1) * meta.per_page + 1
  return `Showing ${from}–${from + rows - 1} of ${meta.total}`
}
