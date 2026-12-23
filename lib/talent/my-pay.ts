/**
 * Which pay records an employee may see on "My compensation".
 *
 * Two rules, both applied here so a screen cannot forget them:
 *
 *   1. Only the signed-in person's own rows. The pay endpoints answer an employee with the people the request names; the screen asks for its own user and still
 *      drops any row that is not theirs, so a server that ignored the request could not put a colleague's pay on this screen.
 *   2. Only decided records. A revision that is a draft, waiting for approval or sent back is a proposal HR is still working on; a bonus that is not approved is the
 *      same. They are not the employee's to read until they are approved, so they are not drawn at all (not even as "pending", which would tell them a figure exists).
 */

import type { PerfBonus, PerfCompensation } from '@/services/talent/performance'
import { dayOf } from './my-format'

/** Newest day first; a record with no day sorts last. */
function newestFirst(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a < b ? 1 : -1
}

/** The caller's own approved pay revisions, the one that took effect last first. */
export function ownApprovedRevisions(rows: PerfCompensation[], me: number): PerfCompensation[] {
  return rows
    .filter((row) => Number(row.user_id) === me && row.status === 'approved')
    .sort((a, b) => newestFirst(dayOf(a.effective_date), dayOf(b.effective_date)) || b.id - a.id)
}

/** The revision in force on `today`: the newest approved one whose day has come (a revision with no day is taken as already in force). */
export function revisionInForce(revisions: PerfCompensation[], today: string): PerfCompensation | null {
  return revisions.find((row) => {
    const day = dayOf(row.effective_date)
    return day === null || day <= today
  }) ?? null
}

/** The caller's own bonuses that have been approved or paid, the latest payout first. */
export function ownDecidedBonuses(rows: PerfBonus[], me: number): PerfBonus[] {
  return rows
    .filter((row) => Number(row.user_id) === me && (row.status === 'approved' || row.status === 'paid'))
    .sort((a, b) => newestFirst(dayOf(a.payout_date) ?? dayOf(a.payout_month ? `${a.payout_month}-01` : null), dayOf(b.payout_date) ?? dayOf(b.payout_month ? `${b.payout_month}-01` : null)) || b.id - a.id)
}
