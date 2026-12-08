/**
 * WHAT THE LIBRARY "DELETE THIS ITEM?" DIALOG SAYS ABOUT WHAT DEPENDS ON IT, AND WHETHER IT MAY BE DELETED (QF27, 5 Dec 2026; gap GAP20).
 *
 * The dialog asked `/competency/library/dependants` and, for Knowledge, Ability, Attitude, Behaviour and Task rows, got a 422 (no map for those kinds), so it could only say
 * "could not be checked". The server now answers for all of them, and the delete itself is refused (409) while a competency is built from the row. This file turns the
 * answer into the dialog's words, and says when the Delete button must be off - the same fact the server enforces, shown before the click instead of after it.
 *
 * `blocking` is what stops the delete (competencies built from the row); `total` and `breakdown` are the wider, softer "records that point at it" which are allowed to
 * lose their target. A count that failed to load is never a count of zero: the dialog says so and leaves the choice (the server still guards).
 *
 * Pure, so each state is tested without mounting the dialog.
 */
export interface DeleteImpact {
  total: number
  breakdown: { label: string; count: number }[]
  /** Competencies built from this row; null or absent when none. Sent by the server since QF27. */
  blocking?: { count: number; competencies: { id: number; name: string }[] } | null
  divergence?: { by_text: number; difference: number; reason: string } | null
}

export type DeleteImpactState = 'idle' | 'loading' | 'error'

export type DeleteImpactView =
  | { kind: 'loading' }
  | { kind: 'error' }
  /** Competencies are built from it: the delete is refused. */
  | { kind: 'blocked'; headline: string; detail: string }
  /** Other records point at it; they keep their own row and lose the link. */
  | { kind: 'used'; headline: string; breakdown: string }
  | { kind: 'free' }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function deleteImpactView(state: DeleteImpactState, impact: DeleteImpact | null): DeleteImpactView {
  if (state === 'loading') return { kind: 'loading' }
  if (state === 'error' || !impact) return { kind: 'error' }

  if (impact.blocking && impact.blocking.count > 0) {
    const names = impact.blocking.competencies.map((c) => c.name)
    const rest = impact.blocking.count - names.length
    const shown = names.join(', ') + (rest > 0 ? ` and ${rest} more` : '')
    return {
      kind: 'blocked',
      headline: `Used by ${plural(impact.blocking.count, 'competency', 'competencies')} (${shown})`,
      detail: `It cannot be deleted while ${impact.blocking.count === 1 ? 'that competency uses' : 'they use'} it. Remove it from ${impact.blocking.count === 1 ? 'that competency' : 'them'} first.`,
    }
  }

  if (impact.total === 0) return { kind: 'free' }

  return {
    kind: 'used',
    headline: `${plural(impact.total, 'record depends', 'records depend')} on it`,
    breakdown: impact.breakdown.filter((b) => b.count > 0).map((b) => `${b.count} ${b.label}`).join(', '),
  }
}

/** True when the server would refuse the delete, so the button is off. */
export const isDeleteBlocked = (state: DeleteImpactState, impact: DeleteImpact | null): boolean =>
  deleteImpactView(state, impact).kind === 'blocked'
