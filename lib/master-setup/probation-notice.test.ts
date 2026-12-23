import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  acceptDefaults,
  cleanDraft,
  listedSettings,
  noticeDefault,
  readDraft,
  readExample,
  sameDraft,
  withNoticeDays,
  withProbationMonths,
} from './probation-notice'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Probation and notice" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, and how the server's two examples are read.
 * The settings are shaped as the server lists them (`probation_months` has no default; `notice_days` has 30).
 */

const SETTINGS: AreaSetting[] = [
  { key: 'probation_months', label: 'Months of probation', type: 'months', unit: 'months', min: 1, max: 24, default: null, options: [], help: null },
  { key: 'notice_days', label: 'Days of notice', type: 'days', unit: 'days', min: 0, max: 365, default: 30, options: [], help: null },
]

describe('reading a rule', () => {
  it('starts a new rule from no probation and 30 days, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), { probation_months: null, notice_days: 30, fromDefaults: true, listed: { probation: true, notice: true } })
  })

  it('starts from the server’s own default notice when it gives one, and from 30 when it gives none or a number that cannot be right', () => {
    assert.equal(noticeDefault(SETTINGS), 30)
    assert.equal(noticeDefault([{ ...SETTINGS[1], default: 45 }]), 45)
    assert.equal(noticeDefault([{ ...SETTINGS[1], default: '60' }]), 60, 'a number sent as text')
    assert.equal(noticeDefault([{ ...SETTINGS[1], default: 400 }]), 30)
    assert.equal(noticeDefault([{ ...SETTINGS[1], default: -1 }]), 30)
    assert.equal(noticeDefault([{ ...SETTINGS[1], default: null }]), 30)
    assert.equal(noticeDefault([]), 30)
    assert.equal(readDraft(null, [{ ...SETTINGS[1], default: 45 }]).notice_days, 45)
  })

  it('reads a saved rule as it is, and a missing length as no default', () => {
    assert.deepEqual(readDraft({ probation_months: 6, notice_days: 60 }, SETTINGS), { probation_months: 6, notice_days: 60, fromDefaults: false, listed: { probation: true, notice: true } })
    assert.equal(readDraft({ probation_months: null, notice_days: 0 }, SETTINGS).probation_months, null)
    assert.equal(readDraft({ probation_months: null, notice_days: 0 }, SETTINGS).notice_days, 0, 'zero days is an answer, not a gap')
    assert.equal(readDraft({ notice_days: 15 }, SETTINGS).probation_months, null)
    assert.equal(readDraft({ probation_months: '12', notice_days: '45' }, SETTINGS).probation_months, 12, 'numbers sent as text')
    assert.equal(readDraft({ probation_months: 2.5, notice_days: 'x' }, SETTINGS).probation_months, null, 'what is not a whole number is not a length')
    assert.equal(readDraft({ probation_months: 6 }, SETTINGS).notice_days, 30, 'a missing notice is the starting one')
  })

  it('knows which of the two the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { probation: true, notice: true })
    assert.deepEqual(listedSettings([SETTINGS[1]]), { probation: false, notice: true })
    assert.deepEqual(listedSettings([]), { probation: false, notice: false })
  })
})

describe('what is sent', () => {
  it('is the two numbers and nothing else, so a draft’s own bookkeeping never reaches the server', () => {
    assert.deepEqual(cleanDraft(readDraft({ probation_months: 6, notice_days: 60 }, SETTINGS)), { probation_months: 6, notice_days: 60 })
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { probation_months: null, notice_days: 30 })
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft({ probation_months: 6, notice_days: 60 }, [SETTINGS[1]])), { notice_days: 60 })
    assert.deepEqual(cleanDraft(readDraft({ probation_months: 6, notice_days: 60 }, [SETTINGS[0]])), { probation_months: 6 })
    assert.deepEqual(cleanDraft(readDraft(null, [])), {})
  })

  it('does not decide what is allowed: a number the server will refuse is sent so it can say why', () => {
    const draft = withProbationMonths(withNoticeDays(readDraft(null, SETTINGS), 400), 0)
    assert.deepEqual(cleanDraft(draft), { probation_months: 0, notice_days: 400 })
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ probation_months: 6, notice_days: 30 }, SETTINGS)

  it('is a different number, and not the same number typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withNoticeDays(saved, 30)), true)
    assert.equal(sameDraft(saved, withNoticeDays(saved, 45)), false)
    assert.equal(sameDraft(saved, withProbationMonths(saved, 12)), false)
    assert.equal(sameDraft(saved, withProbationMonths(saved, null)), false)
  })

  it('is also the first save of the starting numbers, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no number moved')
    assert.equal(sameDraft(start, withNoticeDays(start, 30)), false, 'so is typing the same number')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft({ probation_months: 6, notice_days: 30 }, SETTINGS), saved), true)
  })
})

/** What the server sends, shaped as the contract writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2026-12-21', typical: true, person: null, ...person } } as unknown as PreviewResult
}

describe('reading the two examples', () => {
  it('reads a typical person’s probation and notice', () => {
    const example = readExample(result({ probation: { months: 6, joining: '2027-01-01', ends: '2027-06-30' }, notice: { days: 30, notice_date: '2026-12-21', last_working_day: '2027-01-20' } }))
    assert.deepEqual(example, {
      name: null,
      probation: { months: 6, joining: '2027-01-01', ends: '2027-06-30' },
      notice: { days: 30, noticeDate: '2026-12-21', lastWorkingDay: '2027-01-20' },
    })
  })

  it('names the person who was searched for', () => {
    const example = readExample(result({ typical: false, person: { id: 41, name: 'Priya Shah', joined: '2024-06-03' }, probation: { months: null, joining: '2027-01-01', ends: null }, notice: { days: 60, notice_date: '2026-12-21', last_working_day: '2027-02-19' } }))
    assert.equal(example.name, 'Priya Shah')
    assert.deepEqual(example.probation, { months: null, joining: '2027-01-01', ends: null }, 'no length: no end')
  })

  it('leaves out an example the server did not send, or sent in a shape that is not a day', () => {
    assert.deepEqual(readExample(result({})), { name: null, probation: null, notice: null })
    assert.equal(readExample(result({ probation: { months: 6, joining: 'soon', ends: '2027-06-30' } })).probation, null)
    assert.equal(readExample(result({ notice: { days: 30, notice_date: '2026-12-21', last_working_day: '' } })).notice, null)
    assert.equal(readExample(result({ notice: { days: 'many', notice_date: '2026-12-21', last_working_day: '2027-01-20' } })).notice, null)
    assert.equal(readExample(result({ probation: { months: 6, joining: '2027-02-31', ends: '2027-06-30' } })).probation, null, '31 Feb is not a day')
    assert.equal(readExample(result({ probation: { months: 6, joining: '2027-01-01', ends: 'later' } })).probation?.ends, null)
  })
})
