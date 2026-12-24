import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Quote and invoice terms", the tenth area, in a fake browser with a fake server shaped as the area writes it (key `crm.sales_terms`, payload `{quote_valid_days, payment_days}`, every key always
 * sent, a preview with `quote_valid_till` and `invoice_due`, no example to start from, errors under the two paths). The screen is the one Leave policy and the other areas use; what is checked
 * here is what is the area's own: the one group, the two day boxes with their units and their one note, what the server lists, the sentence next to each box, the two worked dates, saving
 * the starting form, and that nothing about leave leaks in. The fake server works each date out from the day it is given: the screen itself never adds days to a date.
 */

const KEY = 'crm.sales_terms'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: 'days', min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('quote_valid_days', { min: 1, max: 3650, help: 'Leave it empty for no validity date.' }),
  setting('payment_days', { min: 0, max: 365, help: 'Leave it empty for no due date unless one is typed.' }),
]

type Days = number | null

interface Rule {
  quote_valid_days: Days
  payment_days: Days
}

const rule = (quote: Days, payment: Days): Rule => ({ quote_valid_days: quote, payment_days: payment })

const NOTHING = rule(null, null)
const SAVED = rule(15, 45)

/** The area offers no example: its list is empty. */
const NO_EXAMPLES: AreaDetail['presets'] = []

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/** The two sentences the area writes for a rule. */
function ruleSentences(value: Rule) {
  const quote = value.quote_valid_days === null ? 'Quotes have no validity date.' : `Quotes stay valid for ${days(value.quote_valid_days)}; after that they are marked Expired.`
  const invoice =
    value.payment_days === null ? 'Invoices have no due date unless one is typed.' : value.payment_days === 0 ? 'Invoices are due on the day they are dated.' : `Invoices are due ${days(value.payment_days)} after their date.`

  return [
    { key: 'quote', label: 'Quotes', sentence: quote, short: quote },
    { key: 'invoice', label: 'Invoices', sentence: invoice, short: invoice },
  ]
}

function policyLevel(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, value: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: JSON.parse(JSON.stringify(value)), sentences: ruleSentences(value) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  return detailFixture({
    key: KEY,
    module: 'crm',
    title: 'Quote and invoice terms',
    purpose: 'How long a quote stays valid and when an invoice is due.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: NO_EXAMPLES,
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** Whole calendar days after a day, as the fake SERVER works them out. The screen under test has no such function. */
function plusDays(day: string, count: number): string {
  const [year, month, date] = day.split('-').map(Number)

  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10)
}

/** A payload as the server reads it: a key that is not there is an empty box. */
function ruleOf(payload: unknown): Rule {
  const given = payload as Partial<Rule>

  return rule(given.quote_valid_days ?? null, given.payment_days ?? null)
}

/** What the server sends for a payload: the sentences, and the two worked dates for a quote made and an invoice dated on the day asked about. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = ruleOf(request.payload)

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: true,
      person: null,
      quote_valid_till: value.quote_valid_days === null ? null : plusDays(TODAY, value.quote_valid_days),
      invoice_due: value.payment_days === null ? null : plusDays(TODAY, value.payment_days),
    },
  } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the box it is about. */
function problems(value: Rule): Record<string, string> {
  const errors: Record<string, string> = {}

  if (value.quote_valid_days !== null && (value.quote_valid_days < 1 || value.quote_valid_days > 3650)) {
    errors.quote_valid_days = 'Enter how many days a quote stays valid, a whole number from 1 to 3650, or leave the box empty for no validity date.'
  }
  if (value.payment_days !== null && (value.payment_days < 0 || value.payment_days > 365)) {
    errors.payment_days = 'Enter how many days after the invoice date an invoice is due, a whole number from 0 to 365, or leave the box empty for no due date.'
  }

  return errors
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({
    ...more,
    detail,
    props: { areaKey: KEY, ...more.props },
    handlers: {
      previewPolicy: async (_key, body) => {
        const errors = problems(ruleOf(body.payload))
        if (Object.keys(errors).length > 0) throw refusal(errors)

        return previewOf(body)
      },
      ...more.handlers,
    },
  })

const quote = (e: Opened) => e.field('quote_valid_days') as HTMLInputElement
const payment = (e: Opened) => e.field('payment_days') as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')

/** The "What this does" panel: the section that has that heading (the form's own group is a section too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const rowOf = (box: HTMLElement) => box.closest('.grid') as HTMLElement
const unitOf = (box: HTMLElement) => textOf(box.parentElement)
const lastPayload = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload

const EXPIRED_NOTE = 'Quotes past their date are marked Expired by the daily check.'

/** How many times a sentence is on the screen, in the screen's own text. */
const timesIn = (text: string, sentence: string) => text.split(sentence).length - 1

describe('quote and invoice terms: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Quote and invoice terms')
    assert.match(e.text(), /How long a quote stays valid and when an invoice is due\./)
    assert.deepEqual(groups(e), ['Quote and invoice terms'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the two day boxes with their values, their names and their units', async () => {
    const e = await open()
    assert.equal(quote(e).value, '15')
    assert.equal(quote(e).getAttribute('aria-label'), 'Days a quote stays valid')
    assert.match(textOf(rowOf(quote(e))), /^Quotes are valid for/)
    assert.equal(unitOf(quote(e)), 'days', 'the unit is beside the box')

    assert.equal(payment(e).value, '45')
    assert.equal(payment(e).getAttribute('aria-label'), 'Days after the invoice date an invoice is due')
    assert.match(textOf(rowOf(payment(e))), /^Invoices are due after/)
    assert.equal(unitOf(payment(e)), 'days after the invoice date')
    assert.equal(quote(e).type, 'text')
    assert.equal(payment(e).type, 'text')
    assert.ok(rowOf(quote(e)) !== rowOf(payment(e)), 'two rows')
  })

  it('says what is allowed next to each box, takes the numbers from what the server lists, and has the ONE note about Expired under the quote box only', async () => {
    const e = await open()
    assert.match(textOf(rowOf(quote(e))), /Leave empty for no limit\. Use a whole number from 1 to 3650\./)
    assert.match(textOf(rowOf(payment(e))), /Leave empty for no due date unless one is typed\. Use a whole number from 0 to 365\. 0 means the invoice is due on its own date\./)

    assert.equal(timesIn(e.text(), EXPIRED_NOTE), 1, 'the note is on the screen once')
    assert.match(textOf(rowOf(quote(e))), new RegExp(EXPIRED_NOTE.replace(/\./g, '\\.')), 'and it is under the quote box')
    assert.doesNotMatch(textOf(rowOf(payment(e))), /Expired/, 'not under the invoice box')
    const described = quote(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Expired by the daily check/, 'it is read with the box')
    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('quote_valid_days', { min: 7, max: 90 }), setting('payment_days', { min: 1, max: 60 })] }))
    assert.match(other.text(), /Use a whole number from 7 to 90\./)
    assert.match(other.text(), /Use a whole number from 1 to 60\./)
  })

  it('shows an empty box as what it means: no limit, and no due date', async () => {
    const e = await open(detailOf(NOTHING))
    assert.equal(quote(e).value, '')
    assert.equal(quote(e).placeholder, 'No limit')
    assert.equal(payment(e).value, '')
    assert.equal(payment(e).placeholder, 'No due date')
    assert.equal(unitOf(quote(e)), '', 'an empty box says what it means in its own words, not "No limit days"')
    assert.equal(unitOf(payment(e)), '')
  })

  it('says "day" for one and "days" for the rest, and 0 days to pay as a number of its own', async () => {
    const one = await open(detailOf(rule(1, 1)))
    assert.equal(unitOf(quote(one)), 'day')
    assert.equal(unitOf(payment(one)), 'day after the invoice date')
    await disposeAll()

    const zero = await open(detailOf(rule(30, 0)))
    assert.equal(payment(zero).value, '0', 'a stored 0 is shown as 0, not as an empty box')
    assert.equal(unitOf(payment(zero)), 'days after the invoice date', 'the unit beside a box that holds 0 is the plural: "0 days"')
    await disposeAll()

    const empty = await open(detailOf(NOTHING))
    await empty.typeDays('quote_valid_days', '2')
    assert.equal(unitOf(quote(empty)), 'days', 'the unit comes with the number')
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    await disposeAll()

    const onlyQuote = await open(detailOf(SAVED, { settings: [setting('quote_valid_days', { min: 1, max: 3650 })] }))
    assert.equal(onlyQuote.k.all('input[data-field]').length, 1)
    assert.equal(quote(onlyQuote).value, '15')
    await onlyQuote.typeDays('quote_valid_days', '30')
    await onlyQuote.quiet(100)
    await onlyQuote.press('Save')
    assert.deepEqual(sentChange(onlyQuote).payload, { quote_valid_days: 30 }, 'only what is listed is sent')
    await disposeAll()

    const onlyPayment = await open(detailOf(SAVED, { settings: [setting('payment_days', { min: 0, max: 365 })] }))
    assert.equal(onlyPayment.k.all('input[data-field]').length, 1)
    assert.doesNotMatch(onlyPayment.text(), /Expired by the daily check/, 'no quote box, so no note about quotes')
    await onlyPayment.typeDays('payment_days', '5')
    await onlyPayment.quiet(100)
    await onlyPayment.press('Save')
    assert.deepEqual(sentChange(onlyPayment).payload, { payment_days: 5 })
  })

  it('keeps each number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '120')
    assert.equal(quote(e).value, '120')
    await e.typeDays('quote_valid_days', '120.5')
    assert.equal(quote(e).value, '120', 'half a day is not a number of days')
    await e.typeDays('payment_days', 'abc')
    assert.equal(payment(e).value, '45')
    await e.typeDays('payment_days', '60')
    assert.equal(payment(e).value, '60')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(120, 60))
  })

  it('lets a box be emptied, which is a choice: no validity date, or no due date', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '')
    await e.typeDays('payment_days', '')
    await e.quiet(100)
    assert.equal(quote(e).value, '', 'the box stays empty')
    assert.equal(payment(e).value, '')
    assert.equal(e.save().disabled, false, 'emptying a box is a change')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, NOTHING)
  })

  it('sends 0 days to pay as 0, and not as an empty box', async () => {
    const e = await open(detailOf(NOTHING))
    await e.typeDays('payment_days', '0')
    await e.quiet(150)
    assert.equal(payment(e).value, '0')
    assert.deepEqual(lastPayload(e), rule(null, 0), 'the server is asked about 0 days, which is due on the invoice date')
    assert.match(textOf(panel(e)), /Invoices are due on the day they are dated\./)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(null, 0))
  })

  it('has the screen’s forty-pixel box on both numbers and a name on each', async () => {
    const e = await open()
    for (const box of [quote(e), payment(e)]) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
  })

  it('lets a person who may only look see the numbers and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    for (const box of [quote(e), payment(e)]) assert.equal(box.disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })

  it('offers no example to start from, because the area has none', async () => {
    const e = await open(detailOf(null))
    assert.ok(e.named('Start from an example') === null)
    assert.equal(Array.from(e.doc().querySelectorAll('button')).filter((button) => /example/i.test(textOf(button))).length, 0, 'no button about an example')
    assert.doesNotMatch(e.text(), /These are examples/)
    assert.match(e.text(), /Nothing is saved yet/)
  })
})

describe('quote and invoice terms: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s two sentences and the two dates it worked out', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Quotes stay valid for 15 days; after that they are marked Expired\./)
    assert.match(text, /Invoices are due 45 days after their date\./)

    assert.match(text, /A quote made on 21 Dec 2026 is valid till 5 Jan 2027\./)
    assert.match(text, /An invoice dated 21 Dec 2026 is due on 4 Feb 2027\./)
    assert.equal(panel(e).querySelectorAll('li').length, 2 + 2, 'two sentences and two dates')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual(lastPayload(e), SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'the terms are the organisation’s: no one is named')
  })

  it('follows a change a moment after it is typed, and each time moves to what the server says', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '30')
    await e.typeDays('payment_days', '0')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /Quotes stay valid for 30 days; after that they are marked Expired\./)
    assert.match(text, /A quote made on 21 Dec 2026 is valid till 20 Jan 2027\./)
    assert.match(text, /Invoices are due on the day they are dated\./)
    assert.match(text, /An invoice dated 21 Dec 2026 is due on 21 Dec 2026\./)
    assert.doesNotMatch(text, /5 Jan 2027|4 Feb 2027/)
  })

  it('says one day in the singular', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '1')
    await e.typeDays('payment_days', '1')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Quotes stay valid for 1 day; after that/)
    assert.match(textOf(panel(e)), /Invoices are due 1 day after their date\./)
    assert.match(textOf(panel(e)), /valid till 22 Dec 2026\./)
  })

  it('draws a date only for a box that has a number, and none for an empty one', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Quotes have no validity date\./)
    assert.doesNotMatch(textOf(panel(e)), /A quote made on/)
    assert.match(textOf(panel(e)), /An invoice dated 21 Dec 2026 is due on 4 Feb 2027\./)

    await e.typeDays('payment_days', '')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Invoices have no due date unless one is typed\./)
    assert.equal(panel(e).querySelectorAll('li').length, 2, 'both boxes empty: the two sentences and nothing more')
  })

  it('never works a date out: what the server sent is shown as it was sent', async () => {
    // the server says a quote made on 21 Dec is valid till 30 Jun 2030 and an invoice is due on 1 Jan 2027, whatever the numbers are: that is what is read
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, quote_valid_till: '2030-06-30', invoice_due: '2027-01-01' } } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A quote made on 21 Dec 2026 is valid till 30 Jun 2030\./)
    assert.match(text, /An invoice dated 21 Dec 2026 is due on 1 Jan 2027\./)
  })

  it('draws nothing it was not given: an answer without dates shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.quote_valid_till
          delete person.invoice_due

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /Quotes stay valid for 15 days/)
    assert.doesNotMatch(text, /A quote made on|An invoice dated/)
    assert.equal(panel(e).querySelectorAll('li').length, 2)
  })

  it('offers no "Show for": the terms are the organisation’s, so naming a person would change nothing', async () => {
    const e = await open()
    assert.ok(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]') === null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    assert.ok(Array.from(dialog(e)!.querySelectorAll('button')).map(textOf).includes('Use this again'), 'and a change can still be brought back')
  })

  it('shows one line on a phone until the panel is opened, and then the two dates', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Quotes stay valid for 15 days; after that they are marked Expired\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /A quote made on 21 Dec 2026 is valid till 5 Jan 2027\./)
  })
})

describe('quote and invoice terms: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the quote box as the number is typed, and keeps Save off', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '0')
    await e.quiet(150)

    const message = /Enter how many days a quote stays valid, a whole number from 1 to 3650, or leave the box empty for no validity date\./
    assert.match(textOf(rowOf(quote(e))), message)
    assert.doesNotMatch(textOf(rowOf(payment(e))), /Enter how many days a quote/, 'only under the box it is about')
    assert.equal(quote(e).getAttribute('aria-invalid'), 'true')
    assert.equal(payment(e).getAttribute('aria-invalid'), null)
    const described = quote(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, message, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('quote_valid_days', '30')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter how many days a quote/)
    assert.equal(e.save().disabled, false)
  })

  it('puts the server’s sentence under the invoice box for a number above 365, and sends the number so the server can say why', async () => {
    const e = await open()
    await e.typeDays('payment_days', '400')
    await e.quiet(150)
    assert.match(textOf(rowOf(payment(e))), /Enter how many days after the invoice date an invoice is due, a whole number from 0 to 365, or leave the box empty for no due date\./)
    assert.equal(payment(e).getAttribute('aria-invalid'), 'true')
    assert.deepEqual(lastPayload(e), rule(15, 400), 'a number the server will refuse is sent so it can say why')
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ payment_days: 'Enter how many days after the invoice date an invoice is due.', quote_valid_days: 'Enter how many days a quote stays valid.' }) } } })
    await e.typeDays('payment_days', '60')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule(15, 60), 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(payment(e))), /Enter how many days after the invoice date an invoice is due\./)
    assert.match(textOf(rowOf(quote(e))), /Enter how many days a quote stays valid\./, 'each sentence is under its own box')
    assert.equal(payment(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === quote(e) || e.doc().activeElement === payment(e), 'focus is on a box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved/)
    assert.equal(payment(e).value, '60', 'what was typed is kept')
  })
})

describe('quote and invoice terms: saving', () => {
  afterEach(disposeAll)

  it('saves the two numbers as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '30')
    await e.typeDays('payment_days', '14')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(30, 14), effective_from: TODAY })
    assert.deepEqual(Object.keys(sentChange(e).payload as object), ['quote_valid_days', 'payment_days'], 'every key, in the order of the form')
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(quote(e).value, '30', 'the form does not flip back to the old number')
    assert.equal(payment(e).value, '14')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '90')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Quotes and invoices already made are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent|Messages already sent|keep their numbers/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('quote_valid_days', '90')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Quotes and invoices already made are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('starts with both boxes empty and says what that means, with no number put in for the person', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a quote has no validity date and is never marked Expired, and an invoice has no due date unless one is typed\./)
    assert.deepEqual([quote(e).value, payment(e).value], ['', ''], 'no number is a default: the owner chooses')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)
  })

  it('asks the server what the starting form does, so a first-time screen has its sentences', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual(lastPayload(e), NOTHING)
    assert.match(textOf(panel(e)), /Quotes have no validity date\./)
    assert.match(textOf(panel(e)), /Invoices have no due date unless one is typed\./)
    assert.equal(panel(e).querySelectorAll('li').length, 2, 'no date to work out for an empty box')
  })

  it('takes the note away as soon as a person chooses something, and lets the first rule be saved', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today', 'a first rule starts today')
    await e.typeDays('quote_valid_days', '15')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(15, null))
  })

  it('lets an organisation take both numbers away again: empty boxes are saved as nothing set', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '')
    await e.typeDays('payment_days', '')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, NOTHING)
  })

  it('does not call a rule changed because it was typed in again as it was', async () => {
    const e = await open()
    await e.typeDays('quote_valid_days', '16')
    await e.typeDays('quote_valid_days', '15')
    await e.quiet(100)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')
  })

  it('brings an earlier change back into the form, boxes and all, and does not save it by itself', async () => {
    const entry = (version: number, value: Rule, day: string, by: string) => ({
      version,
      effective_from: day,
      state: 'set' as const,
      payload: JSON.parse(JSON.stringify(value)) as Record<string, unknown>,
      note: null,
      by,
      created_at: `${day} 09:30:00`,
      sentences: ruleSentences(value),
    })
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, rule(30, null), '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual([quote(e).value, payment(e).value], ['30', ''], 'the boxes show the earlier rule, with the invoice box empty again')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('quote and invoice terms: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Sales & Marketing area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'crm', title: 'Quote and invoice terms', purpose: 'How long a quote stays valid and when an invoice is due.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Sales & Marketing'), `chips: ${chips.join(', ')}`)

    await e.press('Sales & Marketing')
    assert.match(e.text(), /Quote and invoice terms/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Quote and invoice terms')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('quote and invoice terms: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|quote_valid_days|payment_days|quote_valid_till|invoice_due|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: Opened, where: string) {
    const parts = readableParts(e.doc().body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
    }
  }

  it('holds none of the maker’s vocabulary in any state a person can reach', async () => {
    check(await open(), 'a saved rule')
    await disposeAll()
    check(await open(detailOf(null)), 'nothing saved yet')
    await disposeAll()
    check(await open(detailOf(rule(1, 0))), 'one day and none')
    await disposeAll()
    check(await open(detailOf(rule(3650, 365))), 'the most')
    await disposeAll()
    check(await open(detailOf(NOTHING)), 'nothing set')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ quote_valid_days: 'Enter how many days a quote stays valid.' }) } } })
    await refused.typeDays('payment_days', '90')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const wrong = await open(detailOf(NOTHING))
    await wrong.typeDays('quote_valid_days', '0')
    await wrong.quiet(150)
    check(wrong, 'a number the server refuses')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the choice of day, the two buttons of the bar', async () => {
    const e = await open()
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })

  it('has no control that makes, sends or changes a document: it only sets two numbers', async () => {
    const e = await open()
    const controls = Array.from(e.doc().body.querySelectorAll('button, a, [role="switch"], [role="menuitem"], input[type="checkbox"]')) as HTMLElement[]
    assert.ok(controls.length > 2, 'there are controls to look at')
    for (const control of controls) {
      const name = control.getAttribute('aria-label') ?? textOf(control)
      assert.doesNotMatch(name, /\bsend\b|\bturn on\b|\benable\b|\bcreate\b|\bexpire now\b|\bmark\b/i, `"${name}" would make or change a document`)
    }
    assert.equal(e.fake.callsTo('turnOn').length, 0)
    assert.equal(e.fake.callsTo('getLivePreview').length, 0, 'this area has no on / off, so nothing asks what turning it on would do')
  })

  it('draws no uppercase or tracked text of its own and no colour of its own', async () => {
    const e = await open()
    const classes = Array.from(e.root().querySelectorAll('[class]')).map((element) => element.getAttribute('class') ?? '').join(' ')
    assert.doesNotMatch(classes, /uppercase|tracking-|gradient|blur-|shadow-\[/)
  })
})

/** The server's answer with how many of the organisation's open quotes are already past their date: the area sends the number only when the rule on screen has a number of days for quotes. */
function previewWaiting(request: PreviewRequest, waiting: number): PreviewResult {
  const full = previewOf(request)

  return { ...full, person: { ...full.person, quotes_to_expire: ruleOf(request.payload).quote_valid_days === null ? null : waiting } } as unknown as PreviewResult
}

/** The screen of this area, with a server that counts `waiting` open quotes that are already past their date. */
const openWaiting = (waiting: number, detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  open(detail, {
    ...more,
    handlers: {
      previewPolicy: async (_key, body) => {
        const errors = problems(ruleOf(body.payload))
        if (Object.keys(errors).length > 0) throw refusal(errors)

        return previewWaiting(body, waiting)
      },
      ...more.handlers,
    },
  })

const PAST_THEIR_DATE = /already past (their|its) date/

describe('quote and invoice terms: open quotes that are already past their date', () => {
  afterEach(disposeAll)

  it('says how many there are, once, in the panel next to the two example dates, as a plain line', async () => {
    const e = await openWaiting(3)
    const line = '3 open quotes are already past their date. The daily check will mark them Expired after you save.'
    const text = textOf(panel(e))

    assert.ok(text.includes(line), 'the line is in the panel')
    assert.equal(timesIn(e.text(), line), 1, 'and on the screen once')
    assert.match(text, /A quote made on 21 Dec 2026 is valid till 5 Jan 2027\./, 'beside the two example dates')
    assert.match(text, /An invoice dated 21 Dec 2026 is due on 4 Feb 2027\./)
    assert.equal(panel(e).querySelectorAll('li').length, 2 + 2, 'two sentences and two dates: the line is a paragraph of its own, not another example')

    const paragraph = Array.from(panel(e).querySelectorAll('p')).find((candidate) => textOf(candidate) === line)
    assert.ok(paragraph, 'a paragraph with exactly those words')
    const region = paragraph.closest('[aria-live="polite"]')
    assert.ok(region !== null, 'in a live region, so a screen reader says it when it appears')
    const example = Array.from(panel(e).querySelectorAll('li')).find((item) => /^A quote made on/.test(textOf(item)))
    assert.ok(example, 'the first example date is there')
    assert.ok(region === example.closest('[aria-live="polite"]'), 'the same live region as the two example dates')
    assert.doesNotMatch(textOf(rowOf(quote(e))), PAST_THEIR_DATE, 'not in the form’s own rows')
    assert.doesNotMatch(textOf(rowOf(payment(e))), PAST_THEIR_DATE)
  })

  it('says it in the singular for one quote', async () => {
    const e = await openWaiting(1)
    const line = '1 open quote is already past its date. The daily check will mark it Expired after you save.'

    assert.ok(textOf(panel(e)).includes(line))
    assert.equal(timesIn(e.text(), line), 1)
    assert.doesNotMatch(e.text(), /1 open quotes|mark them|already past their date/, 'not the plural')
  })

  it('says nothing when there are none, when the server sends none, and when it does not send the number at all', async () => {
    const none = await openWaiting(0)
    assert.doesNotMatch(none.text(), PAST_THEIR_DATE)
    assert.equal(panel(none).querySelectorAll('li').length, 2 + 2, 'the rest of the panel is as it was')
    await disposeAll()

    const unsaid = await open()
    assert.doesNotMatch(unsaid.text(), PAST_THEIR_DATE, 'an answer without the number is no line')
    await disposeAll()

    const emptied = await openWaiting(5, detailOf(rule(null, 45)))
    assert.doesNotMatch(emptied.text(), PAST_THEIR_DATE, 'the server counts only when the rule has a number of days for quotes: it sent null')
  })

  it('follows what the server counts as the box changes: nothing before a number is typed, the line once one is, and gone when the box is emptied', async () => {
    const e = await openWaiting(3, detailOf(null))
    assert.doesNotMatch(textOf(panel(e)), PAST_THEIR_DATE, 'the starting form has no number of days for quotes: nothing would be marked Expired')

    await e.typeDays('quote_valid_days', '15')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /3 open quotes are already past their date\. The daily check will mark them Expired after you save\./)
    assert.deepEqual(lastPayload(e), rule(15, null), 'the server was asked about the number on screen')

    await e.typeDays('payment_days', '30')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /3 open quotes are already past their date\./, 'a change to the invoices does not hide it')

    await e.typeDays('quote_valid_days', '')
    await e.quiet(150)
    assert.doesNotMatch(textOf(panel(e)), PAST_THEIR_DATE, 'with the box emptied no quote would be marked')
  })

  it('shows the number as the server sent it, even when the dates are not there', async () => {
    const e = await openWaiting(12, detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewWaiting(body, 12)
          const person = { ...full.person } as Record<string, unknown>
          delete person.quote_valid_till
          delete person.invoice_due
          delete person.as_of

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /12 open quotes are already past their date\./)
    assert.doesNotMatch(text, /A quote made on|An invoice dated/, 'no example without its day')
    assert.equal(panel(e).querySelectorAll('li').length, 2, 'the two sentences alone')
  })

  it('holds none of the maker’s vocabulary and has no control that marks a quote Expired', async () => {
    const e = await openWaiting(3)
    const parts = readableParts(e.doc().body)
    assert.ok(parts.some((part) => /3 open quotes/.test(part)), 'the line is among what is read')
    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `"${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, /quotes_to_expire|quote_valid_days|payment_days|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/, `"${part.slice(0, 120)}" has a database word`)
    }
    const names = Array.from(e.doc().body.querySelectorAll('button, a')).map((control) => control.getAttribute('aria-label') ?? textOf(control))
    assert.ok(names.every((name) => !/expire|mark/i.test(name)), `a control would change a quote: ${names.join(', ')}`)
    assert.equal(e.fake.callsTo('saveChange').length, 0, 'looking changed nothing')
  })
})
