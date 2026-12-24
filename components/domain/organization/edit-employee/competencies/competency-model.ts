/**
 * What the Competencies part works out from what the server sent, with no screen in it (lib/organization/employee-competencies-model.test.ts).
 *
 * THE ONE SOURCE. Every status and the headline come from `GET /competency/gap`: the rows' own `state`, and the server's list of mandatory items below the target. Nothing here
 * averages a rating or compares a level with a target; a level is printed as the server sent it (lib/competency/level-display), and a row the server has no verdict for is
 * never drawn as a pass.
 */
import { formatLevel, sourceLabel } from '@/lib/competency/capability-report'
import { engineStateLabel, isUnreliableState } from '@/lib/competency/engine-state'
import { describeLevel } from '@/lib/competency/level-display'
import type { CompetencyGap, CompetencyGapRow } from '@/services/competency/gap'
import type { CapabilityChange } from '@/services/competency/capability-progress'
import type { KasbaRatingItem } from '@/services/organization/employee-profile-service'
import { dayText } from '../profile/shared'

/** What the part says in place of the items for anybody the server does not let read item ratings. */
export const ITEMS_HR_ONLY = 'Item ratings are visible to HR only.'

export type RowStatus = 'met' | 'gap' | 'not_assessed' | 'mandatory_below' | 'no_target' | 'unverified' | 'stale' | 'unconfirmed'

export const STATUS_LABEL: Record<RowStatus, string> = {
  met: 'Met',
  gap: 'Gap',
  not_assessed: 'Not assessed',
  mandatory_below: 'Mandatory below target',
  no_target: engineStateLabel('no_target') ?? 'No target',
  unverified: engineStateLabel('unverified') ?? 'Unverified',
  stale: engineStateLabel('stale') ?? 'Stale',
  unconfirmed: 'Not confirmed',
}

/** The chip's look. Only a met competency is drawn as a pass, only a shortfall as a warning, a mandatory shortfall as an error; everything the server could not confirm is neutral. */
export const STATUS_VARIANT: Record<RowStatus, 'success' | 'warning' | 'error' | 'default' | 'inactive'> = {
  met: 'success',
  gap: 'warning',
  not_assessed: 'default',
  mandatory_below: 'error',
  no_target: 'inactive',
  unverified: 'inactive',
  stale: 'inactive',
  unconfirmed: 'inactive',
}

/** The four chips the legend shows. */
export const LEGEND: ReadonlyArray<RowStatus> = ['met', 'gap', 'not_assessed', 'mandatory_below']

/** The competencies the server lists a mandatory item below the target for (`mandatory_below_required`). */
export function flaggedCompetencies(gap: CompetencyGap | null | undefined): Set<number> {
  return new Set((gap?.mandatory_below_required ?? []).map((entry) => Number(entry.competency_id)))
}

/**
 * The one status chip of a row. A reading the server could not confirm (no target, only the person's own rating, too old) or has not made is said as that, never as met or
 * short; a competency with a mandatory item below the target is "Mandatory below target" even when its level as a whole reaches the target, because an average can sit above the
 * bar while a mandatory item inside it does not; otherwise the row's own state decides.
 */
export function rowStatusOf(row: Pick<CompetencyGapRow, 'competency_id' | 'state'>, flagged: ReadonlySet<number>): RowStatus {
  if (isUnreliableState(row.state)) return row.state
  if (row.state === 'unmeasured') return 'not_assessed'
  if (flagged.has(Number(row.competency_id))) return 'mandatory_below'
  if (row.state === 'met') return 'met'
  if (row.state === 'gap') return 'gap'
  return 'unconfirmed'
}

export type Headline = { met: number; required: number; mandatoryBelow: number }

/** "4 of 9 competencies met" and "2 mandatory below target": counted from the rows' chips and the server's list, nothing else. */
export function headlineOf(gap: CompetencyGap): Headline {
  const flagged = flaggedCompetencies(gap)
  const rows = gap.competencies ?? []
  const stated = gap.coverage?.competencies_required
  return {
    met: rows.filter((row) => rowStatusOf(row, flagged) === 'met').length,
    required: typeof stated === 'number' && stated >= rows.length ? stated : rows.length,
    mandatoryBelow: rows.filter((row) => rowStatusOf(row, flagged) === 'mandatory_below').length,
  }
}

/** The level a competency has reached as it is printed ("2.8", "3"), or '' when nothing is measured. One decimal at most, never rounded up into a level not yet reached. */
export const reachedText = (value: number | null | undefined): string => describeLevel(value)?.number ?? ''

/** "40% measured" when the level speaks for only part of the competency, else ''. */
export function measuredText(row: Pick<CompetencyGapRow, 'coverage'>): string {
  return row.coverage > 0 && row.coverage < 1 ? `${Math.round(row.coverage * 100)}% measured` : ''
}

/* ── items ──────────────────────────────────────────────────────────────────────────────────────────────────────────────── */

const TYPE_ORDER = ['knowledge', 'ability', 'skill', 'behaviour', 'attitude']

/** "Knowledge", "Ability", "Skill", "Behaviour", "Attitude": the kind of an item in words. */
export function typeWord(type: string | null | undefined): string {
  const word = String(type ?? '').trim().toLowerCase()
  return word === '' ? 'Item' : `${word.charAt(0).toUpperCase()}${word.slice(1)}`
}

/** The name an item is shown under. */
export function itemTitle(item: Pick<KasbaRatingItem, 'title' | 'title_missing' | 'item_label'>): string {
  if (item.title_missing) return 'Library item missing'
  return item.title ?? item.item_label ?? 'Untitled'
}

/** An item's share of its competency. The server sends a decimal string; 1 when it sends none. */
export function itemWeight(item: Pick<KasbaRatingItem, 'weight'>): number {
  const weight = Number(item.weight)
  return Number.isFinite(weight) && weight > 0 ? weight : 1
}

/** The items of each competency, in the order Knowledge, Ability, Skill, Behaviour, Attitude and then by name. */
export function itemsByCompetency(items: ReadonlyArray<KasbaRatingItem>): Map<number, KasbaRatingItem[]> {
  const rank = (type: string) => {
    const index = TYPE_ORDER.indexOf((type || '').toLowerCase())
    return index === -1 ? TYPE_ORDER.length : index
  }
  const map = new Map<number, KasbaRatingItem[]>()
  for (const item of items) {
    if (item.competency_id == null) continue
    const list = map.get(item.competency_id) ?? []
    list.push(item)
    map.set(item.competency_id, list)
  }
  for (const list of map.values()) list.sort((a, b) => rank(a.kasba_type) - rank(b.kasba_type) || itemTitle(a).localeCompare(itemTitle(b)))
  return map
}

/**
 * What a rating is sent with. The note is carried on EVERY rating: the server writes the note with the rating and a request without one stores none. So a click on a number
 * re-sends the note the item already has (`note` is undefined), a note the person wrote is sent as written, and a note they cleared (an empty text) is sent as nothing.
 */
export function noteToSend(item: Pick<KasbaRatingItem, 'note'>, note?: string): { note?: string } {
  if (note === undefined) return item.note ? { note: item.note } : {}
  return note.length > 0 ? { note } : {}
}

/** Who rated an item and when, in one line: "Rated by Asha Patel · 23 Dec 2026 · self-assessed". '' when nothing is known. */
export function provenanceText(item: Pick<KasbaRatingItem, 'assessor_name' | 'rated_at' | 'source'>): string {
  const day = dayText(item.rated_at)
  const parts = [item.assessor_name ? `Rated by ${item.assessor_name}` : day ? 'Rated' : '', day, item.source === 'self' ? 'self-assessed' : '']
  return parts.filter(Boolean).join(' · ')
}

/* ── how it changed ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** The recorded changes of one competency, in the order the server gave them (newest first). */
export function changesOf(history: ReadonlyArray<CapabilityChange> | null | undefined, competencyId: number): CapabilityChange[] {
  return (history ?? []).filter((change) => Number(change.competency_id) === Number(competencyId))
}

export type ChangeLine = { when: string; item: string; from: string; to: string; source: string }

/** One recorded change in words: when, which item, the level before and after, and what caused it. A first rating is "First rating", never a rise from nothing. */
export function changeLine(change: CapabilityChange): ChangeLine {
  return {
    when: dayText(change.changed_at) || 'Date not recorded',
    item: change.item_label || 'Whole competency',
    from: change.old_rating === null || change.old_rating === undefined ? 'First rating' : `Level ${formatLevel(change.old_rating)}`,
    to: `Level ${formatLevel(change.new_rating)}`,
    source: [sourceLabel(change), change.course_title ? change.course_title : '', change.assessor_name ? `by ${change.assessor_name}` : ''].filter(Boolean).join(' · '),
  }
}
