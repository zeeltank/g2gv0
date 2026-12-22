import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '@/services/core'
import { COPY } from '@/components/domain/master-setup/copy'
import { bannedIn, sentencesOf } from '../master-setup/vocabulary'
import { amountFor, checkDays, formatMoney, isHalfDaysTyping, payrollMonthName, readHalfDays, roundHalfUp, stampDay } from './money'
import { tell } from './failure'
import { readNote, readOptions, readRows } from './read'

/**
 * The numbers and words of Leave encashment, with the arithmetic written out: BASIC 30,000 over the 31 days of December makes one day worth 30,000 / 31 = 967.7419..., so 5 days
 * are 4,838.709... and the money line says 4,839 (half up), 2.5 days are 2,419.35 and say 2,419.
 */

describe('the money line', () => {
  it('works 30,000 / 31 × 5 days = 4,838.71 and rounds it to 4,839', () => {
    assert.equal(amountFor(30000 / 31, 5), 4839)
    assert.equal(formatMoney(amountFor(30000 / 31, 5)), '₹4,839')
  })

  it('takes half days: 2.5 days = 2,419.35 → 2,419, and half a day = 483.87 → 484', () => {
    assert.equal(amountFor(30000 / 31, 2.5), 2419)
    assert.equal(amountFor(30000 / 31, 0.5), 484)
  })

  it('rounds a half up, never down: 1,000.5 is 1,001, 2.5 is 3, 4,838.5 is 4,839', () => {
    assert.equal(roundHalfUp(1000.5), 1001)
    assert.equal(roundHalfUp(2.5), 3)
    assert.equal(roundHalfUp(4838.5), 4839)
    assert.equal(roundHalfUp(4838.49), 4838)
    assert.equal(amountFor(1000.5, 1), 1001)
    assert.equal(amountFor(500.25, 2), 1001, '1,000.5 again, from 2 days of 500.25')
  })

  it('writes money the Indian way, in whole rupees', () => {
    assert.equal(formatMoney(4839), '₹4,839')
    assert.equal(formatMoney(123456), '₹1,23,456')
    assert.equal(formatMoney(0), '₹0')
  })

  it('names the payroll month in words from the server’s three letters and the calendar year', () => {
    assert.equal(payrollMonthName('Dec', 2026), 'December 2026')
    assert.equal(payrollMonthName('Jan', 2027), 'January 2027')
    assert.equal(payrollMonthName('dec', 2026), 'December 2026')
    assert.equal(payrollMonthName('Sept', 2026), 'September 2026')
    assert.equal(payrollMonthName('Nonsense', 2026), 'Nonsense 2026', 'a month it cannot read comes back as it was given')
    assert.equal(payrollMonthName(null, null), '')
  })

  it('shows the day of a stamp the server wrote, and nothing for none', () => {
    assert.equal(stampDay('2026-12-20 10:15:00'), '20 Dec 2026')
    assert.equal(stampDay('2026-12-20T10:15:00.000000Z'), '20 Dec 2026')
    assert.equal(stampDay(null), '')
  })
})

describe('the days box', () => {
  it('accepts whole and half days, and nothing else', () => {
    for (const [typed, days] of [['2', 2], ['2.5', 2.5], ['.5', 0.5], ['0.5', 0.5], ['2.0', 2], ['10', 10]] as const) assert.equal(readHalfDays(typed), days, typed)
    for (const typed of ['', ' ', '0', '0.0', '.', '2.', '2.3', '2.25', '-1', 'two', '1,5', '2.55']) assert.equal(readHalfDays(typed), null, `"${typed}"`)
  })

  it('lets a person type towards a number, one decimal at most', () => {
    for (const typed of ['', '2', '2.', '2.5', '.5', '123']) assert.equal(isHalfDaysTyping(typed), true, typed)
    for (const typed of ['2.55', 'a', '2a', '-', '1234', '2..']) assert.equal(isHalfDaysTyping(typed), false, typed)
  })

  it('says what is wrong with the days: not a number, nothing to cash in, or more than can be', () => {
    assert.deepEqual(checkDays('5', 10), { days: 5 })
    assert.deepEqual(checkDays('10', 10), { days: 10 }, 'the most is allowed')
    assert.deepEqual(checkDays('10.5', 10), { problem: 'too_many' })
    assert.deepEqual(checkDays('2.3', 10), { problem: 'invalid' })
    assert.deepEqual(checkDays('', 10), { problem: 'invalid' })
    assert.deepEqual(checkDays('1', 0), { problem: 'none' })
  })
})

describe('reading what the server sent', () => {
  it('reads numbers that arrive as text, and leaves out what it cannot make sense of', () => {
    const options = readOptions({
      data: {
        engine_on: true,
        leave_types: [
          { leave_type_id: '12', leave_type: ' Casual leave ', balance: '12.50', keep_days: '2', max_days: null, can_cash_in_now: '10', per_day: '967.74', payroll_month: 'Dec', payroll_year: '2026' },
          { leave_type: 'No id' },
        ],
        payroll: { month: 'Dec', year: 2026, locked: false },
        reason: null,
      },
    })
    assert.equal(options.leave_types.length, 1)
    assert.deepEqual(
      { id: options.leave_types[0].leave_type_id, name: options.leave_types[0].leave_type, balance: options.leave_types[0].balance, per_day: options.leave_types[0].per_day, max: options.leave_types[0].max_days, year: options.leave_types[0].payroll_year },
      { id: '12', name: 'Casual leave', balance: 12.5, per_day: 967.74, max: null, year: 2026 },
    )

    const empty = readOptions({ data: { engine_on: false, leave_types: [], reason: 'Leave policy is not turned on for your organisation.' } })
    assert.deepEqual({ on: empty.engine_on, types: empty.leave_types.length, reason: empty.reason, payroll: empty.payroll }, { on: false, types: 0, reason: 'Leave policy is not turned on for your organisation.', payroll: null })
    assert.equal(readOptions(null).leave_types.length, 0)
  })

  it('reads the list from an array or from a page, drops a row with an unknown status, and reads the note of an approval', () => {
    const row = { id: 1, user_id: 2, employee_name: 'Anita', leave_type: 'Casual leave', days: '2.5', status: 'pending', amount: null }
    assert.equal(readRows({ data: [row, { ...row, id: 2, status: 'weird' }, { ...row, id: 'x' }] }).length, 1)
    assert.equal(readRows({ data: { data: [row] } })[0].days, 2.5)
    assert.deepEqual(readRows({ data: null }), [])
    assert.equal(readNote({ data: { note: ' Payroll counts a month with no attendance as zero. ' } }), 'Payroll counts a month with no attendance as zero.')
    assert.equal(readNote({ data: { id: 1 } }), null)
  })
})

describe('what went wrong, as a sentence', () => {
  it('shows a refusal in the server’s own words and the sentence of each box', () => {
    const told = tell(new ApiError('You can cash in up to 5 days.', 422, { days: ['You can cash in up to 5 days.'] }))
    assert.equal(told.kind, 'refused')
    assert.equal(told.sentence, 'You can cash in up to 5 days.')
    assert.deepEqual(told.fields, { days: 'You can cash in up to 5 days.' })
  })

  it('never shows a status code or the name of an error', () => {
    assert.equal(tell(new ApiError('API Error: 400 Bad Request', 400)).sentence, 'This could not be saved.')
    assert.equal(tell(new ApiError('Server Error', 500)).kind, 'other')
    assert.equal(tell(new ApiError('x', 401)).kind, 'signed_out')
    assert.equal(tell(new ApiError('x', 403)).sentence, 'You do not have access to this. Ask your administrator.')
    assert.equal(tell(new ApiError('x', 404)).kind, 'not_found')
    assert.equal(tell(new ApiError('x', 429)).kind, 'busy')
    assert.equal(tell(new TypeError('Failed to fetch')).kind, 'network')
    assert.equal(tell(new Error('boom')).sentence, 'That did not work. Try again in a moment.')
  })
})

describe('the new words are in copy.ts and keep its rules', () => {
  const cash = Object.entries(COPY).filter(([key]) => key.startsWith('cash'))
  const sentences = sentencesOf(cash.map(([, value]) => value))

  it('has the words of the settings and of the page, and the guard reads every one of them', () => {
    assert.ok(cash.length >= 40, `only ${cash.length} entries`)
    assert.ok(sentences.length >= cash.length)
    for (const wanted of ['Cash in days', 'Days can be cashed in', 'Days a person must keep', 'Most days to cash in at a time', 'Leave empty for no limit', 'Leave encashment', 'Send request', 'Waiting for you', 'Your requests']) {
      assert.ok(sentences.includes(wanted), wanted)
    }
  })

  it('never uses the maker’s vocabulary, an exclamation mark or an emoji', () => {
    for (const sentence of sentences) {
      assert.deepEqual(bannedIn(sentence), [], `"${sentence}"`)
      assert.ok(!sentence.includes('!'), `"${sentence}" has an exclamation mark`)
      assert.ok(!/\p{Extended_Pictographic}/u.test(sentence), `"${sentence}" has an emoji`)
    }
  })

  it('is in sentence case, and a label of up to three words does not end with a period', () => {
    const labels = cash.map(([, value]) => value as unknown).filter((value): value is string => typeof value === 'string')
    for (const label of labels) {
      assert.doesNotMatch(label, /^[A-Z][a-z]+ [A-Z][a-z]/, `"${label}" is in title case`)
      if (label.split(' ').length <= 3) assert.ok(!label.endsWith('.'), `"${label}" is a label with a period`)
    }
    for (const word of Object.values(COPY.cashStatus)) assert.match(word, /^[A-Z][a-z]+$/)
  })

  it('says the money line and the sentences the brief gives', () => {
    assert.equal(COPY.cashMoneyLine(formatMoney(4839), payrollMonthName('Dec', 2026)), 'About ₹4,839 will be added to your pay for December 2026.')
    assert.equal(COPY.cashDaysUpTo(7), 'You can cash in up to 7 days.')
    assert.equal(COPY.cashDaysUpTo(1), 'You can cash in up to 1 day.')
    assert.equal(COPY.cashDaysUpTo(7.5), 'You can cash in up to 7.5 days.')
    assert.equal(COPY.cashSent, 'Your request to cash in leave was sent.')
  })
})
