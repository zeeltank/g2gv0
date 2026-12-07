/**
 * The words and the small rules of the Competency Taxonomy screens (FO2, 5 Dec 2026) - pure, so the manager, the library list, the drawer and the form cannot tell a different story.
 *
 * The taxonomy is a two-level tree, group then category (decision DEC16 = A). A competency is filed under a CATEGORY and is written "Group › Category". Until a category is assigned the
 * competency keeps showing its OLD category - the free-text `competency_type` ("technical", "migrated" ...), which is never changed - and the screens say it needs a category.
 *
 * Owner-facing words: Category, group, "Needs a category". Sentence case, no exclamation marks.
 */

import type { TaxonomyAssignment, TaxonomyFiling, TaxonomyGroup } from '@/services/competency/competency-taxonomy'

export const SEPARATOR = ' › '

export const NEEDS_CATEGORY = 'Needs a category'

export const MAX_NAME_LENGTH = 191

/** What the library screen says while the queue view is on, in place of the filters it switches off. */
export const QUEUE_NOTE = 'Showing the competencies that have no category yet. Switch this filter off to use the others.'

/** "Technical › General", or null when there is no place to write. */
export function placeLabel(place: { group: string; category: string } | null | undefined): string | null {
  if (!place || !place.group || !place.category) return null
  return `${place.group}${SEPARATOR}${place.category}`
}

/**
 * The choices of the form's Category field and of the queue's quick-assign: every category as "Group › Category", in the order the server sent them (name order). A group with no category
 * has nothing a competency can be filed under, so it is not offered.
 */
export function categoryOptions(groups: TaxonomyGroup[]): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = []
  for (const group of groups) {
    for (const category of group.categories) {
      options.push({ label: `${group.name}${SEPARATOR}${category.name}`, value: String(category.id) })
    }
  }
  return options
}

export interface CategoryCell {
  /** What to print. */
  text: string
  /** true = this is a category from the tree. */
  filed: boolean
  /** true = the taxonomy exists but this competency has no category yet: say so beside the old name. */
  needsCategory: boolean
}

/**
 * What the Category column and the drawer's Category row show for one competency.
 *   - filed under a category: "Group › Category";
 *   - not filed yet: its OLD category as it was stored, and `needsCategory` so the screen can say so;
 *   - the taxonomy is not available on this server: the old category exactly as before, and nothing else.
 */
export function categoryCell(
  place: TaxonomyFiling | TaxonomyAssignment | null | undefined,
  oldType: string | null | undefined,
  taxonomyAvailable: boolean,
): CategoryCell {
  const old = (oldType ?? '').trim()
  const label = taxonomyAvailable ? placeLabel(place) : null

  if (label) return { text: label, filed: true, needsCategory: false }
  return { text: old === '' ? '—' : old, filed: false, needsCategory: taxonomyAvailable }
}

/** The label of the "needs a category" filter, with its count when the server has given one. */
export function filterLabel(count: number | null | undefined): string {
  return typeof count === 'number' ? `${NEEDS_CATEGORY} (${count})` : NEEDS_CATEGORY
}

/** One sentence at the top of the manager. */
export function summarySentence(needs: number | null | undefined, total: number | null | undefined): string {
  if (typeof needs !== 'number') return ''
  if (needs === 0) return typeof total === 'number' && total > 0 ? 'Every competency has a category.' : 'There are no competencies to file yet.'
  if (typeof total === 'number' && total >= needs) return `${needs} of ${total} competencies ${needs === 1 ? 'needs' : 'need'} a category.`
  return needs === 1 ? '1 competency needs a category.' : `${needs} competencies need a category.`
}

/** The form's hint under the Category field: only while the competency has an old category and no new one. */
export function categoryHint(oldType: string | null | undefined, currentCategoryId: number | null): string | null {
  const old = (oldType ?? '').trim()
  if (currentCategoryId !== null || old === '') return null
  return `Its old category is "${old}". Choose a category to replace it; the old name is kept in the record.`
}

/** Outer spaces off, every run of spaces one space - the same cleaning the server does before it compares names. */
export function cleanNodeName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/** Why a group / category name cannot be sent, or null when it can. The server checks again (and refuses a name a sibling already has). */
export function nameProblem(raw: string): string | null {
  const name = cleanNodeName(raw)
  if (name === '') return 'Give it a name.'
  if (name.length > MAX_NAME_LENGTH) return `A name can be at most ${MAX_NAME_LENGTH} characters.`
  return null
}

/**
 * What the form says about the category when it is saved - ONLY what changed.
 *   undefined = the person did not touch it (send nothing: an untouched save never changes a category);
 *   null      = they chose "No category yet" for a competency that had one (take it out);
 *   a number  = the category to file it under.
 * `selected` is the Select's value: '' for none, else a category id.
 */
export function categoryChange(currentCategoryId: number | null, selected: string): number | null | undefined {
  const next = selected === '' ? null : Number(selected)
  if (next !== null && !Number.isFinite(next)) return undefined
  return next === currentCategoryId ? undefined : next
}

/** The sentence when the competency was saved but filing it failed - never "saved" without the rest of the truth. */
export function filingFailure(reason: string, created: boolean): string {
  const what = created ? 'The competency was created' : 'The competency was saved'
  return `${what}, but its category was not: ${reason.replace(/[.\s]+$/, '')}.${created ? ' Open it and choose the category again.' : ''}`
}
