import type { CompetencyGap } from '../../services/competency/gap'

/**
 * WHAT THE "YOUR REQUIRED LEARNING" BLOCK MAY HONESTLY SAY WHEN NO COURSE IS ASSIGNED (QF30, 5 Dec 2026; GAP22).
 *
 * The block used to show a green tick and "You're meeting every requirement for your role" whenever no course had been assigned - it never looked at the gap. Seen in
 * the browser (dev, tenant 6): user 63's row "Secure Software Engineering - 2.27 of 3 required, gap 0.73" sat directly above that sentence, and user 42, whose role has NO
 * requirements at all, got "No requirements defined yet" and the same green sentence on one page. "No course assigned" and "no gap" are different facts.
 *
 *   unknown          the gap is not loaded (or the caller has none)   -> say nothing, never claim "met"
 *   no-requirements  the role has no requirements                      -> the card above already says so; say nothing more
 *   gap-no-course    at least one requirement is below the level, no course is linked  -> name them and say what to do
 *   unmeasured       nothing is below the level but some requirements have no rating   -> say that, never "met"
 *   unconfirmed      (FO1d) nothing is below the level, but some requirement is "no target", "unverified" or "stale" once an organisation turns an engine switch on -> say that, never "met"
 *   all-met          EVERY requirement is `met`                         -> the green tick, and only then (a state this build has never heard of is not `met`)
 *
 * Pure, so each state is tested without mounting the screen. Rows that DO carry an assigned course or a "no course available" flag are drawn by the panel itself;
 * this decides the empty case only.
 */
export type LearningEmptyState =
  | { kind: 'unknown' }
  | { kind: 'no-requirements' }
  | { kind: 'gap-no-course'; below: string[] }
  | { kind: 'unmeasured'; count: number }
  | { kind: 'unconfirmed'; count: number }
  | { kind: 'all-met' }

export function learningEmptyState(gap: CompetencyGap | null | undefined): LearningEmptyState {
  if (!gap) return { kind: 'unknown' }
  const rows = gap.competencies ?? []
  if (rows.length === 0) return { kind: 'no-requirements' }

  const below = rows.filter((r) => r.state === 'gap').map((r) => r.competency_name)
  if (below.length > 0) return { kind: 'gap-no-course', below }

  const unmeasured = rows.filter((r) => r.state === 'unmeasured').length
  if (unmeasured > 0) return { kind: 'unmeasured', count: unmeasured }

  const unconfirmed = rows.filter((r) => r.state !== 'met').length
  if (unconfirmed > 0) return { kind: 'unconfirmed', count: unconfirmed }

  return { kind: 'all-met' }
}
