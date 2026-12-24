import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hireTermsView, PAY_HEADS_SENTENCE, PAY_HEADS_SENTENCE_ON_PAGE } from '../organization/employee-hire-terms'

/**
 * THE WORDS OF THE "HIRED ON AN OFFER" PANEL (24 Dec 2026, finish run track FE-3c, decision D6).
 *
 * `hireTermsView` turns the answer of `GET /employees-management/{id}/hire-terms` into the lines the panel prints. Pinned here: each line is printed only when it has a value, the CTC is a
 * figure ONLY when the offer said one plain number (written the way the product writes money) and is the offer's own words otherwise, the pay-heads sentence is said only when the answer
 * says so plainly, and an answer with nothing to say gives null (the panel then draws nothing at all). Everything invented: no real person, no real figure.
 */

const FULL = {
  employee_id: 7,
  employment_type: 'Full-Time',
  designation: 'Senior Teacher',
  grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 },
  salary_structure: { exists: true, latest_year: 2026 },
}

const ctcOf = (ctc: unknown, rest: Record<string, unknown> = {}) => hireTermsView({ ...FULL, employment_type: null, designation: null, grade: null, ctc, ...rest })

describe('the lines of the panel', () => {
  it('prints every line of a full answer, in the order a person reads them, with the product\'s own words and figures', () => {
    const view = hireTermsView(FULL)
    assert.ok(view)
    assert.deepEqual(view.lines.map((line) => [line.label, line.value]), [
      ['Employment type', 'Full-Time'],
      ['Designation', 'Senior Teacher'],
      ['Grade', 'L3'],
      ['CTC on the offer', '₹6,00,000 per year, from 5 Jan 2027'],
    ])
    assert.equal(view.payHeadsMissing, false, 'payroll has a structure, so nothing is said about pay heads')
    assert.ok(view.lines.every((line) => line.asWritten === false), 'every line is a value the server holds, not the offer\'s wording')
  })

  it('leaves out each line that has no value, and only that line', () => {
    assert.deepEqual(hireTermsView({ ...FULL, designation: null, grade: '  ' })?.lines.map((line) => line.key), ['employment_type', 'ctc'])
    assert.deepEqual(hireTermsView({ ...FULL, employment_type: '', ctc: null })?.lines.map((line) => line.key), ['designation', 'grade'])
    assert.deepEqual(hireTermsView({ employment_type: 'Contract' })?.lines.map((line) => line.key), ['employment_type'])
  })

  it('writes a whole figure without ".00", a fraction with its two digits, and groups the way the rupee is grouped', () => {
    assert.equal(ctcOf({ amount: 1250000, currency: 'INR', period: 'year', effective_from: null })?.lines[0].value, '₹12,50,000 per year')
    assert.equal(ctcOf({ amount: 600000.5, currency: 'INR', period: 'year', effective_from: null })?.lines[0].value, '₹6,00,000.50 per year')
    assert.equal(ctcOf({ amount: 99999, currency: 'INR', period: 'year', effective_from: null })?.lines[0].value, '₹99,999 per year')
  })

  it('reads a figure sent as plain digits in text, and nothing else in text', () => {
    assert.equal(ctcOf({ amount: '600000.00', currency: 'INR', period: 'year', effective_from: null })?.lines[0].value, '₹6,00,000 per year')
    for (const bad of ['6,00,000', '12 LPA', 'abc', '-5', '1e5']) {
      assert.equal(ctcOf({ amount: bad, text: null, currency: 'INR', period: 'year', effective_from: null }), null, `"${bad}" is not a figure`)
    }
  })

  it('takes the rupee when the answer names no currency, and another currency in its own symbol and grouping', () => {
    assert.equal(ctcOf({ amount: 600000, currency: null, period: 'year', effective_from: null })?.lines[0].value, '₹6,00,000 per year')
    assert.equal(ctcOf({ amount: 80000, currency: 'USD', period: 'year', effective_from: null })?.lines[0].value, '$80,000 per year')
  })

  it('says the period only when there is one, and the day only when it is a day', () => {
    assert.equal(ctcOf({ amount: 600000, currency: 'INR', period: null, effective_from: '2027-01-05' })?.lines[0].value, '₹6,00,000, from 5 Jan 2027')
    assert.equal(ctcOf({ amount: 600000, currency: 'INR', period: 'month', effective_from: null })?.lines[0].value, '₹6,00,000 per month')
    assert.equal(ctcOf({ amount: 600000, currency: 'INR', period: 'year', effective_from: 'soon' })?.lines[0].value, '₹6,00,000 per year', 'an unreadable day is left out, never printed')
    assert.equal(ctcOf({ amount: 600000, currency: 'INR', period: 'year', effective_from: '2027-13-40' })?.lines[0].value, '₹6,00,000 per year')
  })
})

describe('the offer\'s own words', () => {
  it('prints the words as the offer wrote them when there is no figure, marked as written, never a number made out of them', () => {
    const view = ctcOf({ amount: null, text: '12 LPA', currency: null, period: null, effective_from: '2027-01-05', offer_id: 31 })
    assert.ok(view)
    assert.deepEqual(view.lines, [{ key: 'ctc', label: 'CTC on the offer', value: '12 LPA, from 5 Jan 2027', asWritten: true }])
    assert.doesNotMatch(view.lines[0].value, /₹|1,20,000|12,00,000/)
  })

  it('prints words with no day as they are', () => {
    assert.equal(ctcOf({ amount: null, text: 'negotiable', currency: null, period: null, effective_from: null })?.lines[0].value, 'negotiable')
    assert.equal(ctcOf({ amount: null, text: '  6-8 LPA  ', currency: null, period: null, effective_from: null })?.lines[0].value, '6-8 LPA')
  })

  it('prefers the figure when the answer holds both, and says nothing when it holds neither', () => {
    const both = ctcOf({ amount: 600000, text: 'Rs 6,00,000/-', currency: 'INR', period: 'year', effective_from: null })
    assert.equal(both?.lines[0].value, '₹6,00,000 per year')
    assert.equal(both?.lines[0].asWritten, false)

    assert.equal(ctcOf({ amount: null, text: null, currency: 'INR', period: 'year', effective_from: '2027-01-05' }), null, 'a day alone is not a CTC')
    assert.equal(ctcOf({ amount: null, text: '   ', currency: null, period: null, effective_from: null }), null)
  })
})

describe('the pay-heads sentence', () => {
  it('is said only when the answer says plainly that payroll has no structure', () => {
    assert.equal(hireTermsView({ ...FULL, salary_structure: { exists: false, latest_year: null } })?.payHeadsMissing, true)
    assert.equal(hireTermsView({ ...FULL, salary_structure: { exists: true, latest_year: 2026 } })?.payHeadsMissing, false)
    for (const unknown of [undefined, null, {}, { exists: null }, { exists: 0 }, { exists: 'false' }, []]) {
      assert.equal(hireTermsView({ ...FULL, salary_structure: unknown })?.payHeadsMissing, false, `${JSON.stringify(unknown)} is not an answer that payroll has nothing`)
    }
  })

  it('has two forms of the one sentence: the page that sets them is not told to go to itself', () => {
    assert.equal(PAY_HEADS_SENTENCE, 'Pay heads are not set yet. Set them on Payroll > Salary Structure.')
    assert.equal(PAY_HEADS_SENTENCE_ON_PAGE, 'Pay heads are not set yet. Set them in the grid below.')
  })
})

describe('an answer with nothing to say', () => {
  it('gives nothing when every fact is empty, even when payroll has no structure either', () => {
    assert.equal(hireTermsView({ employee_id: 7, employment_type: null, designation: null, grade: null, ctc: null, salary_structure: { exists: false, latest_year: null } }), null)
    assert.equal(hireTermsView({ employment_type: '', designation: ' ', grade: null, ctc: { amount: null, text: null }, salary_structure: { exists: false } }), null)
  })

  it('gives nothing for an answer that is not an answer', () => {
    for (const bad of [null, undefined, [], 'text', 5, true, {}]) assert.equal(hireTermsView(bad), null, JSON.stringify(bad) ?? String(bad))
  })
})
