/**
 * THE LIBRARY ITEMS A COMPETENCY'S ITEM PICKER OFFERS (QF26, 5 Dec 2026; gap GAP15).
 *
 * The Competency Library asked each library (skill, knowledge, ability, attitude, behaviour) for `per_page: 500`. The server caps a page at 200, so it quietly sent 200 and
 * the picker never said so: with more than 200 items of a kind, the rest could not be chosen and nobody was told. Tenant 6's longest list is 129 skills, so it was not hit
 * there; tenant 1 has 2,395 skills.
 *
 * Now it asks for what the server gives (200), follows the pages up to a ceiling (five pages: 1,000 items per kind, so a large tenant costs five requests, not twelve) and
 * keeps the real total, so the form can say "Showing the first 1,000 of 2,395 skills" instead of hiding the cut.
 *
 * Pure apart from the page-fetching function it is handed, so each case is tested without a server.
 */
export const PICKER_PAGE_SIZE = 200
export const PICKER_MAX_PAGES = 5

export interface PickerOption {
  id: number
  title: string
}

export interface PickerPage {
  rows: Array<Record<string, unknown>>
  lastPage: number
  total: number
}

export async function loadPickerItems(
  fetchPage: (page: number) => Promise<PickerPage>,
  maxPages: number = PICKER_MAX_PAGES,
): Promise<{ options: PickerOption[]; total: number }> {
  const options: PickerOption[] = []
  let total = 0

  for (let page = 1; page <= maxPages; page++) {
    const result = await fetchPage(page)
    for (const row of result.rows) {
      const id = Number(row.id)
      const title = String(row.title ?? '')
      if (id && title) options.push({ id, title })
    }
    total = Math.max(result.total, options.length)
    if (page >= result.lastPage) break
  }

  return { options, total }
}

const NOUNS: Record<string, string> = {
  skill: 'skills', knowledge: 'knowledge items', ability: 'abilities', attitude: 'attitudes', behaviour: 'behaviours',
}

/** The sentence that says the picker is not showing everything, or null when it is. */
export function pickerNote(kind: string, shown: number, total: number | undefined): string | null {
  if (total === undefined || total <= shown) return null
  const noun = NOUNS[kind] ?? `${kind} items`
  return `Showing the first ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${noun}. The rest cannot be chosen here yet - name the item as free text, or ask for search to be added.`
}
