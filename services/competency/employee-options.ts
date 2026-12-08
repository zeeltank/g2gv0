/**
 * The people picker of the Capability screens, read in full (P1, 7 Dec 2026; owner decision 3; GAP27).
 *
 *   GET /competency/employee-options[?search=&page=&per_page=]   - everybody ACTIVE in the caller's own organisation, paged (per_page 1-500, default 500) with `pagination.{total, has_more}`
 *
 * The route answers every signed-in person (the owner decided against a role tier: a recruiter is not a record reader and still needs the list). It used to stop silently at 500 people; now it
 * says how many there are, and `all` reads the pages in turn until it has them, so a picker that goes through here never leaves out person 501. An older back end that sends no `pagination`
 * is read as one page, which is exactly what it always was. Nothing here writes.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface EmployeeOptionRow {
  id: number
  name: string
  initials: string
  employee_no: string | null
  jobrole: string | null
  jobrole_id?: number | null
  department_id: number | null
}

export interface EmployeeOptionsPagination {
  page: number
  per_page: number
  total: number
  last_page: number
  has_more: boolean
}

export interface EmployeeOptionsPage {
  status: number
  message?: string
  data: EmployeeOptionRow[]
  /** Absent on a back end that does not page yet. */
  pagination?: EmployeeOptionsPagination
}

/** The most pages `all` will read: 40 x 500 = 20,000 people, far past any organisation here, so a server that never says "no more" cannot loop it. */
export const MAX_PICKER_PAGES = 40

/** Reads page 1, 2, ... until the server says there is no more (or sends no `pagination`), and returns everybody in order. A failure on any page is thrown: a short list must not pass for a complete one. */
export async function collectAllPages(fetchPage: (page: number) => Promise<EmployeeOptionsPage>): Promise<EmployeeOptionRow[]> {
  const people: EmployeeOptionRow[] = []
  for (let page = 1; page <= MAX_PICKER_PAGES; page++) {
    const answer = await fetchPage(page)
    people.push(...(answer.data ?? []))
    if (!answer.pagination?.has_more) break
  }
  return people
}

const PAGE_SIZE = 500

export const employeeOptionsService = {
  /** One page, with its `pagination`. */
  page: (context: LaravelContext, params: { search?: string; page?: number; per_page?: number } = {}) => {
    const query: Record<string, string> = {}
    if (params.search) query.search = params.search
    if (params.page) query.page = String(params.page)
    if (params.per_page) query.per_page = String(params.per_page)
    return apiClient.get<EmployeeOptionsPage>('/competency/employee-options', withLaravelParams(context, query))
  },

  /** Everybody, in the shape the three pickers already read (`{ status, message, data }`). */
  all: async (context: LaravelContext, search?: string): Promise<{ status: number; message: string; data: EmployeeOptionRow[] }> => {
    const data = await collectAllPages((page) => employeeOptionsService.page(context, { search, page, per_page: PAGE_SIZE }))
    return { status: 1, message: 'Employees fetched successfully', data }
  },
}
