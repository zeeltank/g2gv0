import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../services/core'
import {
  currentMonth, dataOf, dayText, dayTimeText, fieldMessagesOf, NOT_ON_THIS_SERVER, readProblem, sentenceOf, sizeText, statusOf, timeText, todayDateOnly,
} from '../../components/domain/organization/edit-employee/profile/shared'

/** The small rules every tab of the employee drawer shares: how a date, a time and a size are written, and how a failed request becomes one sentence. */

describe('dates and times as the drawer writes them', () => {
  it('writes a day as "23 Dec 2026" whatever shape the server sent it in', () => {
    assert.equal(dayText('2026-12-23'), '23 Dec 2026')
    assert.equal(dayText('2026-12-23 09:30:00'), '23 Dec 2026')
    assert.equal(dayText('2026-12-23T09:30:00+05:30'), '23 Dec 2026')
    assert.equal(dayText('2026-03-02'), '2 Mar 2026', 'no leading zero on the day')
  })

  it('says nothing for what is not a date', () => {
    for (const value of [null, undefined, '', 'soon', '23/12/2026', '2026-13-01']) assert.equal(dayText(value), '', String(value))
  })

  it('writes a time on the 24-hour clock, as the server wrote it, and nothing when there is none', () => {
    assert.equal(timeText('2026-12-23 14:05:00'), '14:05')
    assert.equal(timeText('2026-12-23T07:05:09Z'), '07:05')
    assert.equal(timeText('2026-12-23T00:00:00'), '00:00')
    assert.equal(timeText('2026-12-23'), '')
    assert.equal(timeText(null), '')
  })

  it('puts the time after the day only when there is one', () => {
    assert.equal(dayTimeText('2026-12-23 14:05:00'), '23 Dec 2026, 14:05')
    assert.equal(dayTimeText('2026-12-23'), '23 Dec 2026')
    assert.equal(dayTimeText('nonsense'), '')
  })

  it('names the month and today in the browser’s own calendar', () => {
    assert.equal(currentMonth(new Date(2026, 11, 23)), '2026-12')
    assert.equal(currentMonth(new Date(2026, 0, 5)), '2026-01', 'two digits for the month')
    assert.equal(todayDateOnly(new Date(2026, 11, 3)), '2026-12-03', 'two digits for the day')
  })
})

describe('file sizes', () => {
  it('uses the unit a person reads', () => {
    assert.equal(sizeText(0), '0 B')
    assert.equal(sizeText(512), '512 B')
    assert.equal(sizeText(1024), '1 KB')
    assert.equal(sizeText(340 * 1024), '340 KB')
    assert.equal(sizeText(1.2 * 1024 * 1024), '1.2 MB')
    assert.equal(sizeText(12 * 1024 * 1024), '12 MB', 'no decimals from 10 MB')
  })

  it('says nothing for a size that is not known', () => {
    for (const value of [null, undefined, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(sizeText(value), '', String(value))
  })
})

describe('a failed request as one sentence', () => {
  it('reads the status of a failure the server answered, and nothing from any other', () => {
    assert.equal(statusOf(new ApiError('Forbidden', 403)), 403)
    assert.equal(statusOf(new Error('offline')), null)
    assert.equal(statusOf('403'), null)
  })

  it('uses the server’s own words when it gave any, else the fallback', () => {
    assert.equal(sentenceOf(new ApiError('You may only view your own attendance.', 403), 'x'), 'You may only view your own attendance.')
    assert.equal(sentenceOf(new Error('API Error: 500'), 'The change could not be saved'), 'The change could not be saved', 'a bare status is not a sentence')
    assert.equal(sentenceOf(new Error('   '), 'fallback'), 'fallback')
    assert.equal(sentenceOf('boom', 'fallback'), 'fallback')
    assert.equal(sentenceOf(null, 'fallback'), 'fallback')
  })

  it('says a 404 is a server that does not have the route yet, unless it says the person was not found', () => {
    assert.equal(readProblem(new ApiError('Not Found', 404), 'x'), NOT_ON_THIS_SERVER)
    assert.equal(NOT_ON_THIS_SERVER, 'This part is not available on this server yet.')
    assert.equal(readProblem(new ApiError('The person was not found.', 404), 'x'), 'The person was not found.')
    assert.equal(readProblem(new ApiError('The database is busy.', 500), 'x'), 'The database is busy.')
    assert.equal(readProblem('boom', 'History could not be loaded'), 'History could not be loaded')
  })

  it('keeps the first sentence the server gave for each field it named', () => {
    const cause = new ApiError('The given data was invalid.', 422, {
      email: ['That email address is already used.', 'Another sentence'],
      'custom_fields.43': ['Pick a landmark from the list.'],
      mobile: [],
      first_name: ['  '],
    })
    assert.deepEqual(fieldMessagesOf(cause), { email: 'That email address is already used.', 'custom_fields.43': 'Pick a landmark from the list.' })
    assert.deepEqual(fieldMessagesOf(new ApiError('Nope', 500)), {})
    assert.deepEqual(fieldMessagesOf(new Error('offline')), {})
  })

  it('turns a read the server refused with a 200 into an error with its words', () => {
    assert.deepEqual(dataOf({ status: 1, message: 'ok', data: { items: [] } }), { items: [] })
    assert.throws(() => dataOf({ status: 0, message: 'You do not have access to this person’s record.', data: null }), /do not have access/)
    assert.throws(() => dataOf({ status: '0', data: null }), /did not answer/, 'a refusal with no words still says something')
  })
})
