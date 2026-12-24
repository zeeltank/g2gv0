import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DIGITS_BOUNDS,
  DOCUMENT_NUMBERS_KEY,
  KINDS,
  KIND_NAMES,
  PREFIX_MAX,
  SEPARATORS,
  SEPARATOR_PATH,
  STANDARD_DIGITS,
  STANDARD_PREFIX,
  STANDARD_SEPARATOR,
  anyListed,
  applyPreset,
  boundsOf,
  capitals,
  cleanDraft,
  digitsPath,
  listedSettings,
  modePath,
  prefixPath,
  readDraft,
  readPreview,
  sameDraft,
  showsNext,
  standardsOf,
  withDigits,
  withMode,
  withPrefix,
  withSeparator,
  withYear,
  yearPath,
} from './document-numbers'
import type { AreaSetting, PolicyPreset, PreviewResult } from '@/types/master-setup'

/**
 * "Document numbers" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the server's example is applied, and how the server's
 * next numbers are read. The settings are shaped as the area lists them (`invoice.mode`, `invoice.prefix`, `invoice.digits`, `invoice.with_year` for each of the three kinds, and
 * `separator`).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const PREFIXES = { invoice: 'INV', quote: 'QT', order: 'SO' } as const

const SETTINGS: AreaSetting[] = [
  ...KINDS.flatMap((kind) => [
    setting(`${kind}.mode`, { type: 'choice', default: 'random', options: [{ value: 'random', label: 'Random code' }, { value: 'series', label: 'Numbered series' }] }),
    setting(`${kind}.prefix`, { type: 'text', unit: 'characters', min: 1, max: 12, default: PREFIXES[kind] }),
    setting(`${kind}.digits`, { type: 'whole', unit: 'digits', min: 3, max: 8, default: 5 }),
    setting(`${kind}.with_year`, { type: 'flag', default: true }),
  ]),
  setting('separator', { type: 'choice', default: '/', options: [{ value: '/', label: 'Slash (/)' }, { value: '-', label: 'Dash (-)' }] }),
]

type Mode = 'random' | 'series'

/** One kind as the server stores it: all four fields, in this order. */
const kind = (mode: Mode, prefix: string, digits: number, withYearOn: boolean) => ({ mode, prefix, digits, with_year: withYearOn })

const NOTHING = { separator: '/', invoice: kind('random', 'INV', 5, true), quote: kind('random', 'QT', 5, true), order: kind('random', 'SO', 5, true) }
const EXAMPLE = { separator: '/', invoice: kind('series', 'INV', 5, true), quote: kind('series', 'QT', 5, true), order: kind('series', 'SO', 5, true) }
const SAVED = { separator: '-', invoice: kind('series', 'BILL', 6, false), quote: kind('random', 'QT', 5, true), order: kind('series', 'SO', 5, true) }

/** The server's own example, as the area sends it: the complete rule. */
const PRESET: PolicyPreset = {
  key: 'numbered_series',
  label: 'Numbered series',
  hint: 'Example: invoices start with INV, quotes with QT and sales orders with SO, then the financial year and a number of 5 digits, with a slash between them.',
  rules: EXAMPLE,
}

const without = (...prefixes: string[]) => SETTINGS.filter((entry) => !prefixes.some((prefix) => entry.key.startsWith(prefix)))

const ALL = { mode: true, prefix: true, digits: true, year: true }
const NONE = { mode: false, prefix: false, digits: false, year: false }

describe('the area', () => {
  it('is the one the server names, with the three kinds in the order the screen shows them and the paths it uses for its sentences', () => {
    assert.equal(DOCUMENT_NUMBERS_KEY, 'crm.document_numbers')
    assert.deepEqual([...KINDS], ['invoice', 'quote', 'order'])
    assert.deepEqual(KINDS.map((one) => modePath(one)), ['invoice.mode', 'quote.mode', 'order.mode'])
    assert.deepEqual([prefixPath('quote'), digitsPath('order'), yearPath('invoice'), SEPARATOR_PATH], ['quote.prefix', 'order.digits', 'invoice.with_year', 'separator'])
  })

  it('names the kinds in the server’s own words: a group name and a word for a sentence', () => {
    assert.deepEqual(KINDS.map((one) => KIND_NAMES[one].plural), ['Invoices', 'Quotes', 'Sales orders'])
    assert.deepEqual(KINDS.map((one) => KIND_NAMES[one].noun), ['invoice', 'quote', 'sales order'])
  })

  it('starts the hints from what the server takes: up to 12 letters, 3 to 8 digits, a slash or a dash, and the letters of today’s codes', () => {
    assert.equal(PREFIX_MAX, 12)
    assert.deepEqual({ ...DIGITS_BOUNDS }, { min: 3, max: 8 })
    assert.deepEqual([...SEPARATORS], ['/', '-'])
    assert.deepEqual({ ...STANDARD_PREFIX }, PREFIXES)
    assert.equal(STANDARD_DIGITS, 5)
    assert.equal(STANDARD_SEPARATOR, '/')
  })
})

describe('reading a rule', () => {
  it('starts a new rule with every kind a random code, marked as not chosen yet: today’s behaviour, not the example', () => {
    const start = { mode: 'random', prefix: 'INV', digits: 5, withYear: true }
    const kinds = { invoice: start, quote: { ...start, prefix: 'QT' }, order: { ...start, prefix: 'SO' } }

    assert.deepEqual(readDraft(null, SETTINGS), {
      kinds,
      separator: '/',
      fromDefaults: true,
      listed: { separator: true, kinds: { invoice: ALL, quote: ALL, order: ALL } },
      standard: { separator: '/', kinds },
      bounds: { prefixMax: 12, digits: { min: 3, max: 8 } },
    })
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft(SAVED, SETTINGS)
    assert.equal(draft.separator, '-')
    assert.deepEqual(draft.kinds.invoice, { mode: 'series', prefix: 'BILL', digits: 6, withYear: false })
    assert.deepEqual(draft.kinds.quote, { mode: 'random', prefix: 'QT', digits: 5, withYear: true })
    assert.deepEqual(draft.kinds.order, { mode: 'series', prefix: 'SO', digits: 5, withYear: true })
    assert.equal(draft.fromDefaults, false, 'a saved rule is a choice')
  })

  it('reads a rule that was saved as random codes as a choice, not as a starting form', () => {
    const draft = readDraft(NOTHING, SETTINGS)
    assert.deepEqual(KINDS.map((one) => draft.kinds[one].mode), ['random', 'random', 'random'])
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a kind that is missing, or is not a group of settings, as a random code', () => {
    const draft = readDraft({ separator: '-', invoice: kind('series', 'BILL', 6, false) }, SETTINGS)
    assert.deepEqual(draft.kinds.quote, { mode: 'random', prefix: 'QT', digits: 5, withYear: true })
    assert.deepEqual(draft.kinds.order, { mode: 'random', prefix: 'SO', digits: 5, withYear: true })

    for (const bad of ['series', 7, true, null, ['series']]) {
      const read = readDraft({ separator: '/', invoice: bad }, SETTINGS)
      assert.deepEqual(read.kinds.invoice, { mode: 'random', prefix: 'INV', digits: 5, withYear: true }, JSON.stringify(bad))
    }
  })

  it('reads values sent as text, and takes what it cannot read as the standard', () => {
    const odd = readDraft({ separator: '.', invoice: { mode: ' SERIES ', prefix: '  ', digits: '6', with_year: 'yes' }, quote: { mode: 'weird', prefix: 7, digits: 2.5, with_year: 1 }, order: { digits: -3 } }, SETTINGS)

    assert.equal(odd.separator, '/', 'a separator that is neither a slash nor a dash is the standard')
    assert.deepEqual(odd.kinds.invoice, { mode: 'series', prefix: 'INV', digits: 6, withYear: true }, 'capitals and spaces are forgiven; an empty prefix is the standard; "yes" is not a yes or no')
    assert.deepEqual(odd.kinds.quote, { mode: 'random', prefix: 'QT', digits: 5, withYear: true })
    assert.deepEqual(odd.kinds.order, { mode: 'random', prefix: 'SO', digits: 5, withYear: true })

    for (const bad of [true, false, 'many', '', [5], { n: 5 }, Number.NaN, undefined]) {
      assert.equal(readDraft({ invoice: { digits: bad } }, SETTINGS).kinds.invoice.digits, 5, JSON.stringify(bad))
    }
  })

  it('shows a stored 0 digits as 0, so the server’s sentence about it can be read when it is saved again', () => {
    assert.equal(readDraft({ invoice: { mode: 'series', digits: 0 } }, SETTINGS).kinds.invoice.digits, 0)
    assert.equal(readDraft({ invoice: { mode: 'series', digits: '12' } }, SETTINGS).kinds.invoice.digits, 12)
  })

  it('starts from the server’s own defaults when it gives them, and from the owner’s when it does not', () => {
    const custom = [
      setting('invoice.mode'),
      setting('invoice.prefix', { default: 'BILL', max: 8 }),
      setting('invoice.digits', { default: 6, min: 4, max: 7 }),
      setting('invoice.with_year', { default: false }),
      setting('separator', { default: '-' }),
    ]
    const draft = readDraft(null, custom)
    assert.deepEqual(draft.kinds.invoice, { mode: 'random', prefix: 'BILL', digits: 6, withYear: false })
    assert.equal(draft.separator, '-')
    assert.deepEqual(draft.kinds.quote, { mode: 'random', prefix: 'QT', digits: 5, withYear: true }, 'a kind the server does not describe starts from the standard')
    assert.deepEqual(standardsOf([]), { separator: '/', kinds: readDraft(null, []).standard.kinds })
    assert.equal(standardsOf([setting('separator', { default: '.' })]).separator, '/', 'a default that is not a separator is not taken')
    assert.equal(standardsOf([setting('separator', { default: '-' })]).separator, '-')
  })

  it('knows which of the settings the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { separator: true, kinds: { invoice: ALL, quote: ALL, order: ALL } })
    assert.deepEqual(listedSettings([]), { separator: false, kinds: { invoice: NONE, quote: NONE, order: NONE } })
    assert.deepEqual(listedSettings([setting('separator')]), { separator: true, kinds: { invoice: NONE, quote: NONE, order: NONE } })
    assert.deepEqual(listedSettings([setting('quote.mode'), setting('quote.digits')]).kinds.quote, { mode: true, prefix: false, digits: true, year: false })
    assert.deepEqual(listedSettings([setting('something_else'), setting('invoices.mode')]), { separator: false, kinds: { invoice: NONE, quote: NONE, order: NONE } })
  })

  it('knows when there is nothing to draw: a kind needs its choice of how it is numbered', () => {
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(anyListed(listedSettings([setting('quote.prefix'), setting('quote.digits'), setting('quote.with_year')])), false, 'letters without the choice that makes them matter are nothing')
    assert.equal(anyListed(listedSettings([setting('separator')])), true)
    assert.equal(anyListed(listedSettings([setting('order.mode')])), true)
    assert.equal(anyListed(listedSettings(SETTINGS)), true)
  })

  it('takes the most letters and the digits from the server when it says them, and 12 and 3 to 8 when it does not', () => {
    assert.deepEqual(boundsOf(SETTINGS), { prefixMax: 12, digits: { min: 3, max: 8 } })
    assert.deepEqual(boundsOf([setting('invoice.prefix', { max: 8 }), setting('quote.prefix', { max: 10 }), setting('invoice.digits', { min: 4, max: 7 }), setting('quote.digits', { min: 3, max: 6 })]), { prefixMax: 8, digits: { min: 4, max: 6 } })
    assert.deepEqual(boundsOf([setting('invoice.prefix'), setting('invoice.digits')]), { prefixMax: 12, digits: { min: 3, max: 8 } })
    assert.deepEqual(boundsOf([setting('invoice.digits', { min: 9, max: 2 })]).digits, { min: 3, max: 8 }, 'a range that makes no sense is not taken')
    assert.deepEqual(boundsOf([setting('invoice.digits', { min: 0, max: 9 })]).digits, { min: 3, max: 9 }, 'a lowest of 0 is not a limit')
    assert.equal(boundsOf([setting('invoice.prefix', { max: 0 })]).prefixMax, 12)
    assert.deepEqual(boundsOf([]), { prefixMax: 12, digits: { min: 3, max: 8 } })
  })
})

describe('what is sent', () => {
  it('is the separator and the four settings of each kind, in the order of the form', () => {
    const sent = cleanDraft(readDraft(SAVED, SETTINGS))
    assert.deepEqual(sent, SAVED)
    assert.deepEqual(Object.keys(sent), ['separator', 'invoice', 'quote', 'order'])
    assert.deepEqual(Object.keys(sent.invoice as object), ['mode', 'prefix', 'digits', 'with_year'])
  })

  it('sends the starting form as random codes with the standard values, which is what every organisation already gets', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), NOTHING)
  })

  it('sends the server’s example exactly as the server offers it', () => {
    assert.deepEqual(cleanDraft(applyPreset(readDraft(null, SETTINGS), PRESET)), EXAMPLE)
  })

  it('sends the standard values for a kind that is a random code, not what was typed in boxes that are not drawn', () => {
    const typed = withDigits(withPrefix(readDraft(null, SETTINGS), 'invoice', 'A B'), 'invoice', 9)
    assert.equal(typed.kinds.invoice.prefix, 'A B', 'what was typed is kept in the form')
    assert.deepEqual(cleanDraft(typed).invoice, kind('random', 'INV', 5, true), 'a refusal about a box nobody can see is not possible')

    const off = withYear(typed, 'invoice', false)
    assert.deepEqual(cleanDraft(off).invoice, kind('random', 'INV', 5, true))
  })

  it('sends what was typed once the kind is a numbered series, so what was typed comes back when the person chooses it again', () => {
    const typed = withDigits(withPrefix(readDraft(null, SETTINGS), 'invoice', 'A B'), 'invoice', 9)
    assert.deepEqual(cleanDraft(withMode(typed, 'invoice', 'series')).invoice, kind('series', 'A B', 9, true), 'sent so the server can say what is wrong')
    assert.deepEqual(cleanDraft(withMode(withMode(typed, 'invoice', 'series'), 'invoice', 'random')).invoice, kind('random', 'INV', 5, true))
  })

  it('writes the letters as the server does: spaces at the ends cut and small letters as capitals', () => {
    const series = withMode(readDraft(null, SETTINGS), 'invoice', 'series')
    assert.equal((cleanDraft(withPrefix(series, 'invoice', ' bill-2 ')).invoice as { prefix: string }).prefix, 'BILL-2')
    assert.equal((cleanDraft(withPrefix(series, 'invoice', 'Bill')).invoice as { prefix: string }).prefix, 'BILL')
    assert.equal(capitals('inv-2a'), 'INV-2A')
    assert.equal(capitals('INV-2A'), 'INV-2A')
    assert.equal(capitals('é-ß'), 'é-ß', 'nothing but the letters a to z is changed')
    assert.equal(capitals(''), '')
  })

  it('does not decide what is allowed: letters and digits the server will refuse are sent so it can say why', () => {
    const series = withMode(readDraft(null, SETTINGS), 'quote', 'series')
    assert.equal((cleanDraft(withPrefix(series, 'quote', '')).quote as { prefix: string }).prefix, '', 'an empty box is sent empty')
    assert.equal((cleanDraft(withPrefix(series, 'quote', 'IN V')).quote as { prefix: string }).prefix, 'IN V')
    assert.equal((cleanDraft(withPrefix(series, 'quote', 'ABCDEFGHIJKLMNOP')).quote as { prefix: string }).prefix, 'ABCDEFGHIJKLMNOP')
    assert.equal((cleanDraft(withDigits(series, 'quote', 9)).quote as { digits: number }).digits, 9)
    assert.equal((cleanDraft(withDigits(series, 'quote', 2)).quote as { digits: number }).digits, 2)
    assert.equal((cleanDraft(withDigits(series, 'quote', 0)).quote as { digits: number }).digits, 0)
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft(EXAMPLE, [])), {})
    assert.deepEqual(cleanDraft(readDraft(EXAMPLE, [setting('separator')])), { separator: '/' })
    assert.deepEqual(Object.keys(cleanDraft(readDraft(EXAMPLE, without('quote.')))), ['separator', 'invoice', 'order'])
    assert.deepEqual(cleanDraft(readDraft(EXAMPLE, [setting('invoice.mode'), setting('invoice.digits')])), { invoice: { mode: 'series', digits: 5 } })
    assert.deepEqual(cleanDraft(readDraft(EXAMPLE, without('order.with_year'))).order, { mode: 'series', prefix: 'SO', digits: 5 })
    assert.deepEqual(cleanDraft(readDraft(EXAMPLE, [setting('quote.prefix'), setting('quote.digits')])), {}, 'letters without the choice that makes them matter are not sent')
  })
})

describe('what counts as a change', () => {
  const saved = readDraft(EXAMPLE, SETTINGS)

  it('is a different choice, letters, digits, year or separator, and not the same thing typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withPrefix(saved, 'invoice', 'INV')), true)
    assert.equal(sameDraft(saved, withDigits(saved, 'quote', 5)), true)
    assert.equal(sameDraft(saved, withYear(saved, 'order', true)), true)
    assert.equal(sameDraft(saved, withMode(saved, 'order', 'series')), true)
    assert.equal(sameDraft(saved, withSeparator(saved, '/')), true)

    assert.equal(sameDraft(saved, withPrefix(saved, 'invoice', 'BILL')), false)
    assert.equal(sameDraft(saved, withDigits(saved, 'quote', 6)), false)
    assert.equal(sameDraft(saved, withYear(saved, 'order', false)), false)
    assert.equal(sameDraft(saved, withMode(saved, 'order', 'random')), false)
    assert.equal(sameDraft(saved, withSeparator(saved, '-')), false)
  })

  it('does not call a rule changed because the letters were typed in small letters or with a space', () => {
    assert.equal(sameDraft(saved, withPrefix(saved, 'invoice', 'inv')), true)
    assert.equal(sameDraft(saved, withPrefix(saved, 'invoice', ' INV ')), true)
  })

  it('does not call a rule changed because of boxes that are not drawn: a random kind has nothing but its choice to change', () => {
    const random = readDraft(NOTHING, SETTINGS)
    assert.equal(sameDraft(random, withPrefix(random, 'invoice', 'XYZ')), true)
    assert.equal(sameDraft(random, withDigits(random, 'quote', 8)), true)
    assert.equal(sameDraft(random, withYear(random, 'order', false)), true)
    assert.equal(sameDraft(random, withMode(random, 'invoice', 'series')), false)
  })

  it('is also the first choice of an organisation that has saved nothing, which is how it can keep the random codes as its own', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, withMode(start, 'invoice', 'random')), false, 'choosing a random code is a choice, even when it ends where it started')
    assert.equal(withMode(start, 'invoice', 'random').fromDefaults, false)
    assert.equal(sameDraft(start, readDraft(NOTHING, SETTINGS)), false, 'nothing saved is not a saved choice of random codes')
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft(EXAMPLE, SETTINGS), saved), true)
    assert.equal(sameDraft(readDraft({ ...EXAMPLE, invoice: { ...EXAMPLE.invoice, digits: '5' } }, SETTINGS), saved), true, 'a number sent as text is the same number')
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withYear(withDigits(withPrefix(withMode(saved, 'quote', 'random'), 'invoice', 'BILL'), 'order', 7), 'order', false)
    assert.deepEqual(changed.kinds.invoice.prefix, 'BILL')
    assert.deepEqual([changed.kinds.quote.mode, changed.kinds.order.digits, changed.kinds.order.withYear], ['random', 7, false])
    assert.deepEqual(cleanDraft(saved), EXAMPLE)
  })
})

describe('changing a box', () => {
  const start = readDraft(null, SETTINGS)

  it('changes one thing and leaves the others, and that is a choice', () => {
    assert.deepEqual(cleanDraft(withMode(start, 'invoice', 'series')), { ...NOTHING, invoice: kind('series', 'INV', 5, true) })
    assert.deepEqual(cleanDraft(withMode(withPrefix(start, 'quote', 'EST'), 'quote', 'series')).quote, kind('series', 'EST', 5, true))
    assert.deepEqual(cleanDraft(withMode(withDigits(start, 'order', 7), 'order', 'series')).order, kind('series', 'SO', 7, true))
    assert.deepEqual(cleanDraft(withMode(withYear(start, 'invoice', false), 'invoice', 'series')).invoice, kind('series', 'INV', 5, false))
    assert.deepEqual(cleanDraft(withSeparator(start, '-')), { ...NOTHING, separator: '-' })

    for (const next of [withMode(start, 'invoice', 'series'), withPrefix(start, 'quote', 'EST'), withDigits(start, 'order', 7), withYear(start, 'invoice', false), withSeparator(start, '-')]) assert.equal(next.fromDefaults, false)
  })

  it('keeps what was typed for each kind apart from the other kinds', () => {
    const typed = withPrefix(withPrefix(withPrefix(start, 'invoice', 'A'), 'quote', 'B'), 'order', 'C')
    assert.deepEqual(KINDS.map((one) => typed.kinds[one].prefix), ['A', 'B', 'C'])
    assert.deepEqual(KINDS.map((one) => start.kinds[one].prefix), ['INV', 'QT', 'SO'], 'the draft it came from is untouched')
  })
})

describe('starting from an example', () => {
  const start = readDraft(null, SETTINGS)

  it('fills the boxes with what the example sets, and that is a choice with something to save', () => {
    const next = applyPreset(start, PRESET)
    assert.deepEqual(cleanDraft(next), EXAMPLE)
    assert.deepEqual(KINDS.map((one) => next.kinds[one].mode), ['series', 'series', 'series'])
    assert.equal(next.fromDefaults, false, 'choosing an example is a choice')
    assert.equal(sameDraft(start, next), false, 'so there is something to save')
  })

  it('replaces the numbers it does set, also when something is saved', () => {
    const next = applyPreset(readDraft(SAVED, SETTINGS), PRESET)
    assert.deepEqual(cleanDraft(next), EXAMPLE)
    assert.equal(next.separator, '/')
  })

  it('leaves alone what the example does not set', () => {
    const next = applyPreset(withPrefix(start, 'invoice', 'BILL'), { ...PRESET, rules: { invoice: { mode: 'series' } } })
    assert.deepEqual(cleanDraft(next).invoice, kind('series', 'BILL', 5, true), 'the letters the person typed stay')
    assert.deepEqual(cleanDraft(next).quote, NOTHING.quote)
    assert.equal(next.separator, '/')

    const onlySeparator = applyPreset(start, { ...PRESET, rules: { separator: '-' } })
    assert.deepEqual(cleanDraft(onlySeparator), { ...NOTHING, separator: '-' })
  })

  it('writes the letters of the example as capitals', () => {
    const next = applyPreset(start, { ...PRESET, rules: { invoice: { mode: 'series', prefix: 'bill' } } })
    assert.equal(next.kinds.invoice.prefix, 'BILL')
  })

  it('does not touch what the server does not list', () => {
    const noQuote = applyPreset(readDraft(null, without('quote.')), PRESET)
    assert.equal(noQuote.kinds.quote.mode, 'random')
    assert.deepEqual(Object.keys(cleanDraft(noQuote)), ['separator', 'invoice', 'order'])

    const noDigits = applyPreset(readDraft({ ...NOTHING, invoice: kind('series', 'INV', 6, true) }, without('invoice.digits')), PRESET)
    assert.equal(noDigits.kinds.invoice.digits, 6, 'a box that is not drawn is not set')

    const noSeparator = applyPreset(readDraft({ ...NOTHING, separator: '-' }, without('separator')), PRESET)
    assert.equal(noSeparator.separator, '-')
  })

  it('takes what it can read and leaves what it cannot', () => {
    const next = applyPreset(start, { ...PRESET, rules: { separator: '.', invoice: { mode: 'weird', prefix: ' ', digits: 'many', with_year: 'yes' }, quote: { mode: 'series', digits: 7 } } })
    assert.deepEqual(cleanDraft(next).invoice, NOTHING.invoice, 'nothing in it could be read')
    assert.deepEqual(cleanDraft(next).quote, kind('series', 'QT', 7, true))
    assert.equal(next.separator, '/')
  })

  it('changes nothing, and does not make the starting form a choice, when the example sets nothing', () => {
    for (const rules of [{}, [], null, 'numbered_series', { separator: '.' }, { invoice: 'series' }, { invoice: {} }, { invoice: { mode: 'weird' } }, NOTHING]) {
      const next = applyPreset(start, { ...PRESET, rules } as unknown as PolicyPreset)
      assert.equal(next === start, true, `the same draft comes back for ${JSON.stringify(rules)}`)
      assert.equal(next.fromDefaults, true)
    }
  })

  it('changes nothing when the boxes already say what the example says', () => {
    const same = readDraft(EXAMPLE, SETTINGS)
    assert.equal(applyPreset(same, PRESET) === same, true)
  })

  it('leaves the draft it came from untouched', () => {
    applyPreset(start, PRESET)
    assert.deepEqual(cleanDraft(start), NOTHING)
    assert.equal(start.fromDefaults, true)
  })
})

/** What the server sends, shaped as the area writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2027-02-14', typical: true, person: null, ...person } } as unknown as PreviewResult
}

describe('reading the next numbers', () => {
  it('reads the financial year and the next number of each kind, in the order of the kinds whatever order they arrive in', () => {
    const read = readPreview(result({ fy: '2026-27', next: { order: 'SO/2026-27/00007', invoice: 'INV/2026-27/00042', quote: 'QT/2026-27/00001' } }))
    assert.equal(read.fy, '2026-27')
    assert.deepEqual(read.next, [
      { kind: 'invoice', number: 'INV/2026-27/00042' },
      { kind: 'quote', number: 'QT/2026-27/00001' },
      { kind: 'order', number: 'SO/2026-27/00007' },
    ])
  })

  it('has no number for a kind that is a random code: the server says null and nothing is made up', () => {
    const read = readPreview(result({ fy: '2026-27', next: { invoice: 'INV/2026-27/00001', quote: null, order: null } }))
    assert.deepEqual(read.next, [{ kind: 'invoice', number: 'INV/2026-27/00001' }])
    assert.deepEqual(readPreview(result({ fy: '2026-27', next: { invoice: null, quote: null, order: null } })).next, [])
    assert.deepEqual(readPreview(result({ fy: '2026-27', next: {} })).next, [])
  })

  it('reads a year that starts in January as the server says it, and trims what it was given', () => {
    const read = readPreview(result({ fy: ' 2027 ', next: { invoice: ' INV/2027/00001 ' } }))
    assert.equal(read.fy, '2027')
    assert.deepEqual(read.next, [{ kind: 'invoice', number: 'INV/2027/00001' }])
  })

  it('leaves out what is sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})), { fy: null, next: [] })
    assert.deepEqual(readPreview(result({ fy: '', next: 'soon' })), { fy: null, next: [] })
    assert.deepEqual(readPreview(result({ fy: 2026, next: ['INV/1'] })), { fy: null, next: [] })
    assert.deepEqual(readPreview(result({ fy: ['2026-27'], next: null })), { fy: null, next: [] })
    assert.deepEqual(readPreview(result({ next: { invoice: 5, quote: ['QT/1'], order: { n: 1 } } })).next, [])
    assert.deepEqual(readPreview(result({ next: { invoice: '', quote: '   ' } })).next, [])
  })

  it('keeps the numbers it can read when others are not', () => {
    const read = readPreview(result({ next: { invoice: 5, quote: 'QT/2026-27/00003', order: null } }))
    assert.deepEqual(read.next, [{ kind: 'quote', number: 'QT/2026-27/00003' }])
  })

  it('does not know a kind of document the screen has no group for', () => {
    assert.deepEqual(readPreview(result({ next: { purchase_order: 'PO/2026-27/00001', invoice: 'INV/2026-27/00001' } })).next, [{ kind: 'invoice', number: 'INV/2026-27/00001' }])
  })

  it('says there is something to show only when there is a next number', () => {
    assert.equal(showsNext(readPreview(result({ fy: '2026-27', next: { invoice: 'INV/2026-27/00001' } }))), true)
    assert.equal(showsNext(readPreview(result({ fy: '2026-27', next: { invoice: null, quote: null, order: null } }))), false, 'a year with nothing numbered is not worth a line')
    assert.equal(showsNext(readPreview(result({}))), false)
  })
})
