/**
 * What the hub asks the server for, worked out from what the person has chosen: the words they searched, the place, the group, the status, the page, and the module or
 * department the screen is pinned to. Pure, so the same choices always make the same question, and the address and the request cannot drift apart.
 */

import { parseWhere, whereQuery, type ModulePin } from './catalog'
import type { Catalog, ProcessQuery, ProcessStatus } from './types'

export interface HubQuery {
  q: string
  page: number
  /** A place as `whereValue` writes it: `all`, `org`, `m:<module>`, `s:<part>`, `d:<id>`. */
  where: string
  group: string
  /** `draft`, `active`, `archived`, or empty for any. */
  status: string
}

export const EMPTY_HUB_QUERY: HubQuery = { q: '', page: 1, where: 'all', group: '', status: '' }

export const STATUS_CHOICES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Published' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
]

export const PER_PAGE = 25

export type HubScope = 'all' | 'module' | 'department'

export interface HubPin {
  scope: HubScope
  pin: ModulePin | null
  departmentId: number | null
}

/** The status the address names, or none: an unknown word is no filter, never an empty list. */
export function cleanStatus(value: string | null | undefined): '' | ProcessStatus {
  return value === 'draft' || value === 'active' || value === 'archived' ? value : ''
}

export function hubParams(pinned: HubPin, query: HubQuery, catalog: Catalog | null, perPage = PER_PAGE): ProcessQuery {
  const status = cleanStatus(query.status)
  const base: ProcessQuery = { group: query.group || undefined, status: status || undefined, q: query.q.trim() || undefined, page: query.page, limit: perPage }

  if (pinned.scope === 'department' && pinned.departmentId) return { ...base, scope: 'department', department: pinned.departmentId }

  const place = parseWhere(query.where)

  if (pinned.scope === 'module' && pinned.pin) {
    // A module tab can only narrow within its module: a sub-module, or all of it.
    return place.kind === 'submodule' ? { ...base, ...whereQuery(place, catalog) } : { ...base, scope: 'module', module: pinned.pin.key }
  }

  return { ...base, ...whereQuery(place, catalog) }
}

/** True when the list is narrowed by anything the person chose, so an empty list means "nothing matches" and not "nothing exists". */
export function isNarrowed(pinned: HubPin, query: HubQuery): boolean {
  const placeChosen = pinned.scope === 'department' ? false : parseWhere(query.where).kind !== 'all'

  return query.q.trim() !== '' || query.group !== '' || cleanStatus(query.status) !== '' || placeChosen
}

/** The value the "Where" column marks as current. On a module tab "everything" is that module's own row. */
export function navValue(pinned: HubPin, query: HubQuery): string {
  if (pinned.scope === 'module' && pinned.pin?.module && parseWhere(query.where).kind === 'all') return `m:${pinned.pin.module.key}`

  return query.where
}

/** `26 to 50 of 61`: where the page the person is on sits in the whole. */
export function rangeWords(page: number, perPage: number, shown: number, total: number): string {
  if (total === 0 || shown === 0) return '0 processes'
  const first = (page - 1) * perPage + 1

  return `${first} to ${first + shown - 1} of ${total}`
}
