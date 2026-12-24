import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Keeping time of documents", in a fake browser with a fake server shaped as the area writes it (area key `documents.retention`, payload `{keep_days: n}` or an empty rule for no keeping
 * time, a preview with `keep_days` and `examples: [{added, keep_until, marked_from, sentence}]` and no leave types, errors under `keep_days`). The screen is the one Leave policy and the
 * other areas use; what is checked here is what is the area's own: the one group and the one box, what the server lists, the sentence next to the box, the server's worked sentence, saving a
 * number, clearing it, saving the empty box as a choice, and that nothing about leave leaks in. The fake server works the dates out from the days it is given: the screen itself never adds
 * days to a date.
 */

const KEY = 'documents.retention'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting('keep_days', { unit: 'days', min: 30, max: 36500, default: null })]

/** A rule as the server keeps it: `{keep_days: n}`, or an empty rule for no keeping time. */
interface Rule {
  keep_days?: number | null
}

const SAVED: Rule = { keep_days: 365 }
const CLEARED: Rule = {}

function ruleSentences(value: Rule) {
  const days = value.keep_days ?? null

  return days === null
    ? [{ key: 'keep', label: 'Keeping time', sentence: 'No keeping time is set, so no document is marked.', short: 'No keeping time' }]
    : [{ key: 'keep', label: 'Keeping time', sentence: `A document is marked for review ${days} days after it was added to the library. Nothing is deleted and nobody is told.`, short: `Marked after ${days} days` }]
}

function policyLevel(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, value: Rule | unknown[]): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: JSON.parse(JSON.stringify(value)), sentences: ruleSentences(Array.isArray(value) ? {} : value) } : null }
}

/** The area as the server reads it: a rule for everyone (an empty one is sent as an empty list, as PHP writes an empty array), or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  const empty = value !== null && Object.keys(value).length === 0

  return detailFixture({
    key: KEY,
    module: 'documents',
    title: 'Keeping time of documents',
    purpose: 'How many days a document is kept before it is marked for a person to look at. Nothing is deleted and nobody is told.',
    archetype: 'versioned_policy',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, empty ? [] : value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

const SAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const addDays = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)

  return date.toISOString().slice(0, 10)
}

/** What the fake SERVER says for a payload: the sentences, the number, and one worked sentence when there is a number. The screen under test has no such function. */
function previewOf(request: PreviewRequest): PreviewResult {
  const raw = (request.payload as Rule).keep_days
  const days = typeof raw === 'number' ? raw : null
  const keepUntil = days === null ? null : addDays(TODAY, days)
  const markedFrom = keepUntil === null ? null : addDays(keepUntil, 1)

  return {
    payload: request.payload,
    sentences: ruleSentences({ keep_days: days }),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: null,
      keep_days: days,
      examples:
        keepUntil === null || markedFrom === null
          ? []
          : [{ added: TODAY, keep_until: keepUntil, marked_from: markedFrom, sentence: `A document added on ${SAY.format(new Date(`${TODAY}T00:00:00Z`))} is kept until ${SAY.format(new Date(`${keepUntil}T00:00:00Z`))} and marked from ${SAY.format(new Date(`${markedFrom}T00:00:00Z`))}.` }],
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const box = (e: Opened) => e.field('keep_days') as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const useThisValue = (e: Opened) => e.named('Use this value') as HTMLButtonElement | null

/** The "What this does" panel: the section that has that heading (the form's own group is a section too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const rowOf = (field: HTMLElement) => field.closest('.grid') as HTMLElement

const SENTENCE_365 = 'A document added on 21 Dec 2026 is kept until 21 Dec 2027 and marked from 22 Dec 2027.'

describe('keeping time of documents: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Keeping time of documents')
    assert.match(e.text(), /How many days a document is kept before it is marked for a person to look at\. Nothing is deleted and nobody is told\./)
    assert.deepEqual(groups(e), ['Keeping time of documents'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws one box with the saved number, its visible name beside it, and its unit', async () => {
    const e = await open()
    const boxes = e.k.all('input[data-field]') as HTMLInputElement[]
    assert.equal(boxes.length, 1, 'one box and no other')

    assert.equal(box(e).value, '365')
    assert.equal(box(e).getAttribute('aria-label'), 'Mark a document for review this many days after it was added')
    assert.match(textOf(rowOf(box(e))), /^Mark a document for review this many days after it was added/, 'the name is on screen beside the box, not only for a screen reader')
    assert.equal(textOf(box(e).parentElement), 'days', 'the unit is beside the box')
  })

  it('says what the box takes and what empty means', async () => {
    const e = await open()
    assert.match(e.text(), /Leave empty for no keeping time\. Use a whole number from 30 to 36500\./)
    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('keep_days', { min: 60, max: 3650 })] }))
    assert.match(other.text(), /Use a whole number from 60 to 3650\./, 'the server’s own range, when it says one')
  })

  it('says in plain words that nothing is deleted and nobody is told', async () => {
    const e = await open()
    assert.match(e.text(), /Nothing is deleted and nobody is told\. A marked document just shows a note so a person can decide\./)
  })

  it('says "day" for one and "days" for the rest', async () => {
    const one = await open(detailOf({ keep_days: 1 }))
    assert.equal(textOf(box(one).parentElement), 'day')
    await disposeAll()

    const many = await open(detailOf({ keep_days: 30 }))
    assert.equal(textOf(box(many).parentElement), 'days')
  })

  it('shows an empty box, with the words "No keeping time" in it, for a rule saved with no number', async () => {
    const e = await open(detailOf(CLEARED))
    assert.equal(box(e).value, '')
    assert.equal(box(e).getAttribute('placeholder'), 'No keeping time')
    assert.equal(textOf(box(e).parentElement), '', 'no unit beside an empty box')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'an empty rule that was saved is a choice')
    assert.ok(useThisValue(e) === null, 'and there is nothing to accept')
    assert.equal(e.save().disabled, true)
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('has a box and a button that a thumb can reach: forty-four pixels high, with a name', async () => {
    const e = await open(detailOf(null))
    assert.match(box(e).className, /(^|\s)h-11(\s|$)/, 'the box is 44 pixels high')
    assert.ok(box(e).getAttribute('aria-label'), 'a name')

    const button = useThisValue(e)
    assert.ok(button, 'the button is there')
    assert.match(button.className, /(^|\s)min-h-11(\s|$)/, 'and so is the button')
  })

  it('lets a person who may only look see the number and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    assert.equal(box(e).value, '365')
    assert.equal(box(e).disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('keeping time of documents: the box', () => {
  afterEach(disposeAll)

  it('keeps what is typed and takes nothing that is not a whole number of days', async () => {
    const e = await open()
    await e.typeDays('keep_days', '730')
    assert.equal(box(e).value, '730')
    await e.typeDays('keep_days', '73.5')
    assert.equal(box(e).value, '730', 'half a day is not a keeping time')
    await e.typeDays('keep_days', 'abc')
    assert.equal(box(e).value, '730')
    await e.typeDays('keep_days', '-5')
    assert.equal(box(e).value, '730')
    await e.typeDays('keep_days', '1234567')
    assert.equal(box(e).value, '730', 'more digits than any keeping time needs')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { keep_days: 730 })
  })

  it('may be emptied: an empty box is an answer, no keeping time, and it is sent as such', async () => {
    const e = await open()
    await e.typeDays('keep_days', '')
    await e.quiet(100)
    assert.equal(box(e).value, '', 'the box stays empty')
    assert.equal(e.save().disabled, false, 'clearing a saved number is a change')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { keep_days: null })
    assert.equal(box(e).value, '', 'and the form does not flip back to the old number')
  })

  it('shows the number as digits when the box loses focus with something in it, and keeps it empty when there is nothing', async () => {
    const e = await open()
    await e.typeDays('keep_days', '0400')
    await e.k.act(async () => {
      box(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      box(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(box(e).value, '400')

    await e.typeDays('keep_days', '')
    await e.k.act(async () => {
      box(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      box(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(box(e).value, '', 'empty is an answer, so the old number does not come back')
  })

  it('treats typing the number that is already saved as no change', async () => {
    const e = await open()
    await e.typeDays('keep_days', '36')
    await e.typeDays('keep_days', '365')
    await e.quiet(100)
    assert.equal(e.save().disabled, true)
  })
})

describe('keeping time of documents: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentence for the rule and the server’s worked example, as they came', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /A document is marked for review 365 days after it was added to the library\. Nothing is deleted and nobody is told\./)
    assert.ok(text.includes(SENTENCE_365), `the worked example is there: ${text}`)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a number a moment after it is typed, and the example moves to what the server says', async () => {
    const e = await open()
    await e.typeDays('keep_days', '30')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A document is marked for review 30 days after it was added to the library\./)
    assert.ok(text.includes('A document added on 21 Dec 2026 is kept until 20 Jan 2027 and marked from 21 Jan 2027.'), text)
    assert.ok(!text.includes('21 Dec 2027'), 'the old example is gone')
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, { keep_days: 30 }, 'the server is asked about the number on screen')
  })

  it('has no example for an empty box, and says in the server’s words that no document is marked', async () => {
    const e = await open(detailOf(CLEARED))
    const text = textOf(panel(e))
    assert.match(text, /No keeping time is set, so no document is marked\./)
    assert.doesNotMatch(text, /A document added on/)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, { keep_days: null })
  })

  it('never works a date out itself: what the server sent is shown as it was sent', async () => {
    const odd = 'A document added on the first of the month is kept until the server says so and marked from then on.'
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, examples: [{ added: '2026-12-21', keep_until: '2099-01-01', marked_from: '2099-01-02', sentence: odd }] } } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.ok(text.includes(odd), text)
    assert.doesNotMatch(text, /2099/, 'the days of the answer are not drawn, only its sentence')
  })

  it('draws nothing it was not given: an answer without examples shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.examples

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A document is marked for review 365 days after it was added to the library\./)
    assert.doesNotMatch(text, /A document added on/)
  })

  it('offers no "Show for": the days are the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
  })

  it('shows one line on a phone until the panel is opened, and then the example', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: A document is marked for review 365 days after it was added to the library\./)
    await e.k.click(toggle)
    assert.ok(textOf(panel(e)).includes(SENTENCE_365))
  })
})

describe('keeping time of documents: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const days = (body.payload as Rule).keep_days
          if (typeof days === 'number' && days < 30) throw refusal({ keep_days: 'Enter a whole number of days from 30 to 36500, or leave the box empty for no keeping time.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('keep_days', '29')
    await e.quiet(150)

    assert.match(textOf(rowOf(box(e))), /Enter a whole number of days from 30 to 36500, or leave the box empty for no keeping time\./)
    assert.equal(box(e).getAttribute('aria-invalid'), 'true')
    const described = box(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Enter a whole number of days from 30 to 36500/, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('keep_days', '30')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter a whole number of days from 30 to 36500, or leave/)
    assert.equal(box(e).getAttribute('aria-invalid'), null)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ keep_days: 'Enter a whole number of days from 30 to 36500, or leave the box empty for no keeping time.' }) } } })
    await e.typeDays('keep_days', '36501')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { keep_days: 36501 }, 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(box(e))), /Enter a whole number of days from 30 to 36500/)
    assert.equal(box(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === box(e), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Enter a whole number of days from 30 to 36500/)
    assert.equal(box(e).value, '36501', 'what was typed is kept')
  })

  it('says it in words when a save fails for another reason, and keeps what was typed', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({}, 0) } } })
    await e.typeDays('keep_days', '400')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 1, 'it was sent')
    assert.equal(box(e).value, '400', 'what was typed is kept')
    assert.match(e.text(), /The server could not be reached\. Check your connection and try again\./, 'the person is told, in words')
    assert.equal(e.save().disabled, false, 'and can try again')
  })
})

describe('keeping time of documents: saving', () => {
  afterEach(disposeAll)

  it('saves the number as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('keep_days', '730')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { keep_days: 730 }, effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(box(e).value, '730', 'the form does not flip back to the old number')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('keep_days', '500')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /No document is deleted and nobody is told\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('keep_days', '500')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. No document is deleted and nobody is told\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation keep the empty box as its own choice: "Use this value", and then Save', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, no keeping time is set and no document is marked\./)
    assert.equal(box(e).value, '')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use this value')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { keep_days: null }, effective_from: TODAY })
  })

  it('asks the server what the empty box does, so a first-time screen says so in the server’s words', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, { keep_days: null })
    assert.match(textOf(panel(e)), /No keeping time is set, so no document is marked\./)
  })

  it('starts a first rule today, and typing a number is as good as saying "Use this value"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('keep_days', '365')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.ok(textOf(panel(e)).includes(SENTENCE_365), 'the server’s example follows the number typed into a first-time screen')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { keep_days: 365 })
  })

  it('starts from the server’s own number when it lists one', async () => {
    const e = await open(detailOf(null, { settings: [setting('keep_days', { unit: 'days', min: 30, max: 36500, default: 730 })] }))
    assert.equal(box(e).value, '730')
    assert.equal(e.save().disabled, true, 'a starting number is still not a choice')
    await e.press('Use this value')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { keep_days: 730 })
  })

  it('does not offer "Use this value" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(useThisValue(e) === null, 'no button to choose with')
    assert.equal(box(e).disabled, true)
  })

  it('brings an earlier number back into the box from the history, and does not save it by itself', async () => {
    const entry = (version: number, value: Rule | unknown[], day: string, by: string) => ({
      version,
      effective_from: day,
      state: 'set' as const,
      payload: JSON.parse(JSON.stringify(value)) as Record<string, unknown>,
      note: null,
      by,
      created_at: `${day} 09:30:00`,
      sentences: ruleSentences(Array.isArray(value) ? {} : value),
    })
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, { keep_days: 1825 }, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(box(e).value, '1825')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('keeping time of documents: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Documents area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'documents', title: 'Keeping time of documents', purpose: 'How many days a document is kept before it is marked for a person to look at. Nothing is deleted and nobody is told.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Documents'), `chips: ${chips.join(', ')}`)

    await e.press('Documents')
    assert.match(e.text(), /Keeping time of documents/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Keeping time of documents')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('keeping time of documents: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|keep_days|retention|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(CLEARED)), 'a rule with no number')
    await disposeAll()
    check(await open(detailOf({ keep_days: 30 })), 'the fewest days')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ keep_days: 'Enter a whole number of days from 30 to 36500, or leave the box empty for no keeping time.' }) } } })
    await refused.typeDays('keep_days', '29')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the box, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })

  it('has a visible name beside the box, and not only a hidden one', async () => {
    const e = await open()
    const label = textOf(rowOf(box(e)).firstElementChild)
    assert.equal(label, 'Mark a document for review this many days after it was added')
  })
})
