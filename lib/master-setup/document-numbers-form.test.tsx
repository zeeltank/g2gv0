import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PolicyPreset, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Document numbers", the ninth area, in a fake browser with a fake server shaped as the area writes it (key `crm.document_numbers`, payload `{separator, invoice, quote, order}` with
 * `{mode, prefix, digits, with_year}` for each kind and every key always sent, a preview with `fy` and `next` and no leave types, one example called Numbered series, errors under
 * `invoice.prefix`, `invoice.digits`, `invoice.mode`, `quote.*`, `order.*` and `separator`). The screen is the one Leave policy and the other areas use; what is checked here is what is
 * the area's own: a group for each kind with its choice, the three boxes of a series, the separator, the example button, what the server lists, the sentence next to each box, the next
 * numbers, saving the starting form, and that nothing about leave leaks in. The fake server works every sentence and every next number out from the rule it is given, with its own
 * counters: the screen itself never writes a number.
 */

const KEY = 'crm.document_numbers'

type Kind = 'invoice' | 'quote' | 'order'
type Mode = 'random' | 'series'

const KINDS: readonly Kind[] = ['invoice', 'quote', 'order']

/** The words the server uses for each kind. */
const NAMES: Record<Kind, { label: string; noun: string }> = {
  invoice: { label: 'Invoices', noun: 'invoice' },
  quote: { label: 'Quotes', noun: 'quote' },
  order: { label: 'Sales orders', noun: 'sales order' },
}

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const STANDARD_LETTERS: Record<Kind, string> = { invoice: 'INV', quote: 'QT', order: 'SO' }

const kindSettings = (kind: Kind): AreaSetting[] => [
  setting(`${kind}.mode`, {
    label: `How ${NAMES[kind].label.toLowerCase()} are numbered`,
    type: 'choice',
    default: 'random',
    options: [{ value: 'random', label: 'Random code' }, { value: 'series', label: 'Numbered series' }],
  }),
  setting(`${kind}.prefix`, { label: `${NAMES[kind].label} start with`, type: 'text', unit: 'characters', min: 1, max: 12, default: STANDARD_LETTERS[kind] }),
  setting(`${kind}.digits`, { label: `Digits in a ${NAMES[kind].noun} number`, type: 'whole', unit: 'digits', min: 3, max: 8, default: 5 }),
  setting(`${kind}.with_year`, { label: `Start ${NAMES[kind].noun} numbers again each financial year`, type: 'flag', default: true }),
]

const SETTINGS: AreaSetting[] = [
  ...KINDS.flatMap(kindSettings),
  setting('separator', { label: 'Separator', type: 'choice', default: '/', options: [{ value: '/', label: 'Slash (/)' }, { value: '-', label: 'Dash (-)' }] }),
]

const without = (...prefixes: string[]) => SETTINGS.filter((entry) => !prefixes.some((prefix) => entry.key.startsWith(prefix)))

interface KindRule {
  mode: Mode
  prefix: string
  digits: number
  with_year: boolean
}

interface Rule {
  separator: string
  invoice: KindRule
  quote: KindRule
  order: KindRule
}

const kind = (mode: Mode, prefix: string, digits: number, withYear: boolean): KindRule => ({ mode, prefix, digits, with_year: withYear })

const STANDARD: Record<Kind, KindRule> = { invoice: kind('random', 'INV', 5, true), quote: kind('random', 'QT', 5, true), order: kind('random', 'SO', 5, true) }

/** Nothing is numbered in a series: random codes everywhere, saved as the organisation's own choice. */
const NOTHING: Rule = { separator: '/', ...STANDARD }

/** The server's own example: the three kinds as numbered series with the year, five digits and a slash. */
const EXAMPLE: Rule = { separator: '/', invoice: kind('series', 'INV', 5, true), quote: kind('series', 'QT', 5, true), order: kind('series', 'SO', 5, true) }

/** What most organisations would have: only the invoices are numbered. */
const SAVED: Rule = { ...NOTHING, invoice: kind('series', 'INV', 5, true) }

/** The one example the area offers, in its own words. */
const PRESETS: PolicyPreset[] = [
  {
    key: 'numbered_series',
    label: 'Numbered series',
    hint: 'Example: invoices start with INV, quotes with QT and sales orders with SO, then the financial year and a number of 5 digits, with a slash between them. Each kind counts 1, 2, 3 ... and starts again each financial year.',
    rules: JSON.parse(JSON.stringify(EXAMPLE)) as Record<string, unknown>,
  },
]

/** The financial year of TODAY (21 Dec 2026) for an organisation whose year starts in April. */
const YEAR = '2026-27'

/** How many documents of each kind the organisation has already made in the year: the fake server's own counters. */
const USED: Record<Kind, number> = { invoice: 41, quote: 0, order: 6 }

const UPDATE_SENTENCE = 'This needs a one-time update of the database first, and it has not been made on this system yet. Ask the person who looks after the system.'

/** The letters as the fake server writes them: a to z as capitals. Its own copy, so the screen's helper is not checked against itself. */
const caps = (text: string) => text.replace(/[a-z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) - 32))

/** One number as the fake SERVER writes it. The screen under test has no such function. */
function numberOf(own: KindRule, separator: string, sequence: number): string {
  return [caps(own.prefix.trim()), ...(own.with_year ? [YEAR] : []), String(sequence).padStart(own.digits, '0')].join(separator)
}

function ruleSentences(rule: Rule) {
  return KINDS.map((one) => {
    const own = rule[one]
    const sentence =
      own.mode === 'series'
        ? `${NAMES[one].label} are numbered ${numberOf(own, rule.separator, 1)}, ${numberOf(own, rule.separator, 2)} ... and ${own.with_year ? 'start again each financial year.' : 'keep counting without starting again.'}`
        : `${NAMES[one].label} get a random code.`

    return { key: one, label: NAMES[one].label, sentence, short: sentence }
  })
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
    title: 'Document numbers',
    purpose: 'How invoices, quotes and sales orders are numbered.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: PRESETS,
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** A payload as the server reads it: a kind that is not there is a random code. */
function ruleOf(payload: unknown): Rule {
  const given = payload as Partial<Rule>

  return { separator: given.separator ?? '/', invoice: given.invoice ?? STANDARD.invoice, quote: given.quote ?? STANDARD.quote, order: given.order ?? STANDARD.order }
}

/** What the server sends for a payload: the three sentences, the financial year, and the next number of each kind that is a series (null for a random code). */
function previewOf(request: PreviewRequest): PreviewResult {
  const rule = ruleOf(request.payload)
  const next = Object.fromEntries(KINDS.map((one) => [one, rule[one].mode === 'series' ? numberOf(rule[one], rule.separator, USED[one] + 1) : null]))

  return { payload: request.payload, sentences: ruleSentences(rule), person: { as_of: TODAY, typical: true, person: null, fy: YEAR, next } } as unknown as PreviewResult
}

const LETTERS = /^[A-Z0-9](?:[A-Z0-9-]{0,10}[A-Z0-9])?$/

/**
 * What the server refuses, in its own plain words and under the box it is about, worked as the area does: a box that is there and not empty is checked whatever the kind is, an empty box
 * is a mistake in a series, and the letters a series starts with must differ from those of the other kinds (a random kind counts as its own standard letters).
 */
function problems(rule: Rule): Record<string, string> {
  const errors: Record<string, string> = {}
  const effective = {} as Record<Kind, string>

  for (const one of KINDS) {
    const own = rule[one]
    const series = own.mode === 'series'
    const letters = caps(String(own.prefix ?? '').trim())

    if ((letters !== '' || series) && !LETTERS.test(letters)) errors[`${one}.prefix`] = `Use 1 to 12 letters, digits or dashes, with no spaces, like ${STANDARD_LETTERS[one]}.`

    const digits = own.digits as number | null | undefined
    const wrongDigits = digits === null || digits === undefined ? series : !(Number.isInteger(digits) && digits >= 3 && digits <= 8)
    if (wrongDigits) errors[`${one}.digits`] = 'Enter a whole number from 3 to 8.'

    effective[one] = series ? letters : STANDARD_LETTERS[one]
  }

  KINDS.forEach((one, index) => {
    for (const other of KINDS.slice(0, index)) {
      if (effective[one] !== effective[other]) continue

      const [wrong, against] = rule[one].mode === 'series' ? [one, other] : [other, one]
      if (rule[wrong].mode === 'series' && !errors[`${wrong}.prefix`]) {
        errors[`${wrong}.prefix`] = `${NAMES[against].label} already start with ${effective[against]}. Choose different letters for each kind of document.`
      }
    }
  })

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

const exampleButton = (e: Opened) => e.named('Start from an example: Numbered series') as HTMLButtonElement | null
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const lastPayload = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload
const rowOf = (box: HTMLElement) => box.closest('.grid') as HTMLElement
const unitOf = (box: HTMLElement) => textOf(box.parentElement)

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')

/** The group of one kind: the section under its heading. */
function group(e: Opened, one: Kind): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === NAMES[one].label)
  assert.ok(heading, `the group ${NAMES[one].label}`)

  return heading.closest('section') as HTMLElement
}

const letters = (e: Opened, one: Kind) => e.field(`${one}.prefix`) as HTMLInputElement
const digits = (e: Opened, one: Kind) => e.field(`${one}.digits`) as HTMLInputElement
const year = (e: Opened, one: Kind) => e.field(`${one}.with_year`) as HTMLInputElement
const hasBox = (e: Opened, path: string) => e.k.all(`[data-field="${path}"]`).length > 0
const radioOf = (e: Opened, one: Kind, word: 'Random code' | 'Numbered series') => e.radio(word, group(e, one))
const pick = (e: Opened, one: Kind, word: 'Random code' | 'Numbered series') => e.choosing(word, group(e, one))

const typeLetters = async (e: Opened, one: Kind, value: string) => {
  await typeInto(e.k, letters(e, one), value)
  await e.quiet(100)
}

const toggleYear = async (e: Opened, one: Kind) => {
  await e.k.click(year(e, one))
  await e.quiet(100)
}

describe('document numbers: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group for each kind and one for the separator, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Document numbers')
    assert.match(e.text(), /How invoices, quotes and sales orders are numbered\./)
    assert.deepEqual(groups(e), ['Invoices', 'Quotes', 'Sales orders', 'Separator'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('gives each kind the choice of a random code or a numbered series, the saved one chosen', async () => {
    const e = await open()
    for (const one of KINDS) {
      assert.deepEqual(Array.from(group(e, one).querySelectorAll('label')).filter((label) => label.querySelector('input[type="radio"]')).map(textOf), ['Random code', 'Numbered series'], NAMES[one].label)
    }
    assert.equal(radioOf(e, 'invoice', 'Numbered series').checked, true)
    assert.equal(radioOf(e, 'invoice', 'Random code').checked, false)
    assert.equal(radioOf(e, 'quote', 'Random code').checked, true)
    assert.equal(radioOf(e, 'order', 'Random code').checked, true)
    assert.match(textOf(rowOf(radioOf(e, 'invoice', 'Numbered series'))), /^Numbering/)
  })

  it('draws the letters, the digits and the year only for a kind that is a numbered series', async () => {
    const e = await open()
    assert.equal(letters(e, 'invoice').value, 'INV')
    assert.equal(digits(e, 'invoice').value, '5')
    assert.equal(year(e, 'invoice').checked, true)
    assert.equal(year(e, 'invoice').getAttribute('role'), 'switch')

    for (const one of ['quote', 'order'] as const) {
      for (const field of ['prefix', 'digits', 'with_year']) assert.equal(hasBox(e, `${one}.${field}`), false, `${one}.${field} is not drawn for a random code`)
    }
    assert.equal(e.k.all('input[type="text"]').length, 2, 'two boxes, the letters and the digits of the invoices, and nothing else')
  })

  it('names each box, puts a word beside it, and says in plain words what is allowed', async () => {
    const e = await open(detailOf(EXAMPLE))

    assert.equal(letters(e, 'invoice').getAttribute('aria-label'), 'Invoices start with')
    assert.equal(letters(e, 'quote').getAttribute('aria-label'), 'Quotes start with')
    assert.equal(letters(e, 'order').getAttribute('aria-label'), 'Sales orders start with')
    assert.equal(digits(e, 'invoice').getAttribute('aria-label'), 'Digits in an invoice number')
    assert.equal(digits(e, 'quote').getAttribute('aria-label'), 'Digits in a quote number')
    assert.equal(digits(e, 'order').getAttribute('aria-label'), 'Digits in a sales order number')

    assert.match(textOf(rowOf(letters(e, 'invoice'))), /^Starts with/)
    assert.match(textOf(rowOf(digits(e, 'invoice'))), /^Number of digits/)
    assert.match(textOf(rowOf(year(e, 'invoice'))), /^Start again each financial year/)
    assert.equal(unitOf(digits(e, 'invoice')), 'digits', 'the unit is beside the box')

    assert.match(textOf(rowOf(letters(e, 'invoice'))), /Letters, digits and dashes, up to 12, written in capitals, like INV\. Each kind of document needs its own\./)
    assert.match(textOf(rowOf(letters(e, 'order'))), /like SO\./, 'each kind says its own example')
    assert.match(textOf(rowOf(digits(e, 'invoice'))), /Use a whole number from 3 to 8\. The number is filled with zeros up to this many digits: with 5 digits, number 42 is 00042\./)
    assert.match(textOf(rowOf(year(e, 'invoice'))), /The financial year is part of the number, like 2026-27, and the count starts at 1 again each year\./)
    assert.match(textOf(rowOf(radioOf(e, 'invoice', 'Numbered series'))), /Each new invoice gets the next number of your own series\. It counts 1, 2, 3 and so on, for your organisation alone\./)
  })

  it('says what a random code is, in the words of the kind of document', async () => {
    const e = await open()
    assert.match(textOf(rowOf(radioOf(e, 'quote', 'Random code'))), /Each new quote gets a random code, as it does now\./)
    assert.match(textOf(rowOf(radioOf(e, 'order', 'Random code'))), /Each new sales order gets a random code, as it does now\./)
  })

  it('takes the most letters and the digits from what the server lists', async () => {
    const custom = SETTINGS.map((entry) => (entry.key.endsWith('.prefix') ? { ...entry, max: 8 } : entry.key.endsWith('.digits') ? { ...entry, min: 4, max: 7 } : entry))
    const e = await open(detailOf(EXAMPLE, { settings: custom }))
    assert.equal(letters(e, 'invoice').getAttribute('maxlength'), '8')
    assert.match(textOf(rowOf(letters(e, 'invoice'))), /up to 8, written in capitals/)
    assert.match(textOf(rowOf(digits(e, 'invoice'))), /Use a whole number from 4 to 7\./)
  })

  it('shows "digit" for one and "digits" for the rest', async () => {
    const e = await open()
    assert.equal(unitOf(digits(e, 'invoice')), 'digits')
    await e.typeDays('invoice.digits', '1')
    assert.equal(unitOf(digits(e, 'invoice')), 'digit')
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input').length, 0)
    assert.ok(exampleButton(none) === null, 'no example to start from when nothing can be set')
    await disposeAll()

    const onlyInvoices = await open(detailOf(SAVED, { settings: without('quote.', 'order.', 'separator') }))
    assert.deepEqual(groups(onlyInvoices), ['Invoices'])
    await onlyInvoices.typeDays('invoice.digits', '7')
    await onlyInvoices.quiet(100)
    await onlyInvoices.press('Save')
    assert.deepEqual(sentChange(onlyInvoices).payload, { invoice: kind('series', 'INV', 7, true) }, 'only what is listed is sent')
    await disposeAll()

    const noSeparator = await open(detailOf(SAVED, { settings: without('separator') }))
    assert.deepEqual(groups(noSeparator), ['Invoices', 'Quotes', 'Sales orders'])
    await noSeparator.typeDays('invoice.digits', '6')
    await noSeparator.quiet(100)
    await noSeparator.press('Save')
    assert.deepEqual(Object.keys(sentChange(noSeparator).payload as object), ['invoice', 'quote', 'order'])
    await disposeAll()

    const noYear = await open(detailOf(SAVED, { settings: without('invoice.with_year') }))
    assert.equal(hasBox(noYear, 'invoice.with_year'), false, 'a box the server does not list is not drawn')
    assert.equal(hasBox(noYear, 'invoice.prefix'), true)
  })

  it('does not draw a kind whose choice the server does not list, even when it lists its boxes', async () => {
    const e = await open(detailOf(SAVED, { settings: [...without('quote.'), setting('quote.prefix'), setting('quote.digits')] }))
    assert.deepEqual(groups(e), ['Invoices', 'Sales orders', 'Separator'])
    assert.equal(hasBox(e, 'quote.prefix'), false)
  })

  it('has the screen’s forty-pixel box on every box and every choice, the buttons’ height, and a name on each', async () => {
    const e = await open(detailOf(EXAMPLE))
    for (const box of [...KINDS.map((one) => letters(e, one)), ...KINDS.map((one) => digits(e, one))]) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
    for (const one of KINDS) {
      assert.match(year(e, one).closest('label')!.className, /(^|\s)min-h-10(\s|$)/, 'the switch has a forty-pixel label around it')
      for (const word of ['Random code', 'Numbered series'] as const) assert.match(radioOf(e, one, word).closest('label')!.className, /(^|\s)min-h-10(\s|$)/, `${NAMES[one].label}: ${word}`)
    }
    for (const word of ['Slash (/)', 'Dash (-)']) assert.match(e.radio(word).closest('label')!.className, /(^|\s)min-h-10(\s|$)/, word)
    assert.match(exampleButton(e)!.className, /(^|\s)min-h-10(\s|$)/, 'the button is as tall as the others')
  })

  it('lets a person who may only look see the choices and change nothing', async () => {
    const e = await open(detailOf(EXAMPLE, { can_edit: false }))
    for (const box of [letters(e, 'invoice'), digits(e, 'invoice'), year(e, 'invoice'), radioOf(e, 'invoice', 'Random code'), radioOf(e, 'quote', 'Numbered series'), e.radio('Dash (-)')]) assert.equal(box.disabled, true)
    assert.ok(exampleButton(e) === null, 'no example to start from')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('document numbers: how a kind is numbered', () => {
  afterEach(disposeAll)

  it('brings the three boxes with their standard values when "Numbered series" is chosen, and sends them', async () => {
    const e = await open(detailOf(NOTHING))
    assert.equal(hasBox(e, 'quote.prefix'), false)
    await pick(e, 'quote', 'Numbered series')
    await e.quiet(100)

    assert.equal(letters(e, 'quote').value, 'QT')
    assert.equal(digits(e, 'quote').value, '5')
    assert.equal(year(e, 'quote').checked, true)
    assert.equal(e.save().disabled, false, 'a choice is a change')
    assert.equal(e.dirty.at(-1), true)
    assert.deepEqual(lastPayload(e), { ...NOTHING, quote: kind('series', 'QT', 5, true) }, 'the server is asked about the boxes on screen')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...NOTHING, quote: kind('series', 'QT', 5, true) })
  })

  it('takes the boxes away again when "Random code" is chosen, and brings back what was typed when the series is chosen again', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'BILL')
    await e.typeDays('invoice.digits', '7')
    await toggleYear(e, 'invoice')

    await pick(e, 'invoice', 'Random code')
    await e.quiet(100)
    for (const field of ['prefix', 'digits', 'with_year']) assert.equal(hasBox(e, `invoice.${field}`), false)
    assert.deepEqual(lastPayload(e), NOTHING, 'a random code sends the standard values')

    await pick(e, 'invoice', 'Numbered series')
    await e.quiet(100)
    assert.equal(letters(e, 'invoice').value, 'BILL')
    assert.equal(digits(e, 'invoice').value, '7')
    assert.equal(year(e, 'invoice').checked, false)
    assert.deepEqual(lastPayload(e), { ...NOTHING, invoice: kind('series', 'BILL', 7, false) })
  })

  it('cannot be refused about a box that is not there: letters with a space, typed for a series and then left, do not block a random code', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'IN V')
    await e.quiet(150)
    assert.match(textOf(rowOf(letters(e, 'invoice'))), /Use 1 to 12 letters, digits or dashes, with no spaces, like INV\./)
    assert.equal(e.save().disabled, true)

    await pick(e, 'invoice', 'Random code')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Use 1 to 12 letters/, 'the sentence about a box nobody can see is gone')
    assert.doesNotMatch(textOf(panel(e)), /Fix the rules marked on the left/)
    assert.equal(e.save().disabled, false, 'going back to a random code is a change')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, NOTHING)
  })

  it('changes one kind and leaves the others', async () => {
    const e = await open(detailOf(EXAMPLE))
    await pick(e, 'quote', 'Random code')
    await e.quiet(100)
    assert.deepEqual(lastPayload(e), { ...EXAMPLE, quote: STANDARD.quote })
    assert.equal(radioOf(e, 'invoice', 'Numbered series').checked, true)
    assert.equal(radioOf(e, 'order', 'Numbered series').checked, true)
    assert.equal(radioOf(e, 'quote', 'Random code').checked, true)
  })

  it('does not call a rule changed because a choice was made again as it was', async () => {
    const e = await open()
    await pick(e, 'invoice', 'Random code')
    await pick(e, 'invoice', 'Numbered series')
    await e.quiet(100)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')
  })
})

describe('document numbers: the letters, the digits and the year', () => {
  afterEach(disposeAll)

  it('keeps the letters as they are typed and sends them in capitals', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'bill')
    assert.equal(letters(e, 'invoice').value, 'bill', 'what is typed stays as it is typed')
    assert.deepEqual(lastPayload(e), { ...NOTHING, invoice: kind('series', 'BILL', 5, true) })
    assert.match(textOf(panel(e)), /Invoices are numbered BILL\/2026-27\/00001, BILL\/2026-27\/00002/, 'the server’s sentence shows the capitals')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...NOTHING, invoice: kind('series', 'BILL', 5, true) })
  })

  it('does not call a rule changed because the letters were typed in small letters', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'inv')
    assert.equal(e.save().disabled, true, 'inv is INV')
  })

  it('keeps each number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await e.typeDays('invoice.digits', '6')
    assert.equal(digits(e, 'invoice').value, '6')
    await e.typeDays('invoice.digits', '6.5')
    assert.equal(digits(e, 'invoice').value, '6', 'half a digit is not a number of digits')
    await e.typeDays('invoice.digits', 'abc')
    assert.equal(digits(e, 'invoice').value, '6')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...NOTHING, invoice: kind('series', 'INV', 6, true) })
  })

  it('does not send an emptied digits box as empty: the box is not a choice, the number is', async () => {
    const e = await open()
    await e.typeDays('invoice.digits', '')
    await e.quiet(100)
    assert.equal(e.save().disabled, true, 'nothing changed')
    assert.deepEqual(lastPayload(e), SAVED)
  })

  it('has a switch for starting again each financial year, which says in the box’s own words what it does', async () => {
    const e = await open()
    assert.match(textOf(rowOf(year(e, 'invoice'))), /the count starts at 1 again each year/)
    await toggleYear(e, 'invoice')

    assert.equal(year(e, 'invoice').checked, false)
    assert.match(textOf(rowOf(year(e, 'invoice'))), /The number has no year, and the count never starts again\./)
    assert.doesNotMatch(textOf(rowOf(year(e, 'invoice'))), /starts at 1 again/)
    assert.match(textOf(panel(e)), /Invoices are numbered INV\/00001, INV\/00002 \.\.\. and keep counting without starting again\./)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...NOTHING, invoice: kind('series', 'INV', 5, false) })
  })

  it('puts the server’s sentence about letters another kind already starts with under the box that is wrong, and keeps Save off', async () => {
    const e = await open(detailOf(EXAMPLE))
    await typeLetters(e, 'quote', 'INV')
    await e.quiet(150)

    const message = /Invoices already start with INV\. Choose different letters for each kind of document\./
    assert.match(textOf(rowOf(letters(e, 'quote'))), message)
    assert.doesNotMatch(textOf(rowOf(letters(e, 'invoice'))), message, 'only under the box it is about')
    assert.equal(letters(e, 'quote').getAttribute('aria-invalid'), 'true')
    assert.equal(letters(e, 'invoice').getAttribute('aria-invalid'), null)
    const described = letters(e, 'quote').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, message, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeLetters(e, 'quote', 'EST')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /already start with/)
    assert.equal(e.save().disabled, false)
  })

  it('counts a kind that is still a random code as the letters it has today', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'QT')
    await e.quiet(150)
    assert.match(textOf(rowOf(letters(e, 'invoice'))), /Quotes already start with QT\. Choose different letters for each kind of document\./)
    assert.equal(letters(e, 'invoice').getAttribute('aria-invalid'), 'true')
  })

  it('puts the server’s sentence about an empty box under the letters, and about 9 digits under the digits', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', '')
    await e.quiet(150)
    assert.match(textOf(rowOf(letters(e, 'invoice'))), /Use 1 to 12 letters, digits or dashes, with no spaces, like INV\./)
    assert.equal(e.save().disabled, true)

    await typeLetters(e, 'invoice', 'INV')
    await e.typeDays('invoice.digits', '9')
    await e.quiet(150)
    assert.match(textOf(rowOf(digits(e, 'invoice'))), /Enter a whole number from 3 to 8\./)
    assert.equal(digits(e, 'invoice').getAttribute('aria-invalid'), 'true')
    assert.equal(letters(e, 'invoice').getAttribute('aria-invalid'), null)
    assert.deepEqual(lastPayload(e), { ...NOTHING, invoice: kind('series', 'INV', 9, true) }, 'a number the server will refuse is sent so it can say why')

    await e.typeDays('invoice.digits', '8')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter a whole number from 3 to 8/)
    assert.equal(e.save().disabled, false)
  })
})

describe('document numbers: the separator', () => {
  afterEach(disposeAll)

  it('is one choice for the three kinds, a slash or a dash, with the saved one chosen', async () => {
    const e = await open()
    assert.deepEqual(groups(e).slice(-1), ['Separator'])
    assert.equal(e.radio('Slash (/)').checked, true)
    assert.equal(e.radio('Dash (-)').checked, false)
    assert.match(textOf(rowOf(e.radio('Slash (/)'))), /^Between the parts/)
    assert.match(textOf(rowOf(e.radio('Slash (/)'))), /Goes between the parts of a number, like INV\/2026-27\/00042 or INV-2026-27-00042\. Only a numbered series uses it\. It is the same for invoices, quotes and sales orders\./)
    assert.equal(e.k.all('input[name$="separator-choice"]').length, 2, 'two choices, one group')
  })

  it('changes every sentence and every next number, because it is the same for the three kinds', async () => {
    const e = await open(detailOf(EXAMPLE))
    await e.choosing('Dash (-)')
    await e.quiet(150)

    const text = textOf(panel(e))
    assert.match(text, /Invoices are numbered INV-2026-27-00001, INV-2026-27-00002/)
    assert.match(text, /Quotes are numbered QT-2026-27-00001, QT-2026-27-00002/)
    assert.match(text, /Sales orders are numbered SO-2026-27-00001, SO-2026-27-00002/)
    assert.match(text, /Next invoice number: INV-2026-27-00042/)
    assert.match(text, /Next sales order number: SO-2026-27-00007/)
    assert.equal(lastPayload(e).separator, '-')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...EXAMPLE, separator: '-' })
  })

  it('is changed on its own and nothing else with it', async () => {
    const e = await open()
    await e.choosing('Dash (-)')
    await e.quiet(100)
    assert.deepEqual(lastPayload(e), { ...SAVED, separator: '-' })
    await e.choosing('Slash (/)')
    await e.quiet(100)
    assert.equal(e.save().disabled, true, 'back where it was')
  })

  it('puts a refusal about the separator under it and puts the cursor on the choice', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ separator: 'Choose a slash (/) or a dash (-).' }) } } })
    await e.choosing('Dash (-)')
    await e.quiet(100)
    await e.press('Save')
    assert.match(textOf(rowOf(e.radio('Dash (-)'))), /Choose a slash \(\/\) or a dash \(-\)\./)
    assert.ok(e.doc().activeElement === e.radio('Dash (-)'), 'focus is on the choice the server named')
  })
})

describe('document numbers: starting from an example', () => {
  afterEach(disposeAll)

  it('offers the server’s example as a button, with the server’s words under it', async () => {
    const e = await open(detailOf(null))
    const button = exampleButton(e)
    assert.ok(button, 'the button is there')
    assert.equal(textOf(button), 'Start from an example: Numbered series')
    assert.match(e.text(), /Example: invoices start with INV, quotes with QT and sales orders with SO, then the financial year and a number of 5 digits, with a slash between them\./)
    assert.match(e.text(), /This is an example\. You can change everything in it before you save\./)
    const described = button.getAttribute('aria-describedby')!
    assert.match(textOf(e.k.one(`[id="${described}"]`)), /^Example: invoices start with INV/, 'the words are read with the button')
  })

  it('fills the boxes with the example, saves nothing, and can be saved exactly as the server offered it', async () => {
    const e = await open(detailOf(null))
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    await e.press('Start from an example: Numbered series')
    await e.quiet(100)

    for (const one of KINDS) {
      assert.equal(radioOf(e, one, 'Numbered series').checked, true, NAMES[one].label)
      assert.equal(letters(e, one).value, STANDARD_LETTERS[one])
      assert.equal(digits(e, one).value, '5')
      assert.equal(year(e, one).checked, true)
    }
    assert.equal(e.radio('Slash (/)').checked, true)
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(e.save().disabled, false, 'an example is a change')
    assert.equal(e.dirty.at(-1), true)
    assert.deepEqual(lastPayload(e), EXAMPLE, 'the server is asked about the boxes on screen')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, EXAMPLE)
    assert.deepEqual(sentChange(e).payload, PRESETS[0].rules, 'what the server offered is what is saved')
  })

  it('replaces what is there, also when something is saved', async () => {
    const saved: Rule = { separator: '-', invoice: kind('series', 'BILL', 6, false), quote: kind('series', 'EST', 4, true), order: STANDARD.order }
    const e = await open(detailOf(saved))
    await e.press('Start from an example: Numbered series')
    await e.quiet(100)
    assert.deepEqual(lastPayload(e), EXAMPLE)
    assert.deepEqual([letters(e, 'invoice').value, digits(e, 'invoice').value, year(e, 'invoice').checked, e.radio('Slash (/)').checked], ['INV', '5', true, true])
  })

  it('does nothing the second time it is pressed', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Numbered series')
    await e.press('Start from an example: Numbered series')
    await e.quiet(100)
    assert.deepEqual(lastPayload(e), EXAMPLE)
    assert.equal(saves(e).length, 0)
  })

  it('puts the example in the sentences and the next numbers at once', async () => {
    const e = await open(detailOf(null))
    assert.match(textOf(panel(e)), /Invoices get a random code\./)
    assert.doesNotMatch(textOf(panel(e)), /Next invoice number/, 'nothing is numbered yet, so there is no next number')
    await e.press('Start from an example: Numbered series')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Invoices are numbered INV\/2026-27\/00001, INV\/2026-27\/00002 \.\.\. and start again each financial year\./)
    assert.match(textOf(panel(e)), /Next invoice number: INV\/2026-27\/00042/)
  })

  it('goes back to the empty form when the change is cancelled, with its note and its example', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Numbered series')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'the example is a choice')
    await e.press('Cancel')
    await e.quiet(100)
    for (const one of KINDS) assert.equal(radioOf(e, one, 'Random code').checked, true)
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(exampleButton(e), 'the example is there to start from again')
    assert.equal(e.save().disabled, true)
  })

  it('is not offered when the server lists no example, and not to someone who may only look', async () => {
    const none = await open(detailOf(null, { presets: [] }))
    assert.ok(exampleButton(none) === null, 'no example, no button')
    assert.doesNotMatch(none.text(), /This is an example/)
    await disposeAll()

    const looking = await open(detailOf(null, { can_edit: false }))
    assert.ok(exampleButton(looking) === null, 'nothing to choose with')
    assert.doesNotMatch(looking.text(), /This is an example/)
    assert.match(looking.text(), /Nothing is saved yet/)
  })

  it('is a button of its own for each example the server lists, and an example that sets only some things leaves the rest', async () => {
    const more: PolicyPreset[] = [...PRESETS, { key: 'dashes', label: 'Dashes', hint: 'Example: a dash between the parts.', rules: { separator: '-' } }]
    const e = await open(detailOf(null, { presets: more }))
    assert.ok(e.named('Start from an example: Dashes'), 'a second button')
    await e.press('Start from an example: Dashes')
    await e.quiet(100)
    assert.equal(e.radio('Dash (-)').checked, true)
    for (const one of KINDS) assert.equal(radioOf(e, one, 'Random code').checked, true, 'an example that sets no kind leaves the kinds as they are')
  })
})

describe('document numbers: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s three sentences and the next number of each kind that is a series, with the financial year', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Invoices are numbered INV\/2026-27\/00001, INV\/2026-27\/00002 \.\.\. and start again each financial year\./)
    assert.match(text, /Quotes get a random code\./)
    assert.match(text, /Sales orders get a random code\./)
    assert.match(text, /Next invoice number: INV\/2026-27\/00042/)
    assert.match(text, /This financial year is 2026-27\./)
    assert.doesNotMatch(text, /Next quote number|Next sales order number/, 'a random code has no next number')
    assert.equal(panel(e).querySelectorAll('li').length, 3 + 1, 'three sentences and one next number')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual(lastPayload(e), SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'the numbering is the organisation’s: no one is named')
  })

  it('says the next number of all three when all three are a series', async () => {
    const e = await open(detailOf(EXAMPLE))
    const text = textOf(panel(e))
    assert.match(text, /Next invoice number: INV\/2026-27\/00042/)
    assert.match(text, /Next quote number: QT\/2026-27\/00001/)
    assert.match(text, /Next sales order number: SO\/2026-27\/00007/)
    assert.equal(panel(e).querySelectorAll('li').length, 3 + 3)
  })

  it('says nothing about a next number or a financial year when every kind is a random code, so nothing is promised', async () => {
    const e = await open(detailOf(NOTHING))
    const text = textOf(panel(e))
    assert.match(text, /Invoices get a random code\./)
    assert.doesNotMatch(text, /Next .* number|financial year is/)
    assert.equal(panel(e).querySelectorAll('li').length, 3, 'the three sentences and nothing more')
  })

  it('follows a change a moment after it is typed, and each time moves to what the server says', async () => {
    const e = await open()
    await e.typeDays('invoice.digits', '7')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Next invoice number: INV\/2026-27\/0000042/)

    await typeLetters(e, 'invoice', 'bill')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Next invoice number: BILL\/2026-27\/0000042/)
    assert.doesNotMatch(textOf(panel(e)), /Next invoice number: INV/)

    await toggleYear(e, 'invoice')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Next invoice number: BILL\/0000042/)
    assert.match(textOf(panel(e)), /Invoices are numbered BILL\/0000001, BILL\/0000002 \.\.\. and keep counting without starting again\./)
  })

  it('takes a kind out of the next numbers when it goes back to a random code', async () => {
    const e = await open(detailOf(EXAMPLE))
    await pick(e, 'quote', 'Random code')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /Quotes get a random code\./)
    assert.doesNotMatch(text, /Next quote number/)
    assert.match(text, /Next invoice number/)
  })

  it('never writes a number itself: what the server sent is shown as it was sent, and so is the year', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, fy: '2027', next: { invoice: 'SERVER-ONLY/2027/9', quote: null, order: null } }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /Next invoice number: SERVER-ONLY\/2027\/9/)
    assert.match(text, /This financial year is 2027\./)
    assert.doesNotMatch(text, /Next invoice number: INV/)
  })

  it('shows nothing for a series the server gave no number for, and the sentences alone when it sent no numbers at all', async () => {
    const none = await open(detailOf(EXAMPLE), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, next: { invoice: null, quote: null, order: null } } } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(none)), /Invoices are numbered INV\/2026-27\/00001/)
    assert.doesNotMatch(textOf(panel(none)), /Next .* number|financial year is/, 'no number is made up')
    await disposeAll()

    const bare = await open(detailOf(EXAMPLE), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.next
          delete person.fy

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(bare)), /Quotes are numbered QT\/2026-27\/00001/)
    assert.doesNotMatch(textOf(panel(bare)), /Next .* number|financial year is/)
  })

  it('offers no "Show for": the numbering is the organisation’s, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    const buttons = Array.from(dialog(e)!.querySelectorAll('button')).map(textOf)
    assert.ok(buttons.includes('Use this again'), 'and a change can still be brought back')
  })

  it('shows one line on a phone until the panel is opened, and then the next number', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Invoices are numbered INV\/2026-27\/00001/)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /Next invoice number: INV\/2026-27\/00042/)
  })
})

describe('document numbers: a refused save', () => {
  afterEach(disposeAll)

  it('puts the sentence about the one-time update under the choice that asked for a series, lists it above the form, and puts the cursor there', async () => {
    const e = await open(detailOf(NOTHING), { handlers: { saveChange: () => { throw refusal({ 'invoice.mode': UPDATE_SENTENCE }) } } })
    await pick(e, 'invoice', 'Numbered series')
    await e.quiet(100)
    await typeLetters(e, 'invoice', 'BILL')
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { ...NOTHING, invoice: kind('series', 'BILL', 5, true) }, 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(radioOf(e, 'invoice', 'Numbered series'))), /This needs a one-time update of the database first, and it has not been made on this system yet\. Ask the person who looks after the system\./)
    assert.doesNotMatch(textOf(group(e, 'quote')), /one-time update/, 'only next to the kind that asked')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved/)
    assert.match(textOf(e.k.one('[role="alert"]')), /one-time update of the database/)
    assert.ok(e.doc().activeElement === radioOf(e, 'invoice', 'Numbered series'), 'focus is on the choice the server named')
    assert.equal(letters(e, 'invoice').value, 'BILL', 'what was typed is kept')

    // going back to a random code takes the reason away, and that can be saved
    await pick(e, 'invoice', 'Random code')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /one-time update/)
  })

  it('puts the sentence under each kind that asked, and the cursor in the first', async () => {
    const e = await open(detailOf(NOTHING), { handlers: { saveChange: () => { throw refusal({ 'invoice.mode': UPDATE_SENTENCE, 'order.mode': UPDATE_SENTENCE }) } } })
    await pick(e, 'invoice', 'Numbered series')
    await pick(e, 'order', 'Numbered series')
    await e.quiet(100)
    await e.press('Save')
    assert.match(textOf(group(e, 'invoice')), /one-time update/)
    assert.match(textOf(group(e, 'order')), /one-time update/)
    assert.ok(e.doc().activeElement === radioOf(e, 'invoice', 'Numbered series'))
  })

  it('puts a refused box under its own box and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(EXAMPLE), {
      handlers: { saveChange: () => { throw refusal({ 'quote.digits': 'Enter a whole number from 3 to 8.', 'order.prefix': 'Quotes already start with SO. Choose different letters for each kind of document.' }) } },
    })
    await e.typeDays('invoice.digits', '6')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(digits(e, 'quote'))), /Enter a whole number from 3 to 8\./)
    assert.match(textOf(rowOf(letters(e, 'order'))), /Quotes already start with SO\./)
    assert.equal(digits(e, 'quote').getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === digits(e, 'quote'), 'focus is on the first box the server named')
    assert.equal(digits(e, 'invoice').value, '6', 'what was typed is kept')
  })
})

describe('document numbers: saving', () => {
  afterEach(disposeAll)

  it('saves the separator and the four settings of every kind as the area’s own rule, from today, and says so', async () => {
    const e = await open()
    await pick(e, 'quote', 'Numbered series')
    await typeLetters(e, 'quote', 'EST')
    await e.typeDays('quote.digits', '4')
    await toggleYear(e, 'quote')
    await e.choosing('Dash (-)')
    await e.quiet(100)
    await e.press('Save')

    const expected: Rule = { separator: '-', invoice: kind('series', 'INV', 5, true), quote: kind('series', 'EST', 4, false), order: STANDARD.order }
    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: expected, effective_from: TODAY })
    assert.deepEqual(Object.keys(sentChange(e).payload as object), ['separator', 'invoice', 'quote', 'order'], 'every key, in the order of the contract')
    for (const one of KINDS) assert.deepEqual(Object.keys((sentChange(e).payload as Rule)[one]), ['mode', 'prefix', 'digits', 'with_year'])
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(letters(e, 'quote').value, 'EST', 'the form does not flip back to the old rule')
    assert.equal(e.radio('Dash (-)').checked, true)
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('invoice.digits', '7')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Documents already made keep their numbers\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent|Messages already sent/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('invoice.digits', '7')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Documents already made keep their numbers\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('starts with every kind a random code and says what that means, with no series put in for the person', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, every invoice, quote and sales order gets a random code, as it does now\./)
    for (const one of KINDS) assert.equal(radioOf(e, one, 'Random code').checked, true, 'the example is an example, not a default')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)
    assert.ok(e.named('Use these values') === null, 'there is no "Use these values": the example is the one-click start')
  })

  it('asks the server what the starting form does, so a first-time screen has its sentences', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual(lastPayload(e), NOTHING)
    assert.match(textOf(panel(e)), /Invoices get a random code\./)
    assert.match(textOf(panel(e)), /Quotes get a random code\./)
    assert.match(textOf(panel(e)), /Sales orders get a random code\./)
  })

  it('lets an organisation keep the random codes as its own choice: choosing one is a change, and is saved as every kind a random code', async () => {
    const e = await open(detailOf(null))
    await pick(e, 'invoice', 'Numbered series')
    await pick(e, 'invoice', 'Random code')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, NOTHING)
  })

  it('takes the note away as soon as a person chooses something, and lets the first rule be saved', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today', 'a first rule starts today')
    await pick(e, 'order', 'Numbered series')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...NOTHING, order: kind('series', 'SO', 5, true) })
  })

  it('does not call a rule changed because it was typed in again as it was', async () => {
    const e = await open()
    await typeLetters(e, 'invoice', 'BILL')
    await typeLetters(e, 'invoice', 'INV')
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
    const earlier: Rule = { separator: '-', invoice: kind('series', 'BILL', 6, false), quote: STANDARD.quote, order: kind('series', 'ORD', 4, true) }
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, earlier, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual([letters(e, 'invoice').value, digits(e, 'invoice').value, year(e, 'invoice').checked, letters(e, 'order').value, digits(e, 'order').value, e.radio('Dash (-)').checked], ['BILL', '6', false, 'ORD', '4', true])
    assert.equal(radioOf(e, 'quote', 'Random code').checked, true)
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('document numbers: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Sales & Marketing area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'crm', title: 'Document numbers', purpose: 'How invoices, quotes and sales orders are numbered.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Sales & Marketing'), `chips: ${chips.join(', ')}`)

    await e.press('Sales & Marketing')
    assert.match(e.text(), /Document numbers/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Document numbers')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('document numbers: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|\b(?:invoice|quote|order)\.(?:mode|prefix|digits|with_year)\b|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(NOTHING)), 'random codes everywhere')
    await disposeAll()
    check(await open(detailOf(EXAMPLE)), 'a series everywhere')
    await disposeAll()
    check(await open(detailOf(EXAMPLE, { can_edit: false })), 'only looking')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const started = await open(detailOf(null))
    await started.press('Start from an example: Numbered series')
    await started.quiet(150)
    check(started, 'after the example')
    await disposeAll()

    const refused = await open(detailOf(NOTHING), { handlers: { saveChange: () => { throw refusal({ 'invoice.mode': UPDATE_SENTENCE }) } } })
    await pick(refused, 'invoice', 'Numbered series')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const wrong = await open(detailOf(EXAMPLE))
    await typeLetters(wrong, 'quote', 'INV')
    await wrong.quiet(150)
    check(wrong, 'letters another kind has')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  /** What a screen reader gives a control: its label, what it is labelled by, or the label around it. */
  function nameOf(element: Element, doc: Document): string {
    const label = element.getAttribute('aria-label')
    if (label) return label

    const by = element.getAttribute('aria-labelledby')
    if (by) return by.split(' ').map((id) => textOf(doc.getElementById(id))).join(' ').trim()

    return textOf(element.closest('label') ?? element)
  }

  it('names every control, and gives the boxes, the switches and the groups of choices a name of their own', async () => {
    const e = await open(detailOf(EXAMPLE))
    const doc = e.doc() as Document

    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      assert.ok(nameOf(control, doc).trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }

    const names = (selector: string) => (Array.from(doc.body.querySelectorAll(selector)) as HTMLElement[]).map((control) => nameOf(control, doc))
    const expected: Array<[string, number]> = [['input[type="text"]', 6], ['input[role="switch"]', 3], ['fieldset[aria-labelledby]', 4]]
    for (const [selector, count] of expected) {
      const found = names(selector)
      assert.equal(found.length, count, `${selector}: how many there are`)
      assert.equal(new Set(found).size, found.length, `${selector}: no two have the same name (${found.join(' | ')})`)
    }

    // the visible words of a row are in the name of its switch and its choice
    assert.deepEqual(names('input[role="switch"]'), ['Invoices Start again each financial year', 'Quotes Start again each financial year', 'Sales orders Start again each financial year'])
    assert.deepEqual(names('fieldset[aria-labelledby]'), ['Invoices Numbering', 'Quotes Numbering', 'Sales orders Numbering', 'Separator Between the parts'])
  })

  it('has no control that sends anything or switches anything on: it only sets how documents are numbered', async () => {
    const e = await open(detailOf(EXAMPLE))
    const controls = Array.from(e.doc().body.querySelectorAll('button, a, [role="switch"], [role="menuitem"], input[type="checkbox"]')) as HTMLElement[]
    assert.ok(controls.length > 3, 'there are controls to look at')
    for (const control of controls) {
      const name = control.getAttribute('aria-label') ?? textOf(control)
      assert.doesNotMatch(name, /\bsend\b|\bturn on\b|\benable\b/i, `"${name}" would send or switch something on`)
    }
    assert.doesNotMatch(readableParts(e.doc().body).join(' '), /\bsend\b|\bsent\b|\bemail\b|\bmessage/i, 'nothing on the screen talks of sending')
    assert.equal(e.fake.callsTo('turnOn').length, 0)
    assert.equal(e.fake.callsTo('getLivePreview').length, 0, 'this area has no on / off, so nothing asks what turning it on would do')
  })

  it('draws no decoration of its own and no colour of its own', async () => {
    const e = await open(detailOf(EXAMPLE))
    const classes = Array.from(e.root().querySelectorAll('[class]')).map((element) => element.getAttribute('class') ?? '').join(' ')
    assert.doesNotMatch(classes, /uppercase|tracking-|gradient|blur-|shadow-\[|animate-pulse/)
  })
})
