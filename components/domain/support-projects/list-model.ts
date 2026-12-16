/**
 * The Support Projects list as data: what its filters mean, how they live in the address, what they ask the server, and what each row says. Pure (no React, no network), tested in
 * lib/support-projects-ui/list-model.test.ts.
 *
 * ── THE ADDRESS ─────────────────────────────────────────────────────────────
 *
 * `?q=acme&organisation=14&main=7&department=3&status=in-progress&page=2`: search, the four filters and the page, so Back, a refresh and a pasted link open the same view. A value equal to its
 * default is left out. The status is a word (`in-progress`), not the server's `IN PROGRESS`, so the address has no space in it; ids are digits and anything else in the address is dropped, never
 * sent to the server.
 */

import type { ListQuery, ListQueryConfig, ListQueryPatch } from '@/components/shared/scaffolds/list-query'
import type { SupportProjectListItem, SupportProjectListParams } from '@/types/support-projects'
import type { ProjectStatus } from '@/types/task-management'
import { projectHref } from './routes'
import { dayText, progressPercent, progressText, PROJECT_STATUSES } from './words'

export const PAGE_SIZE = 20

/** Module-level on purpose: `useListQuery` takes it as a dependency, and a new object on every render would make every consumer run again. */
export const LIST_CONFIG: ListQueryConfig = {
  filters: {
    organisation: { default: '' },
    main: { default: '' },
    department: { default: '' },
    status: { default: '', allowed: ['', ...PROJECT_STATUSES.map((item) => item.slug)] },
  },
}

export interface ListFilters {
  /** A word in the project's or the organisation's name. */
  q: string
  /** An id, or '' for all. */
  organisation: string
  main: string
  department: string
  /** A status word of `PROJECT_STATUSES.slug`, or '' for all. */
  status: string
  page: number
}

export const NO_FILTERS: Readonly<ListFilters> = { q: '', organisation: '', main: '', department: '', status: '', page: 1 }

const ID = /^\d{1,18}$/
const idOrEmpty = (value: string | undefined): string => (value !== undefined && ID.test(value) ? value : '')

/** The list state an address describes. Anything missing or not allowed is its default. */
export function filtersFromQuery(query: ListQuery): ListFilters {
  return {
    q: query.q,
    organisation: idOrEmpty(query.filters.organisation),
    main: idOrEmpty(query.filters.main),
    department: idOrEmpty(query.filters.department),
    status: query.filters.status ?? '',
    page: query.page,
  }
}

/** The change to write into the address. Changing the search or a filter goes back to page 1 (the list scaffold does that unless a page is named). */
export function filtersToPatch(change: Partial<ListFilters>): ListQueryPatch {
  const patch: ListQueryPatch = {}
  if (change.q !== undefined) patch.q = change.q
  if (change.page !== undefined) patch.page = change.page
  const filters: Record<string, string> = {}
  if (change.organisation !== undefined) filters.organisation = idOrEmpty(change.organisation)
  if (change.main !== undefined) filters.main = idOrEmpty(change.main)
  if (change.department !== undefined) filters.department = idOrEmpty(change.department)
  if (change.status !== undefined) filters.status = change.status
  if (Object.keys(filters).length > 0) patch.filters = filters
  return patch
}

/** What the list asks the server for. A filter that is not set is left out (a cleared box asks for everything). */
export function toListParams(filters: ListFilters, perPage: number = PAGE_SIZE): SupportProjectListParams {
  const status = PROJECT_STATUSES.find((item) => item.slug === filters.status)
  return {
    ...(filters.q.trim() !== '' ? { search: filters.q.trim() } : {}),
    ...(status ? { status: status.server as ProjectStatus } : {}),
    ...(filters.organisation !== '' ? { customerId: filters.organisation } : {}),
    ...(filters.main !== '' ? { parentId: filters.main } : {}),
    ...(filters.department !== '' ? { departmentId: filters.department } : {}),
    page: filters.page,
    perPage,
  }
}

/** How many of the four filters are on (the search box is not counted: it shows its own text). */
export function activeFilterCount(filters: ListFilters): number {
  return [filters.organisation, filters.main, filters.department, filters.status].filter((value) => value !== '').length
}

export function isFiltered(filters: ListFilters): boolean {
  return filters.q.trim() !== '' || activeFilterCount(filters) > 0
}

export function lastPageOf(total: number, perPage: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / perPage))
}

/** One line of the table, written the way it is shown. */
export interface ListRow {
  id: string
  name: string
  organisation: string | null
  mainProject: string | null
  manager: string | null
  progress: string
  percent: number
  due: string
  late: number
  openTickets: number
  href: string
}

export function listRow(item: SupportProjectListItem): ListRow {
  return {
    id: String(item.id),
    name: item.name,
    organisation: item.customer?.name ?? null,
    mainProject: item.parent?.name ?? null,
    manager: item.manager?.name ?? null,
    progress: progressText(item.progress),
    percent: progressPercent(item.progress),
    due: dayText(item.due ?? item.due_date),
    late: Math.max(0, item.counts?.overdue ?? 0),
    openTickets: Math.max(0, item.counts?.tickets_open ?? 0),
    href: projectHref(item.id),
  }
}

/**
 * The options of one filter select, with the chosen value always among them: an address that names an organisation outside the first 50 the server lists (or a main project that has since
 * been archived) must not show "All" while it filters. The name comes from what the list has already returned; with none, the value is still offered, in words and not as an id.
 */
export function withChosen(options: ReadonlyArray<{ value: string; label: string }>, chosen: string, nameFromRows: string | null, fallback: string): Array<{ value: string; label: string }> {
  if (chosen === '' || options.some((option) => option.value === chosen)) return [...options]
  return [{ value: chosen, label: nameFromRows ?? fallback }, ...options]
}

/** The name of the organisation, main project or department a row carries for a filter value, so `withChosen` can name it. */
export function nameInRows(items: readonly SupportProjectListItem[], kind: 'organisation' | 'main' | 'department', id: string): string | null {
  for (const item of items) {
    if (kind === 'organisation' && item.customer && String(item.customer.id) === id) return item.customer.name
    if (kind === 'main' && item.parent && String(item.parent.id) === id) return item.parent.name
    if (kind === 'department') {
      const found = item.departments?.find((department) => String(department.id) === id)
      if (found?.name) return found.name
    }
  }
  return null
}
