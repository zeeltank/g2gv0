/**
 * What the Social Media Publishing workspace filters by, and the questions it asks the server because of it. Pure: no React, no clock, no network.
 *
 * ONE SCOPE AT A TIME. The toolbar filters by network (Facebook, Instagram, LinkedIn) and the account strip filters by one connected account. Both are sent to the server and both
 * would narrow the result, so choosing a network and then an account of ANOTHER network would quietly show nothing. Instead the last thing clicked wins: choosing an account clears
 * the network choice and choosing a network clears the account choice. The screen therefore always shows exactly what the highlighted controls say.
 */
import type { SocialCalendarQuery, SocialPlatform, SocialPostQuery, SocialStatus, SocialTarget } from '@/services/social'

export type PostSort = 'newest' | 'oldest' | 'schedule'
/** The status tab of the Posts view: one status, or '' for all. */
export type StatusTab = SocialStatus | ''

export interface WorkspaceFilters {
  /** Empty = every network. */
  platforms: SocialPlatform[]
  /** Connector ids. Empty = every account. */
  connectorIds: number[]
  /** The calendar's status filter. Empty = every status. */
  statuses: SocialStatus[]
  /** The Posts view's status tab. */
  tab: StatusTab
  /** Search text of the Posts view. */
  q: string
  sort: PostSort
}

export const EMPTY_FILTERS: WorkspaceFilters = { platforms: [], connectorIds: [], statuses: [], tab: '', q: '', sort: 'newest' }

export const POSTS_PER_PAGE = 20

function toggle<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]
}

/** Choose or drop a network. Whatever accounts were chosen are dropped: see the note at the top. */
export function togglePlatform(filters: WorkspaceFilters, platform: SocialPlatform): WorkspaceFilters {
  return { ...filters, platforms: toggle(filters.platforms, platform), connectorIds: [] }
}

/** Choose or drop one account. Whatever networks were chosen are dropped. */
export function toggleAccount(filters: WorkspaceFilters, connectorId: number): WorkspaceFilters {
  return { ...filters, connectorIds: toggle(filters.connectorIds, connectorId), platforms: [] }
}

export function toggleStatus(filters: WorkspaceFilters, status: SocialStatus): WorkspaceFilters {
  return { ...filters, statuses: toggle(filters.statuses, status) }
}

/** Show every network and every account again (the status filter and the search are left as they are). */
export function clearScope(filters: WorkspaceFilters): WorkspaceFilters {
  return { ...filters, platforms: [], connectorIds: [] }
}

/** Drop the account choices that no longer exist (an account was disconnected while the screen was open). */
export function pruneAccounts(filters: WorkspaceFilters, knownIds: readonly number[]): WorkspaceFilters {
  const kept = filters.connectorIds.filter((id) => knownIds.includes(id))
  return kept.length === filters.connectorIds.length ? filters : { ...filters, connectorIds: kept }
}

export function hasScope(filters: WorkspaceFilters): boolean {
  return filters.platforms.length > 0 || filters.connectorIds.length > 0
}

/** Whether anything is narrowing what the given view shows (the calendar has no search and no status tab; the posts view has no status filter). */
export function hasAnyFilter(filters: WorkspaceFilters, mode: 'calendar' | 'posts'): boolean {
  if (hasScope(filters)) return true
  return mode === 'calendar' ? filters.statuses.length > 0 : filters.tab !== '' || filters.q.trim() !== ''
}

/** Every filter off, the sort kept. */
export function clearAll(filters: WorkspaceFilters): WorkspaceFilters {
  return { ...EMPTY_FILTERS, sort: filters.sort }
}

/** Does one account of a post fall inside the chosen scope? */
export function targetInScope(target: Pick<SocialTarget, 'platform' | 'connector_id'>, filters: Pick<WorkspaceFilters, 'platforms' | 'connectorIds'>): boolean {
  if (filters.platforms.length > 0 && !filters.platforms.includes(target.platform)) return false
  if (filters.connectorIds.length > 0 && !filters.connectorIds.includes(target.connector_id)) return false
  return true
}

/** The networks a post's chip shows: only those of its accounts that match the scope (all of them when no scope is chosen). */
export function platformsInScope(targets: readonly Pick<SocialTarget, 'platform' | 'connector_id'>[], filters: Pick<WorkspaceFilters, 'platforms' | 'connectorIds'>): SocialPlatform[] {
  const shown: SocialPlatform[] = []
  for (const target of targets) {
    if (targetInScope(target, filters) && !shown.includes(target.platform)) shown.push(target.platform)
  }
  return shown
}

export function calendarQuery(range: { from: Date; to: Date }, filters: WorkspaceFilters): SocialCalendarQuery {
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    ...(filters.platforms.length > 0 ? { platforms: filters.platforms } : {}),
    ...(filters.connectorIds.length > 0 ? { connectorIds: filters.connectorIds } : {}),
    ...(filters.statuses.length > 0 ? { statuses: filters.statuses } : {}),
  }
}

export function postsQuery(filters: WorkspaceFilters, page: number, perPage: number = POSTS_PER_PAGE): SocialPostQuery {
  return {
    status: filters.tab,
    ...(filters.platforms.length > 0 ? { platforms: filters.platforms } : {}),
    ...(filters.connectorIds.length > 0 ? { connectorIds: filters.connectorIds } : {}),
    q: filters.q.trim(),
    sort: filters.sort,
    page,
    perPage,
  }
}

/**
 * A stable text key for a query: two filter states that ask the server the same thing have the same key, so a refetch happens exactly when the question changed.
 */
export function queryKey(query: object): string {
  return JSON.stringify(query, (_key, value) => (Array.isArray(value) ? [...value].sort() : value))
}
