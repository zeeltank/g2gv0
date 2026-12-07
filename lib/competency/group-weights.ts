import type { GroupWeightsGroup, GroupWeightsPreview } from '../../services/competency/group-weights'

/**
 * WHAT THE GROUP-WEIGHTS PANEL SAYS AND HOW IT COUNTS WHILE SOMEONE TYPES (FO8, 7 Dec 2026). Pure, so every sentence and every number is tested without mounting anything.
 *
 * Owner-facing words: sentence case, no exclamation marks, no jargon. A number typed for a group is RELATIVE: the screen never blocks on a total, it says what the total comes to and that it is
 * scaled to 100 percent. `sharesFor` is the same rule the back end applies (App\Support\Competency\GroupWeights::shares), so a person sees what each group will count for while typing, before
 * anything is saved; the very same hand-worked cases are pinned here and in tests/Feature/GroupWeightsArithmeticTest.php. After a save the screen shows the back end's own answer.
 */

/** The bucket of competencies that have no group. Real group ids are always above 0. */
export const NOT_FILED = 0

export const NOT_FILED_LABEL = 'Not filed'

export const SWITCH_COPY = {
  label: 'Role fit uses these weights',
  help: 'When on, the overall role fit is a weighted average of the competency groups. When off, every requirement counts the same, as it always has.',
}

export const NOT_FILED_NOTE = 'Competencies that are not in any group count together as one group. It has no number of its own: it takes what the numbers above leave, and never less than an equal share, so they can never drop out of the score.'

export const READ_ONLY_NOTE = 'Only an HR Manager or an administrator can change these.'

/** One entry of the box: '' means no number. `ok: false` is something that is not a number from 0 to 100. */
export type ParsedWeight = { ok: true; value: number | null } | { ok: false }

export function parseWeight(text: string): ParsedWeight {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return { ok: true, value: null }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false }
  const value = Number(trimmed)
  return value >= 0 && value <= 100 ? { ok: true, value } : { ok: false }
}

/** group id -> what is in its box. */
export type WeightDraft = Record<number, string>

export function draftFrom(groups: GroupWeightsGroup[]): WeightDraft {
  const draft: WeightDraft = {}
  for (const group of groups) draft[group.id] = group.weight === null || group.weight === undefined ? '' : String(group.weight)
  return draft
}

/** The usable numbers of a draft (an empty or invalid box is nothing typed). */
export function typedFrom(draft: WeightDraft): Record<number, number> {
  const typed: Record<number, number> = {}
  for (const [id, text] of Object.entries(draft)) {
    const parsed = parseWeight(text)
    if (parsed.ok && parsed.value !== null) typed[Number(id)] = parsed.value
  }
  return typed
}

export function hasInvalid(draft: WeightDraft): boolean {
  return Object.values(draft).some((text) => !parseWeight(text).ok)
}

/** The boxes that differ from what is saved, as the body of a save. Invalid boxes are left out (the panel does not offer Save while one exists). */
export function changedWeights(draft: WeightDraft, groups: GroupWeightsGroup[]): Array<{ group_id: number; weight: number | null }> {
  const out: Array<{ group_id: number; weight: number | null }> = []
  for (const group of groups) {
    const parsed = parseWeight(draft[group.id] ?? '')
    if (!parsed.ok) continue
    const saved = group.weight === undefined ? null : group.weight
    if (parsed.value !== saved) out.push({ group_id: group.id, weight: parsed.value })
  }
  return out
}

const usable = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)

/**
 * What each bucket counts for, in percent, adding up to 100. The same rules as the back end:
 *  1. nothing typed: every bucket counts the same;
 *  2. a bucket with no number (and Not filed, which cannot be typed) shares equally what is left of 100 after the typed numbers, but NEVER LESS THAN AN EQUAL SHARE (100 / n);
 *  3. the typed numbers are scaled into whatever the buckets with no number leave, so typed numbers that already add up to 100 or more still leave each of those buckets an equal share;
 *  4. when every bucket has a number they are scaled to exactly 100; when every bucket has a number and all are 0, every bucket counts the same.
 */
export function sharesFor(buckets: number[], typed: Record<number, number | null | undefined>): Record<number, number> {
  const ids = Array.from(new Set(buckets))
  const out: Record<number, number> = {}
  if (ids.length === 0) return out

  const set: Record<number, number> = {}
  const unset: number[] = []
  for (const id of ids) {
    const value = id === NOT_FILED ? null : usable(typed[id])
    if (value === null) unset.push(id)
    else set[id] = value
  }
  const sum = Object.values(set).reduce((a, b) => a + b, 0)

  if (Object.keys(set).length === 0 || (unset.length === 0 && sum <= 0)) {
    for (const id of ids) out[id] = 100 / ids.length
    return out
  }
  if (unset.length === 0) {
    for (const id of ids) out[id] = (set[id] / sum) * 100
    return out
  }

  const each = Math.max(Math.max(0, 100 - sum) / unset.length, 100 / ids.length)
  const room = 100 - unset.length * each
  for (const id of ids) out[id] = id in set ? (sum > 0 ? (set[id] / sum) * room : 0) : each
  return out
}

/** 40 -> "40%", 33.333 -> "33.3%". */
export function percentText(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** "3 competencies in 1 category" / "no competencies yet". */
export function groupSizeText(group: Pick<GroupWeightsGroup, 'competencies' | 'categories'>): string {
  const c = group.competencies === 0 ? 'No competencies yet' : `${group.competencies} ${plural(group.competencies, 'competency', 'competencies')}`
  const k = group.categories === 0 ? '' : ` in ${group.categories} ${plural(group.categories, 'category', 'categories')}`
  return c + k
}

/** The line under the boxes: what was typed and how it is read. Never blocks on a total. */
export function totalLine(draft: WeightDraft, groupCount: number, hasNotFiled: boolean): string {
  const typed = typedFrom(draft)
  const count = Object.keys(typed).length
  if (count === 0) return 'No numbers yet, so every group counts the same.'

  const total = Math.round(Object.values(typed).reduce((a, b) => a + b, 0) * 100) / 100
  const noNumber = groupCount - count + (hasNotFiled ? 1 : 0)
  if (noNumber > 0) {
    // what each group with no number (and Not filed) counts for: what is left, but never less than an equal share
    const each = Math.max(Math.max(0, 100 - total) / noNumber, 100 / (groupCount + (hasNotFiled ? 1 : 0)))
    const who = noNumber === 1 ? 'The group with no number counts' : 'The groups with no number count'
    return `You typed ${total} in total. ${who} for ${percentText(each)}${noNumber === 1 ? '' : ' each'} (never less than an equal share) and your numbers are scaled into the rest.`
  }
  return total === 100 ? 'Total 100%.' : `You typed ${total} in total. Total 100% after we scale it.`
}

/** What turning the switch on would change, from the server's numbers; null when they are not available (an older back end) so nothing is guessed. */
export function previewSentence(preview: GroupWeightsPreview | null | undefined, on = false): string | null {
  if (!preview || !preview.available) return null
  const verb = on ? 'This' : 'Turning this on'
  let sentence: string
  if (preview.people_with_fit === 0) {
    sentence = `${verb} changes nothing today: no one has a role fit to compare yet.`
  } else if (preview.people_changed === 0) {
    sentence = `${on ? 'This does not change' : 'Turning this on would not change'} anyone's role fit today (${preview.people_with_fit} ${plural(preview.people_with_fit, 'person', 'people')} checked).`
  } else {
    sentence = `${verb} changes the role fit of ${preview.people_changed} of ${preview.people_with_fit} ${plural(preview.people_with_fit, 'person', 'people')}, by ${preview.average_points} points on average and by up to ${preview.largest_points}.`
  }
  if (preview.limited) sentence += ` Only the first ${preview.limit ?? preview.people_checked} people were counted.`
  return sentence
}

/** What the confirm step says before the switch is turned on. */
export function confirmCopy(preview: GroupWeightsPreview | null | undefined, anyNumber: boolean): { title: string; body: string[] } {
  return {
    title: `Turn on "${SWITCH_COPY.label}"?`,
    body: [
      SWITCH_COPY.help,
      previewSentence(preview) ?? 'The numbers this would change could not be shown.',
      anyNumber ? 'Groups are weighted by the numbers saved here.' : 'No numbers are saved yet, so every group would count the same.',
      'It changes the role fit shown for your people, and you can turn it off again at any time.',
    ],
  }
}
