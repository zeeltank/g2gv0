import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DRAFT_LABEL,
  NEEDS_HR_INPUT,
  NOT_INCLUDED_TITLE,
  NO_LINES,
  NO_PERMISSION_DUES,
  TOTAL_NOT_READY,
  amountView,
  dayOfPayLines,
  duesFailure,
  duesView,
  exitTypeWords,
  isFinalDuesRow,
  lineView,
  monthYear,
  totalView,
} from './final-dues'
import { UNREACHABLE } from './exit-access'
import { FINAL_DUES, finalDues, refusal } from './exit-access-kit'
import type { FinalDuesLine } from '../../services/talent/exit-access'

/**
 * The DRAFT final dues of an exit case (exit closes the doors, contract section 5), as plain functions: which checklist row opens it, how an amount is written (signed: negative is "taken off"),
 * what a line that needs input says, when there is a total and when there is only a reason, what is always listed, and how a refusal is told. The sample is the contract's example.
 */

const PLAIN = /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i
const GENDERED = /\b(he|she|his|hers?|him)\b/i

describe('the row that opens the draft', () => {
  it('is the "Final Dues Calculation" row: the one with id c7, or any row whose words say final dues', () => {
    const yes: Array<{ id?: string | number | null; item?: string | null }> = [
      { id: 'c7', item: 'Final Dues Calculation' },
      { id: 'c7', item: 'Something else entirely' },
      { id: ' c7 ', item: null },
      { id: 'x9', item: 'Final Dues Calculation' },
      { id: 'x9', item: 'final dues calculation' },
      { id: 'x9', item: 'FINAL  DUES' },
      { item: 'Prepare the final dues' },
    ]
    for (const row of yes) assert.equal(isFinalDuesRow(row), true, JSON.stringify(row))
  })

  it('is no other row', () => {
    const no: Array<{ id?: string | number | null; item?: string | null }> = [
      { id: 'c1', item: 'Return laptop' },
      { id: 'c8', item: 'Exit interview' },
      { id: 7, item: 'Return the ID card' },
      { id: 'c70', item: 'Hand over keys' },
      { id: 'x1', item: 'Final settlement meeting' },
      { id: 'x2', item: 'Dues paid up' },
      {},
      { id: null, item: null },
    ]
    for (const row of no) assert.equal(isFinalDuesRow(row), false, JSON.stringify(row))
  })
})

describe('the kind of exit', () => {
  it('is said in plain words: a resignation, or the organisation’s own word made readable', () => {
    const table: Array<[string | null | undefined, string | null]> = [
      ['voluntary', 'Resignation'],
      ['involuntary', 'Ended by the organisation'],
      ['termination', 'Termination'],
      ['retirement', 'Retirement'],
      ['end-of-contract', 'End of contract'],
      ['absconding', 'Absconding'],
      ['  Retirement ', 'Retirement'],
      ['long_service_exit', 'Long service exit'],
      ['', null],
      [null, null],
      [undefined, null],
    ]
    for (const [type, words] of table) assert.equal(exitTypeWords(type), words, String(type))
  })
})

describe('a month', () => {
  it('is written as a person reads it', () => {
    assert.equal(monthYear('2026-08'), 'August 2026')
    assert.equal(monthYear('2027-01-15'), 'January 2027')
    for (const odd of ['', null, undefined, '2026-13', '2026-00', 'August', '26-08']) assert.equal(monthYear(odd), null, String(odd))
  })
})

describe('an amount', () => {
  it('is written with the project’s money formatter: the symbol, two digits, and the grouping of the currency', () => {
    assert.deepEqual(amountView(0, '0.00', 'INR'), { money: '₹0.00', taken: false, words: '₹0.00' })
    assert.deepEqual(amountView(12000, '12,000.00', 'INR'), { money: '₹12,000.00', taken: false, words: '₹12,000.00' })
    assert.equal(amountView(120000, '120,000.00', 'INR')?.words, '₹1,20,000.00')
    assert.equal(amountView(1234.5, '1,234.50', 'USD')?.words, '$1,234.50')
  })

  it('reads a negative amount as "taken off", without a minus sign', () => {
    assert.deepEqual(amountView(-8710, '-8,710.00', 'INR'), { money: '₹8,710.00', taken: true, words: 'Taken off ₹8,710.00' })
    assert.equal(amountView(-0.5, '-0.50', 'INR')?.words, 'Taken off ₹0.50')
  })

  it('reads zero as an amount, not as taken off', () => {
    assert.equal(amountView(-0, '-0.00', 'INR')?.taken, false)
    assert.equal(amountView(0, '0.00', 'INR')?.words, '₹0.00')
  })

  it('writes a currency it does not know as the server named it, never as a symbol it made up', () => {
    assert.equal(amountView(1234, '1,234.00', 'XYZ')?.words, 'XYZ 1,234.00')
    assert.equal(amountView(1234, '1,234.00', '')?.words, '1,234.00')
  })

  it('falls back to the server’s own text, with the currency code before it, when it sent no usable number', () => {
    assert.deepEqual(amountView(null, '1,234.50', 'INR'), { money: 'INR 1,234.50', taken: false, words: 'INR 1,234.50' })
    assert.deepEqual(amountView(undefined, '-8,710.00', 'INR'), { money: 'INR 8,710.00', taken: true, words: 'Taken off INR 8,710.00' })
    assert.deepEqual(amountView(Number.NaN, '5.00', 'INR'), { money: 'INR 5.00', taken: false, words: 'INR 5.00' })
  })

  it('is nothing when the server sent none', () => {
    for (const none of [[null, null], [undefined, undefined], [null, ''], [null, '   '], [Number.NaN, null]] as const) assert.equal(amountView(none[0], none[1], 'INR'), null, JSON.stringify(none))
  })
})

describe('a line', () => {
  const [notice, leave] = FINAL_DUES.lines

  it('that is worked out says what it comes to and how', () => {
    assert.deepEqual(lineView(notice, 'INR'), {
      key: 'notice',
      title: 'Notice not served',
      needsInput: false,
      amount: '₹0.00',
      taken: false,
      working: '30 days of notice are required and 30 days were served, so nothing is short.',
      needs: [],
    })
  })

  it('that cannot be worked out yet says "Needs HR input", and says what is needed, one sentence each', () => {
    assert.deepEqual(lineView(leave, 'INR'), {
      key: 'leave_cash_in',
      title: 'Leave cash-in',
      needsInput: true,
      amount: 'Needs HR input',
      taken: false,
      working: null,
      needs: ['Leave policy is not turned on for your organisation.', 'The joining date is not filled in.'],
    })
    assert.equal(NEEDS_HR_INPUT, 'Needs HR input')
  })

  it('that is a debt of the person reads as taken off', () => {
    const view = lineView({ key: 'notice', title: 'Notice not served', status: 'ok', amount: -8710, amount_text: '-8,710.00', working: '10 days of notice are short, at 871.00 a day.', needs: [] }, 'INR')

    assert.equal(view.amount, 'Taken off ₹8,710.00')
    assert.equal(view.taken, true)
    assert.equal(view.working, '10 days of notice are short, at 871.00 a day.')
  })

  it('that needs input and says nothing more still says it needs input', () => {
    const view = lineView({ key: 'x', title: 'Something', status: 'needs_input', amount: null, amount_text: null, working: null, needs: [] }, 'INR')

    assert.equal(view.amount, 'Needs HR input')
    assert.deepEqual(view.needs, [])
  })

  it('that has no amount and a reason is read as needing input, whatever status it carries', () => {
    const view = lineView({ key: 'x', title: 'Something', status: 'pending', amount: null, amount_text: null, working: null, needs: ['Fill in the joining date.'] }, 'INR')

    assert.equal(view.needsInput, true)
    assert.deepEqual(view.needs, ['Fill in the joining date.'])
  })

  it('drops blank sentences, and shows no working for a line that needs input', () => {
    const view = lineView({ key: 'x', title: ' Something ', status: 'needs_input', amount: null, amount_text: null, working: 'Should not show', needs: [' ', 'One thing.', ''] }, 'INR')

    assert.equal(view.title, 'Something')
    assert.equal(view.working, null)
    assert.deepEqual(view.needs, ['One thing.'])
  })

  it('has no amount to show when the server sent a line with none and no reason', () => {
    const view = lineView({ key: 'x', title: 'Something', status: 'ok', amount: null, amount_text: null, working: null, needs: [] }, 'INR')

    assert.equal(view.needsInput, false)
    assert.equal(view.amount, null)
  })

  it('survives a line with missing members', () => {
    const view = lineView({ key: 'odd' } as unknown as FinalDuesLine, 'INR')

    assert.equal(view.title, 'odd')
    assert.deepEqual(view.needs, [])
  })
})

describe('the total', () => {
  it('is NOT shown while it is open: only the server’s reason and, quietly, what the other lines come to so far', () => {
    assert.deepEqual(totalView(FINAL_DUES.total, 'INR'), { open: true, reason: '1 line still needs HR input.', soFar: 'Worked out so far: ₹0.00' })
  })

  it('is NOT shown while the server says it is open, even if it sent a number with it', () => {
    assert.deepEqual(totalView({ open: true, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: '1 line still needs HR input.' }, 'INR'), { open: true, reason: '1 line still needs HR input.', soFar: 'Worked out so far: ₹3,500.00' })
  })

  it('is shown once nothing is open', () => {
    assert.deepEqual(totalView({ open: false, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: null }, 'INR'), { open: false, words: '₹3,500.00', taken: false })
  })

  it('reads a negative total as taken off', () => {
    assert.deepEqual(totalView({ open: false, amount: -8710, amount_text: '-8,710.00', so_far: -8710, so_far_text: '-8,710.00', reason: null }, 'INR'), { open: false, words: 'Taken off ₹8,710.00', taken: true })
  })

  it('stays open when the server says it is closed and sends no total, rather than showing nothing', () => {
    const view = totalView({ open: false, amount: null, amount_text: null, so_far: null, so_far_text: null, reason: null }, 'INR')

    assert.deepEqual(view, { open: true, reason: TOTAL_NOT_READY, soFar: null })
  })

  it('says what is so far in plain words, even when it is a debt', () => {
    const view = totalView({ open: true, amount: null, amount_text: null, so_far: -8710, so_far_text: '-8,710.00', reason: '1 line still needs HR input.' }, 'INR')

    assert.equal(view.open, true)
    assert.equal((view as { soFar: string | null }).soFar, 'Worked out so far: ₹8,710.00 taken off')
  })

  it('has a sentence of its own when the server gave no reason, and no total when there is no total at all', () => {
    assert.deepEqual(totalView(undefined, 'INR'), { open: true, reason: TOTAL_NOT_READY, soFar: null })
    assert.deepEqual(totalView(null, 'INR'), { open: true, reason: TOTAL_NOT_READY, soFar: null })
  })
})

describe('how a day of pay was worked out', () => {
  it('is one quiet sentence naming the basis and the days, and nothing about payroll when the two agree', () => {
    assert.deepEqual(dayOfPayLines(FINAL_DUES), ['One day of pay: Every calendar day of the month, so 31 days in August 2026.'])
  })

  it('says when payroll divides by something else', () => {
    const lines = dayOfPayLines({ day_of_pay: { basis: 'fixed_30', label: 'A fixed 30 days', month: '2026-08', divisor: 30, payroll_divisor: 31 } })

    assert.deepEqual(lines, ['One day of pay: A fixed 30 days, so 30 days in August 2026.', 'Payroll divides by 31 days; this draft uses 30.'])
  })

  it('says it in the contract’s own words', () => {
    assert.equal(dayOfPayLines({ day_of_pay: { basis: 'fixed_30', label: '', month: null, divisor: 30, payroll_divisor: 31 } }).at(-1), 'Payroll divides by 31 days; this draft uses 30.')
  })

  it('says nothing when the exit has no last working day, and so no day of pay', () => {
    assert.deepEqual(dayOfPayLines({ day_of_pay: null }), [])
  })

  it('does not make up a month or a count it was not given', () => {
    assert.deepEqual(dayOfPayLines({ day_of_pay: { basis: 'x', label: 'The working days of the shift', month: null, divisor: null, payroll_divisor: null } }), ['One day of pay: The working days of the shift.'])
    assert.deepEqual(dayOfPayLines({ day_of_pay: { basis: 'x', label: 'A fixed day', month: 'soon', divisor: 1, payroll_divisor: 1 } }), ['One day of pay: A fixed day, so 1 day.'])
  })
})

describe('the whole card', () => {
  it('says the label first, then the person, the kind of exit and the two dates the way a person reads them', () => {
    const view = duesView(FINAL_DUES)

    assert.equal(view.label, 'Draft, to be checked by HR')
    assert.equal(view.person, 'Asha Patel')
    assert.deepEqual(view.facts, [
      { term: 'Exit', detail: 'Resignation' },
      { term: 'Notice date', detail: '31 Jul 2026' },
      { term: 'Last working day', detail: '30 Aug 2026' },
    ])
  })

  it('keeps every line, the quiet lines, what is not included and the open total', () => {
    const view = duesView(FINAL_DUES)

    assert.deepEqual(view.lines.map((line) => line.title), ['Notice not served', 'Leave cash-in'])
    assert.deepEqual(view.info, ['No attendance is recorded for the notice period (21 days working). Shown for HR, not taken off.'])
    assert.deepEqual(view.quiet, ['One day of pay: Every calendar day of the month, so 31 days in August 2026.'])
    assert.deepEqual(view.notIncluded, ['Salary for the days worked in the last month', 'Bonus', 'Gratuity', 'PF and ESI', 'Tax', 'Advances and loans'])
    assert.equal(view.total.open, true)
  })

  it('says its own label when the server sent none, and "Not set" for a day it did not send', () => {
    const view = duesView(finalDues({ label: '', notice_date: null, last_working_day: null, exit_type: null, person: null }))

    assert.equal(view.label, DRAFT_LABEL)
    assert.equal(view.person, null)
    assert.deepEqual(view.facts, [{ term: 'Notice date', detail: 'Not set' }, { term: 'Last working day', detail: 'Not set' }])
  })

  it('lists what is not included whatever else is, even with no line at all', () => {
    const view = duesView(finalDues({ lines: [], info: [], day_of_pay: null }))

    assert.deepEqual(view.lines, [])
    assert.equal(view.notIncluded.length, 6)
    assert.equal(NO_LINES, 'There is nothing to work out for this exit yet.')
    assert.equal(NOT_INCLUDED_TITLE, 'Not included in this draft')
  })

  it('survives an answer with missing members', () => {
    const view = duesView({ currency: 'INR' } as never)

    assert.equal(view.label, DRAFT_LABEL)
    assert.deepEqual(view.lines, [])
    assert.deepEqual(view.notIncluded, [])
    assert.deepEqual(view.info, [])
    assert.equal(view.total.open, true)
  })
})

describe('a refusal, told to a person', () => {
  it('says in one plain sentence that there is no permission, whatever the server wrote, for a 403', () => {
    for (const message of ['You do not have permission to perform this action.', 'This action is unauthorized.', 'API Error: 403 Forbidden']) {
      assert.deepEqual(duesFailure(refusal(message, 403)), { kind: 'permission', sentence: "You do not have permission to see a person's final dues." })
    }
    assert.equal(NO_PERMISSION_DUES, "You do not have permission to see a person's final dues.")
  })

  it('shows the server’s own sentence when it will not work it out (a withdrawn exit, 422)', () => {
    assert.deepEqual(duesFailure(refusal('This exit was withdrawn, so there are no final dues.', 422)), { kind: 'refused', sentence: 'This exit was withdrawn, so there are no final dues.' })
    assert.deepEqual(duesFailure(refusal('API Error: 422 Unprocessable Entity', 422)), { kind: 'refused', sentence: 'There are no final dues for this exit.' })
  })

  it('says a case that is not there (404)', () => {
    assert.deepEqual(duesFailure(refusal('API Error: 404 Not Found', 404)), { kind: 'missing', sentence: 'This exit case could not be found.' })
    assert.deepEqual(duesFailure(refusal('That exit case does not exist.', 404)), { kind: 'missing', sentence: 'That exit case does not exist.' })
  })

  it('shows the server’s sentence for anything else, or its own', () => {
    assert.deepEqual(duesFailure(refusal('The final dues could not be read right now.', 500)), { kind: 'other', sentence: 'The final dues could not be read right now.' })
    assert.deepEqual(duesFailure(refusal('API Error: 500 Internal Server Error', 500)), { kind: 'other', sentence: 'The final dues could not be loaded.' })
    assert.deepEqual(duesFailure(new TypeError('Failed to fetch')), { kind: 'other', sentence: UNREACHABLE })
    assert.deepEqual(duesFailure(null), { kind: 'other', sentence: 'The final dues could not be loaded.' })
  })
})

describe('the words of the card', () => {
  it('use no system word, never he or she, and no date as numbers', () => {
    const view = duesView(finalDues({ lines: [...FINAL_DUES.lines, { key: 'n', title: 'Notice not served', status: 'ok', amount: -8710, amount_text: '-8,710.00', working: '10 days short.', needs: [] }], day_of_pay: { basis: 'fixed_30', label: 'A fixed 30 days', month: '2026-08', divisor: 30, payroll_divisor: 31 } }))
    const words: string[] = [
      view.label,
      ...view.facts.flatMap((fact) => [fact.term, fact.detail]),
      ...view.lines.flatMap((line) => [line.title, line.amount ?? '', line.working ?? '', ...line.needs]),
      ...view.info,
      ...view.quiet,
      view.total.open ? view.total.reason : view.total.words,
      NOT_INCLUDED_TITLE,
      NO_LINES,
      TOTAL_NOT_READY,
      NEEDS_HR_INPUT,
      NO_PERMISSION_DUES,
    ]

    for (const sentence of words) {
      assert.doesNotMatch(sentence, PLAIN, sentence)
      assert.doesNotMatch(sentence, GENDERED, sentence)
      assert.doesNotMatch(sentence, /\d{4}-\d{2}-\d{2}/, `${sentence} has a date a person does not read`)
    }
  })
})
