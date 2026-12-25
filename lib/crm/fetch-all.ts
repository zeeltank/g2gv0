/**
 * Every row of a paged CRM list, for a picker. The API answers at most 100 rows a page, so a picker that asked once
 * silently left out everything after the first 100.
 */

export const PICKER_PAGE_SIZE = 100
/** A ceiling so a wrong `last_page` cannot loop for ever: 100 pages = 10,000 rows. */
const MAX_PAGES = 100

interface Paged<T> {
  data: { items: T[]; pagination?: { last_page?: number } }
}

export async function fetchAllPages<T>(fetchPage: (page: number, perPage: number) => Promise<Paged<T>>): Promise<T[]> {
  const first = await fetchPage(1, PICKER_PAGE_SIZE)
  const items = [...first.data.items]
  const last = Math.min(first.data.pagination?.last_page ?? 1, MAX_PAGES)
  for (let page = 2; page <= last; page++) {
    items.push(...(await fetchPage(page, PICKER_PAGE_SIZE)).data.items)
  }
  return items
}
