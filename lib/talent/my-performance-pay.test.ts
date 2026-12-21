import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PerfBonus, PerfCompensation } from '../../services/talent/performance'
import {
  appraisalIsSettled,
  appraisalWords,
  applicationWords,
  bonusWords,
  dayOf,
  formatDay,
  formatRating,
  goalStatusWords,
  moveStatusWords,
  reviewStageWords,
  todayIso,
} from './my-format'
import { ownApprovedRevisions, ownDecidedBonuses, revisionInForce } from './my-pay'

/**
 * The two small rule files behind "My performance" and "My compensation": which pay records an employee may see (lib/talent/my-pay.ts) and the words and days the
 * screens use (lib/talent/my-format.ts). Both are pure, so they are pinned here without a screen; the screens' own tests prove they are the ones drawn.
 */

const ME = 28
const OTHER = 99

const revision = (over: Partial<PerfCompensation>): PerfCompensation =>
  ({ id: 1, user_id: ME, status: 'approved', effective_date: '2026-04-01', currency: 'INR', current_ctc: 100, proposed_ctc: 110, ...over }) as PerfCompensation

const bonus = (over: Partial<PerfBonus>): PerfBonus =>
  ({ id: 1, user_id: ME, status: 'approved', payout_date: '2026-06-30', payout_month: '2026-06', currency: 'INR', amount: 10, ...over }) as PerfBonus

describe('pay revisions an employee may see', () => {
  it('keeps the caller\'s own approved revisions and nothing else', () => {
    const rows = [
      revision({ id: 1 }),
      revision({ id: 2, status: 'draft' }),
      revision({ id: 3, status: 'pending_approval' }),
      revision({ id: 4, status: 'rejected' }),
      revision({ id: 5, user_id: OTHER }),
      revision({ id: 6, user_id: String(ME) as unknown as number }),
    ]
    assert.deepEqual(ownApprovedRevisions(rows, ME).map((row) => row.id).sort(), [1, 6])
  })

  it('puts the revision that took effect last first, a revision with no day last, and breaks a tie by the newer record', () => {
    const rows = [
      revision({ id: 1, effective_date: '2024-04-01' }),
      revision({ id: 2, effective_date: null }),
      revision({ id: 3, effective_date: '2026-04-01 00:00:00' }),
      revision({ id: 4, effective_date: '2026-04-01' }),
    ]
    assert.deepEqual(ownApprovedRevisions(rows, ME).map((row) => row.id), [4, 3, 1, 2])
  })

  it('takes the revision in force from the ones whose day has come, never a future one', () => {
    const rows = ownApprovedRevisions([revision({ id: 1, effective_date: '2026-04-01' }), revision({ id: 2, effective_date: '2099-04-01' }), revision({ id: 3, effective_date: '2025-04-01' })], ME)
    assert.equal(revisionInForce(rows, '2026-12-21')?.id, 1)
    assert.equal(revisionInForce(rows, '2025-12-21')?.id, 3)
    assert.equal(revisionInForce(rows, '2020-01-01'), null, 'nothing in force yet')
    assert.equal(revisionInForce(ownApprovedRevisions([revision({ id: 9, effective_date: null })], ME), '2026-12-21')?.id, 9, 'a revision with no day is taken as in force')
  })
})

describe('bonuses an employee may see', () => {
  it('keeps the caller\'s own approved and paid bonuses, latest payout first, and nothing else', () => {
    const rows = [
      bonus({ id: 1, payout_date: '2026-06-30' }),
      bonus({ id: 2, status: 'paid', payout_date: '2027-03-31' }),
      bonus({ id: 3, status: 'draft' }),
      bonus({ id: 4, status: 'pending_approval' }),
      bonus({ id: 5, status: 'rejected' }),
      bonus({ id: 6, user_id: OTHER, status: 'paid' }),
      bonus({ id: 7, payout_date: null, payout_month: '2026-12' }),
    ]
    assert.deepEqual(ownDecidedBonuses(rows, ME).map((row) => row.id), [2, 7, 1])
  })
})

describe('days and words', () => {
  it('spells a day the way a person writes it, from three numbers and never through UTC', () => {
    assert.equal(formatDay('2027-01-12'), '12 Jan 2027')
    assert.equal(formatDay('2027-01-02 09:30:00'), '2 Jan 2027')
    assert.equal(formatDay('2027-12-31T23:59:59Z'), '31 Dec 2027')
    for (const bad of [null, undefined, '', 'soon', '2027-13-01', '2027-00-10']) assert.equal(formatDay(bad as never), null, String(bad))
    assert.equal(dayOf('2026-04-01 00:00:00'), '2026-04-01')
    assert.equal(dayOf('April'), null)
  })

  it('writes today in the browser\'s own zone', () => {
    assert.equal(todayIso(new Date(2026, 0, 5, 0, 30)), '2026-01-05')
    assert.equal(todayIso(new Date(2026, 11, 31, 23, 59)), '2026-12-31')
  })

  it('writes a rating to one decimal and says nothing for no rating', () => {
    assert.equal(formatRating(4), '4.0')
    assert.equal(formatRating(4.25), '4.3')
    assert.equal(formatRating(null), null)
    assert.equal(formatRating(Number.NaN), null)
  })

  it('has a sentence for every status the server knows, and shows an unknown one as written instead of dropping it', () => {
    assert.equal(applicationWords('Interviewing').label, 'Interview stage')
    assert.equal(applicationWords('Rejected').label, 'Not selected')
    assert.equal(applicationWords('on_hold').label, 'On hold')
    assert.equal(moveStatusWords('Pending').label, 'Waiting for approval')
    assert.equal(reviewStageWords('calibration').label, 'Being reviewed', 'the word calibration is HR\'s, not the employee\'s')
    assert.ok(!/calibrat/i.test(reviewStageWords('calibration').label))
    assert.equal(goalStatusWords('partially_achieved').label, 'Partly achieved')
    assert.equal(appraisalWords('rejected').label, 'Sent back for changes')
    assert.equal(bonusWords('approved').label, 'Approved, not paid yet')
    assert.equal(bonusWords('paid').label, 'Paid')
    assert.equal(reviewStageWords(null).label, 'Unknown')
  })

  it('treats only an approved appraisal as settled', () => {
    assert.equal(appraisalIsSettled('approved'), true)
    for (const status of ['draft', 'pending_approval', 'rejected', null, undefined, '']) assert.equal(appraisalIsSettled(status as never), false, String(status))
  })
})
