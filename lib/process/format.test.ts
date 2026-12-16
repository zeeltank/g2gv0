import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dueState, formatDateTime, formatDay, parseServerTime, updatedWords } from './format'

// Midday in the middle of the world, so the calendar day is the same in every time zone a test might run in.
const NOW = new Date(2026, 11, 15, 12, 0, 0)
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0, 0).toISOString()

describe('dates the way a person reads them', () => {
  it('leaves the year out for this year and puts it in for any other', () => {
    assert.equal(formatDay(at(19), NOW), '19 Dec')
    assert.equal(formatDay(new Date(2027, 0, 4, 12).toISOString(), NOW), '4 Jan 2027')
    assert.equal(formatDay(null, NOW), '')
    assert.equal(formatDay('not a date', NOW), '')
  })

  it('reads a time with no offset as UTC (what the server writes), a bare day as that day, and a time with an offset as it says', () => {
    assert.equal(parseServerTime('2026-12-19 09:30:00')?.toISOString(), '2026-12-19T09:30:00.000Z')
    assert.equal(parseServerTime('2026-12-19')?.getDate(), 19, 'a bare day is that day in any zone')
    assert.equal(parseServerTime('2026-12-19T09:30:00Z')?.toISOString(), '2026-12-19T09:30:00.000Z')
    assert.equal(parseServerTime(''), null)
  })

  it('writes a time of day as "3:30 pm"', () => {
    assert.match(formatDateTime(new Date(2026, 11, 19, 15, 30).toISOString(), NOW), /^19 Dec, 3:30 pm$/)
  })
})

describe('a due date as a sentence', () => {
  it('says today, tomorrow, a date, and how late it is', () => {
    assert.deepEqual(dueState(at(15, 18), NOW), { text: 'Due today', overdue: false })
    assert.deepEqual(dueState(at(16), NOW), { text: 'Due tomorrow', overdue: false })
    assert.deepEqual(dueState(at(19), NOW), { text: 'Due 19 Dec', overdue: false })
    assert.deepEqual(dueState(at(14), NOW), { text: 'Overdue by 1 day', overdue: true })
    assert.deepEqual(dueState(at(12), NOW), { text: 'Overdue by 3 days', overdue: true })
    assert.equal(dueState(null, NOW), null)
  })

  it('counts days on the calendar, not in hours: 11 pm last night is yesterday, not "today"', () => {
    assert.equal(dueState(new Date(2026, 11, 14, 23, 0).toISOString(), NOW)?.text, 'Overdue by 1 day')
  })
})

describe('when something was last touched', () => {
  it('says today, yesterday, a few days, then the date', () => {
    assert.equal(updatedWords(at(15, 8), NOW), 'Today')
    assert.equal(updatedWords(at(14), NOW), 'Yesterday')
    assert.equal(updatedWords(at(11), NOW), '4 days ago')
    assert.equal(updatedWords(at(1), NOW), '1 Dec')
    assert.equal(updatedWords(null, NOW), '')
  })
})
