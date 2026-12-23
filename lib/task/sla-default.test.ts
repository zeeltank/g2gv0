import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { applyAnswer, noteFor, noteText, ownsDate, ownsTime, readAnswer, type SlaFill } from './sla-default'

/**
 * The due time the server suggests on the Create Task form, without a browser: what the server's answer is read as, and what the form may take of it. The rule that matters is that a
 * day or a time a person typed or picked is never overwritten, and that only what this feature filled is ever taken back. None of this counts hours: every day and time below is
 * written down as the server's answer.
 */

const CLOCK = { hours: 4, due_date: '2027-01-05', time_end: '11:00', source: 'organisation' }
const NONE = { hours: null, due_date: null, time_end: null, source: 'default' }

const FILL: SlaFill = { dueDate: '2027-01-05', timeEnd: '11:00', hours: 4 }

describe('reading the server’s answer', () => {
  it('reads hours, a day and a time', () => {
    assert.deepEqual(readAnswer(CLOCK), { kind: 'clock', hours: 4, dueDate: '2027-01-05', timeEnd: '11:00' })
  })

  it('reads a priority with no clock: hours, day and time all null', () => {
    assert.deepEqual(readAnswer(NONE), { kind: 'none' })
    assert.deepEqual(readAnswer({ hours: null }), { kind: 'none' })
  })

  it('reads a time with seconds, and a clock with no time', () => {
    assert.equal((readAnswer({ ...CLOCK, time_end: '16:30:00' }) as { timeEnd: string }).timeEnd, '16:30')
    assert.equal((readAnswer({ ...CLOCK, time_end: null }) as { timeEnd: string | null }).timeEnd, null)
    assert.equal((readAnswer({ ...CLOCK, time_end: 'late' }) as { timeEnd: string | null }).timeEnd, null)
  })

  it('is not an answer when the hours or the day cannot be read, so nothing is changed', () => {
    assert.equal(readAnswer(null), null)
    assert.equal(readAnswer(undefined), null)
    assert.equal(readAnswer('soon'), null)
    assert.equal(readAnswer([]), null, 'an array has no hours')
    assert.equal(readAnswer({}), null, 'a missing member is not "no clock": only an explicit null is')
    assert.equal(readAnswer({ due_date: '2027-01-05' }), null)
    assert.equal(readAnswer({ ...CLOCK, hours: 0 }), null)
    assert.equal(readAnswer({ ...CLOCK, hours: 2.5 }), null)
    assert.equal(readAnswer({ ...CLOCK, hours: '4' }), null)
    assert.equal(readAnswer({ ...CLOCK, due_date: null }), null)
    assert.equal(readAnswer({ ...CLOCK, due_date: '2027-02-31' }), null)
    assert.equal(readAnswer({ ...CLOCK, due_date: 'tomorrow' }), null)
  })
})

describe('what the form may write over', () => {
  it('owns a due date that is empty, or exactly what was filled last', () => {
    assert.equal(ownsDate({ dueDate: '', timeEnd: '' }, null), true)
    assert.equal(ownsDate({ dueDate: '2027-01-05', timeEnd: '' }, FILL), true)
    assert.equal(ownsDate({ dueDate: '2027-01-06', timeEnd: '' }, FILL), false, 'a day a person picked')
    assert.equal(ownsDate({ dueDate: '2027-01-06', timeEnd: '' }, null), false, 'a day typed before anything was filled')
  })

  it('owns an end time that is empty, or exactly what was filled last', () => {
    assert.equal(ownsTime({ dueDate: '', timeEnd: '' }, null), true)
    assert.equal(ownsTime({ dueDate: '', timeEnd: '11:00' }, FILL), true)
    assert.equal(ownsTime({ dueDate: '', timeEnd: '15:00' }, FILL), false)
    assert.equal(ownsTime({ dueDate: '', timeEnd: '11:00' }, { ...FILL, timeEnd: null }), false, 'a time the feature did not fill is the person’s')
  })
})

describe('putting an answer in the form', () => {
  const clock = readAnswer(CLOCK)
  const none = readAnswer(NONE)

  it('fills an empty due date and an empty end time, and remembers what it filled', () => {
    assert.deepEqual(applyAnswer({ dueDate: '', timeEnd: '' }, null, clock), {
      fields: { dueDate: '2027-01-05', timeEnd: '11:00' },
      fill: { dueDate: '2027-01-05', timeEnd: '11:00', hours: 4 },
    })
  })

  it('keeps a day the person typed or picked, and the feature owns nothing then', () => {
    assert.deepEqual(applyAnswer({ dueDate: '2027-02-01', timeEnd: '' }, null, clock), { fields: { dueDate: '2027-02-01', timeEnd: '' }, fill: null })
  })

  it('keeps a day the person changed after it was filled', () => {
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-20', timeEnd: '11:00' }, FILL, clock), { fields: { dueDate: '2027-01-20', timeEnd: '11:00' }, fill: null })
  })

  it('writes over its own fill when another priority is picked', () => {
    const next = readAnswer({ hours: 8, due_date: '2027-01-06', time_end: '15:00', source: 'organisation' })
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-05', timeEnd: '11:00' }, FILL, next), {
      fields: { dueDate: '2027-01-06', timeEnd: '15:00' },
      fill: { dueDate: '2027-01-06', timeEnd: '15:00', hours: 8 },
    })
  })

  it('fills the day but keeps an end time the person typed', () => {
    assert.deepEqual(applyAnswer({ dueDate: '', timeEnd: '17:30' }, null, clock), {
      fields: { dueDate: '2027-01-05', timeEnd: '17:30' },
      fill: { dueDate: '2027-01-05', timeEnd: null, hours: 4 },
    })
  })

  it('fills the day alone when the server gave no time', () => {
    const answer = readAnswer({ ...CLOCK, time_end: null })
    assert.deepEqual(applyAnswer({ dueDate: '', timeEnd: '' }, null, answer), { fields: { dueDate: '2027-01-05', timeEnd: '' }, fill: { dueDate: '2027-01-05', timeEnd: null, hours: 4 } })
  })

  it('takes back only what it filled when the priority has no clock', () => {
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-05', timeEnd: '11:00' }, FILL, none), { fields: { dueDate: '', timeEnd: '' }, fill: null })
  })

  it('leaves a day the person chose alone when the priority has no clock', () => {
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-20', timeEnd: '11:00' }, FILL, none), { fields: { dueDate: '2027-01-20', timeEnd: '' }, fill: null }, 'the day is theirs; the time was filled, so it goes')
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-05', timeEnd: '16:00' }, FILL, none), { fields: { dueDate: '', timeEnd: '16:00' }, fill: null }, 'the time is theirs; the day was filled, so it goes')
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-20', timeEnd: '16:00' }, FILL, none), { fields: { dueDate: '2027-01-20', timeEnd: '16:00' }, fill: null })
  })

  it('has nothing to take back when nothing was ever filled', () => {
    assert.deepEqual(applyAnswer({ dueDate: '2027-01-20', timeEnd: '16:00' }, null, none), { fields: { dueDate: '2027-01-20', timeEnd: '16:00' }, fill: null })
    assert.deepEqual(applyAnswer({ dueDate: '', timeEnd: '' }, null, none), { fields: { dueDate: '', timeEnd: '' }, fill: null })
  })

  it('changes nothing for an answer that is not one', () => {
    const fields = { dueDate: '2027-01-05', timeEnd: '11:00' }
    assert.deepEqual(applyAnswer(fields, FILL, null), { fields, fill: FILL })
  })

  it('does not change the fields it was given', () => {
    const fields = { dueDate: '', timeEnd: '' }
    applyAnswer(fields, null, clock)
    assert.deepEqual(fields, { dueDate: '', timeEnd: '' })
  })
})

describe('the line under the due date', () => {
  it('is there while the form still holds what was filled', () => {
    assert.deepEqual(noteFor({ dueDate: '2027-01-05', timeEnd: '11:00' }, FILL), { dueDate: '2027-01-05', timeEnd: '11:00', hours: 4 })
  })

  it('is not there when nothing was filled, or when the person changed the day', () => {
    assert.equal(noteFor({ dueDate: '2027-01-05', timeEnd: '11:00' }, null), null)
    assert.equal(noteFor({ dueDate: '2027-01-06', timeEnd: '11:00' }, FILL), null)
    assert.equal(noteFor({ dueDate: '', timeEnd: '' }, FILL), null)
  })

  it('does not name a time the person changed', () => {
    assert.equal(noteFor({ dueDate: '2027-01-05', timeEnd: '17:00' }, FILL)?.timeEnd, null)
    assert.equal(noteFor({ dueDate: '2027-01-05', timeEnd: '' }, FILL)?.timeEnd, null)
  })

  it('says the day, the time and the hours in plain words', () => {
    assert.equal(noteText({ dueDate: '2027-01-05', timeEnd: '11:00', hours: 4 }, '2027-01-04'), 'Due 5 Jan, 11:00 AM: 4 working hours after you create it. You can change it.')
    assert.equal(noteText({ dueDate: '2027-01-05', timeEnd: '16:30', hours: 24 }, '2027-01-04'), 'Due 5 Jan, 4:30 PM: 24 working hours after you create it. You can change it.')
  })

  it('says one hour as one hour, and the year when the day is not in this year', () => {
    assert.equal(noteText({ dueDate: '2027-01-05', timeEnd: '11:00', hours: 1 }, '2027-01-04'), 'Due 5 Jan, 11:00 AM: 1 working hour after you create it. You can change it.')
    assert.equal(noteText({ dueDate: '2027-01-05', timeEnd: '11:00', hours: 4 }, '2026-12-31'), 'Due 5 Jan 2027, 11:00 AM: 4 working hours after you create it. You can change it.')
  })

  it('says only the day when no time was filled', () => {
    assert.equal(noteText({ dueDate: '2027-01-05', timeEnd: null, hours: 4 }, '2027-01-04'), 'Due 5 Jan: 4 working hours after you create it. You can change it.')
  })
})
