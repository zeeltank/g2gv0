import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  PAYMENT_DAYS_BOUNDS,
  PAYMENT_DAYS_PATH,
  QUOTE_DAYS_BOUNDS,
  QUOTE_DAYS_PATH,
  SALES_TERMS_KEY,
  anyListed,
  cleanDraft,
  listedSettings,
  numberBounds,
  readDraft,
  readPreview,
  sameDraft,
  showsExamples,
  waitingQuotes,
  withPaymentDays,
  withQuoteDays,
} from './sales-terms'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Quote and invoice terms" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, and how the server's two worked dates are read. The
 * settings are shaped as the area lists them (`quote_valid_days`, a whole number from 1 to 3650; `payment_days`, a whole number from 0 to 365).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: 'days', min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting('quote_valid_days', { min: 1, max: 3650 }), setting('payment_days', { min: 0, max: 365 })]

const NOTHING = { quote_valid_days: null, payment_days: null }
const EXAMPLE = { quote_valid_days: 15, payment_days: 45 }

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences', () => {
    assert.equal(SALES_TERMS_KEY, 'crm.sales_terms')
    assert.deepEqual([QUOTE_DAYS_PATH, PAYMENT_DAYS_PATH], ['quote_valid_days', 'payment_days'])
  })

  it('starts the hints from 1 to 3650 days for a quote and 0 to 365 for an invoice, which is what the server takes', () => {
    assert.deepEqual({ ...QUOTE_DAYS_BOUNDS }, { min: 1, max: 3650 })
    assert.deepEqual({ ...PAYMENT_DAYS_BOUNDS }, { min: 0, max: 365 })
  })
})

describe('reading a rule', () => {
  it('starts a new rule with both boxes empty, marked as not chosen yet: today’s behaviour', () => {
    assert.deepEqual(readDraft(null, SETTINGS), {
      ...NOTHING,
      fromDefaults: true,
      listed: { quote: true, payment: true },
      bounds: { quote: { min: 1, max: 3650 }, payment: { min: 0, max: 365 } },
    })
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft({ ...EXAMPLE }, SETTINGS)
    assert.equal(draft.quote_valid_days, 15)
    assert.equal(draft.payment_days, 45)
    assert.equal(draft.fromDefaults, false, 'a saved rule is a choice')
  })

  it('reads a rule that was saved with nothing set as empty boxes that are a choice', () => {
    const draft = readDraft({ ...NOTHING }, SETTINGS)
    assert.deepEqual([draft.quote_valid_days, draft.payment_days], [null, null])
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a rule with keys missing as empty boxes', () => {
    assert.deepEqual([readDraft({ quote_valid_days: 30 }, SETTINGS).quote_valid_days, readDraft({ quote_valid_days: 30 }, SETTINGS).payment_days], [30, null])
    assert.deepEqual([readDraft({}, SETTINGS).quote_valid_days, readDraft({}, SETTINGS).payment_days], [null, null])
  })

  it('keeps 0 days to pay as 0, which is "due on the invoice date" and not an empty box', () => {
    const draft = readDraft({ quote_valid_days: null, payment_days: 0 }, SETTINGS)
    assert.equal(draft.payment_days, 0)
    assert.deepEqual(cleanDraft(draft), { quote_valid_days: null, payment_days: 0 })
    assert.equal(sameDraft(draft, readDraft({ ...NOTHING }, SETTINGS)), false, '0 is not the same as nothing')
  })

  it('reads numbers sent as text, and takes what is not a whole number as an empty box', () => {
    assert.equal(readDraft({ quote_valid_days: '15', payment_days: ' 45 ' }, SETTINGS).quote_valid_days, 15)
    assert.equal(readDraft({ quote_valid_days: '15', payment_days: ' 45 ' }, SETTINGS).payment_days, 45)

    for (const bad of [2.5, -3, 'many', '', '2.5', true, false, [2], { n: 2 }, Number.NaN, undefined]) {
      const draft = readDraft({ quote_valid_days: bad, payment_days: bad }, SETTINGS)
      assert.equal(draft.quote_valid_days, null, `quote ${JSON.stringify(bad)}`)
      assert.equal(draft.payment_days, null, `payment ${JSON.stringify(bad)}`)
    }
  })

  it('shows a stored 0 for quotes as 0, so the server’s sentence about it can be read when it is saved again', () => {
    assert.equal(readDraft({ quote_valid_days: 0 }, SETTINGS).quote_valid_days, 0)
  })

  it('knows which of the boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { quote: true, payment: true })
    assert.deepEqual(listedSettings([setting('quote_valid_days')]), { quote: true, payment: false })
    assert.deepEqual(listedSettings([setting('payment_days')]), { quote: false, payment: true })
    assert.deepEqual(listedSettings([]), { quote: false, payment: false })
    assert.deepEqual(listedSettings([setting('something_else')]), { quote: false, payment: false })
  })

  it('knows when there is nothing to draw', () => {
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(anyListed(listedSettings([setting('something_else')])), false)
    assert.equal(anyListed(listedSettings([setting('quote_valid_days')])), true)
    assert.equal(anyListed(listedSettings([setting('payment_days')])), true)
  })

  it('takes the fewest and most from the server when it says them, and the standard ranges when it does not', () => {
    assert.deepEqual(numberBounds(SETTINGS), { quote: { min: 1, max: 3650 }, payment: { min: 0, max: 365 } })
    assert.deepEqual(numberBounds([setting('quote_valid_days', { min: 7, max: 90 }), setting('payment_days', { min: 1, max: 60 })]), { quote: { min: 7, max: 90 }, payment: { min: 1, max: 60 } })
    assert.deepEqual(numberBounds([setting('quote_valid_days'), setting('payment_days')]), { quote: { min: 1, max: 3650 }, payment: { min: 0, max: 365 } })
    assert.deepEqual(numberBounds([setting('quote_valid_days', { min: 500, max: 5 })]).quote, { min: 1, max: 3650 }, 'a range that makes no sense is not taken')
    assert.deepEqual(numberBounds([setting('payment_days', { min: 0, max: 30 })]).payment, { min: 0, max: 30 }, 'a lowest of 0 is a real lowest for invoices')
    assert.deepEqual(numberBounds([]), { quote: { min: 1, max: 3650 }, payment: { min: 0, max: 365 } })
  })
})

describe('what is sent', () => {
  it('is both settings, an empty box as null, in the order of the form', () => {
    const sent = cleanDraft(readDraft({ ...EXAMPLE }, SETTINGS))
    assert.deepEqual(sent, EXAMPLE)
    assert.deepEqual(Object.keys(sent), ['quote_valid_days', 'payment_days'])
  })

  it('sends the starting form as nothing set, which is what every organisation already gets', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), NOTHING)
  })

  it('sends only what the server lists', () => {
    const saved = { ...EXAMPLE }
    assert.deepEqual(cleanDraft(readDraft(saved, [])), {})
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('quote_valid_days')])), { quote_valid_days: 15 })
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('payment_days')])), { payment_days: 45 })
  })

  it('does not decide what is allowed: numbers the server will refuse are sent so it can say why', () => {
    const start = readDraft(null, SETTINGS)
    assert.deepEqual(cleanDraft(withQuoteDays(start, 0)).quote_valid_days, 0)
    assert.deepEqual(cleanDraft(withQuoteDays(start, 3651)).quote_valid_days, 3651)
    assert.deepEqual(cleanDraft(withPaymentDays(start, 366)).payment_days, 366)
    assert.deepEqual(cleanDraft(withPaymentDays(start, 400)), { ...NOTHING, payment_days: 400 })
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ ...EXAMPLE }, SETTINGS)

  it('is a different number, and not the same thing typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withQuoteDays(saved, 15)), true)
    assert.equal(sameDraft(saved, withPaymentDays(saved, 45)), true)
    assert.equal(sameDraft(saved, withQuoteDays(saved, 30)), false)
    assert.equal(sameDraft(saved, withPaymentDays(saved, 0)), false)
    assert.equal(sameDraft(saved, withQuoteDays(saved, null)), false, 'taking the validity away is a change')
    assert.equal(sameDraft(saved, withPaymentDays(saved, null)), false, 'so is taking the due date away')
  })

  it('is also the first choice of an organisation that has saved nothing, which is how it can keep what it types', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, withQuoteDays(start, null)), false, 'typing in a box is a choice, even when it ends where it started')
    assert.equal(withQuoteDays(start, null).fromDefaults, false)
    assert.equal(sameDraft(start, withPaymentDays(start, 30)), false)
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft({ ...EXAMPLE }, SETTINGS), saved), true)
    assert.equal(sameDraft(readDraft({ quote_valid_days: '15', payment_days: '45' }, SETTINGS), saved), true, 'a number sent as text is the same number')
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withPaymentDays(withQuoteDays(saved, 90), 10)
    assert.deepEqual([changed.quote_valid_days, changed.payment_days], [90, 10])
    assert.deepEqual([saved.quote_valid_days, saved.payment_days], [15, 45])
  })
})

describe('changing a box', () => {
  const start = readDraft(null, SETTINGS)

  it('changes one box and leaves the other, and that is a choice', () => {
    assert.deepEqual(cleanDraft(withQuoteDays(start, 15)), { ...NOTHING, quote_valid_days: 15 })
    assert.deepEqual(cleanDraft(withPaymentDays(start, 45)), { ...NOTHING, payment_days: 45 })

    for (const next of [withQuoteDays(start, 15), withPaymentDays(start, 45)]) assert.equal(next.fromDefaults, false)
  })

  it('empties a box with null', () => {
    const full = readDraft({ ...EXAMPLE }, SETTINGS)
    assert.equal(withQuoteDays(full, null).quote_valid_days, null)
    assert.equal(withPaymentDays(full, null).payment_days, null)
    assert.equal(withQuoteDays(full, null).payment_days, 45, 'the other box keeps its number')
  })
})

/** What the server sends, shaped as the area writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2026-12-21', typical: true, person: null, ...person } } as unknown as PreviewResult
}

const WORKED = { quote_valid_till: '2027-01-05', invoice_due: '2027-02-04' }

describe('reading the worked dates', () => {
  it('reads the day the examples are about and the two dates the server worked out', () => {
    assert.deepEqual(readPreview(result(WORKED)), { asOf: '2026-12-21', quoteValidTill: '2027-01-05', invoiceDue: '2027-02-04' })
  })

  it('reads an empty box as no date', () => {
    assert.deepEqual(readPreview(result({ quote_valid_till: null, invoice_due: '2027-02-04' })), { asOf: '2026-12-21', quoteValidTill: null, invoiceDue: '2027-02-04' })
    assert.deepEqual(readPreview(result({ quote_valid_till: '2027-01-05', invoice_due: null })), { asOf: '2026-12-21', quoteValidTill: '2027-01-05', invoiceDue: null })
    assert.deepEqual(readPreview(result({ quote_valid_till: null, invoice_due: null })), { asOf: '2026-12-21', quoteValidTill: null, invoiceDue: null })
  })

  it('leaves out a member sent in a shape that is not a day', () => {
    assert.deepEqual(readPreview(result({})), { asOf: '2026-12-21', quoteValidTill: null, invoiceDue: null }, 'nothing sent')
    for (const bad of ['soon', '2027-02-30', '05/01/2027', '2027-1-5', 20270105, true, ['2027-01-05'], { day: '2027-01-05' }, '']) {
      assert.deepEqual(readPreview(result({ quote_valid_till: bad, invoice_due: bad })), { asOf: '2026-12-21', quoteValidTill: null, invoiceDue: null }, JSON.stringify(bad))
    }
  })

  it('draws no example for a day the server did not name, because an example is about a day', () => {
    assert.deepEqual(readPreview(result({ as_of: null, ...WORKED })), { asOf: null, quoteValidTill: null, invoiceDue: null })
    assert.deepEqual(readPreview(result({ as_of: 'today', ...WORKED })), { asOf: null, quoteValidTill: null, invoiceDue: null })
    assert.deepEqual(readPreview({ payload: {}, sentences: [] } as unknown as PreviewResult), { asOf: null, quoteValidTill: null, invoiceDue: null }, 'an answer with no person at all')
  })

  it('never works a date out: what the server said is shown as it was said', () => {
    // a date before the day it is about, and a due date equal to it: the reader hands them on exactly as they came
    assert.deepEqual(readPreview(result({ quote_valid_till: '2020-01-01', invoice_due: '2026-12-21' })), { asOf: '2026-12-21', quoteValidTill: '2020-01-01', invoiceDue: '2026-12-21' })
  })
})

describe('when the worked dates are shown', () => {
  it('shows them when the server gave the day and at least one date', () => {
    assert.equal(showsExamples(readPreview(result(WORKED))), true)
    assert.equal(showsExamples(readPreview(result({ quote_valid_till: '2027-01-05', invoice_due: null }))), true)
    assert.equal(showsExamples(readPreview(result({ quote_valid_till: null, invoice_due: '2027-02-04' }))), true)
  })

  it('shows nothing when both boxes are empty, because the sentences above already say there is no date', () => {
    assert.equal(showsExamples(readPreview(result({ quote_valid_till: null, invoice_due: null }))), false)
    assert.equal(showsExamples(readPreview(result({}))), false)
  })

  it('shows nothing without the day the examples are about', () => {
    assert.equal(showsExamples(readPreview(result({ as_of: null, ...WORKED }))), false)
  })
})

describe('reading the number of open quotes that are already past their date', () => {
  it('reads the number the server counted when it is at least one', () => {
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: 3 })), 3)
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: 1 })), 1)
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: 480 })), 480)
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: '3' })), 3, 'a number sent as text is the same number')
  })

  it('is nothing for none, for a rule with no number of days for quotes, and for an answer that does not say', () => {
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: 0 })), null, 'none waiting')
    assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: null })), null, 'the server sends null when the rule has no number of days for quotes')
    assert.equal(waitingQuotes(result({ ...WORKED })), null, 'an answer without the member')
    assert.equal(waitingQuotes(result({})), null)
    assert.equal(waitingQuotes({ payload: {}, sentences: [] } as unknown as PreviewResult), null, 'an answer with no person at all')
  })

  it('is nothing for what is not a whole number of quotes', () => {
    for (const bad of [-1, 2.5, '2.5', 'many', '', true, false, [3], { n: 3 }, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      assert.equal(waitingQuotes(result({ ...WORKED, quotes_to_expire: bad })), null, JSON.stringify(bad))
    }
  })

  it('does not change what the worked dates read as, and does not need them', () => {
    assert.deepEqual(readPreview(result({ ...WORKED, quotes_to_expire: 3 })), { asOf: '2026-12-21', quoteValidTill: '2027-01-05', invoiceDue: '2027-02-04' })
    assert.equal(waitingQuotes(result({ as_of: null, quote_valid_till: null, invoice_due: null, quotes_to_expire: 2 })), 2)
  })

  it('never counts anything itself: the number is shown as the server sent it, whatever the dates say', () => {
    // the server's dates say nothing is late, and it counts 7: the reader hands on the 7
    assert.equal(waitingQuotes(result({ quote_valid_till: '2099-01-01', invoice_due: null, quotes_to_expire: 7 })), 7)
  })
})
