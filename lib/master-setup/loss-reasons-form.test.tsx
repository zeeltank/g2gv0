import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PolicyPreset, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Loss reasons", the eleventh area, in a fake browser with a fake server shaped as the area writes it (key `crm.loss_reasons`, payload `{reasons: [{code?, label}], required}`, a list
 * of up to 20 rows, a switch, a preview with the list `{code, label}` and the switch, one example called Standard reasons, errors under `reasons.<row>.label`). The screen is the one Leave
 * policy and the other areas use; what is checked here is what is the area's own: the one list with its rows, the buttons that add, move and take a row out, the codes that go back as they
 * came and are never drawn, the switch, the example button, what the server lists, the sentence under a row, the list in "What this does", saving the starting form, and that nothing
 * about leave leaks in. The fake server makes the codes of new rows and the sentences of refusals itself: the screen never decides what a reason may be.
 */

const KEY = 'crm.loss_reasons'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

type Reason = { code: string; label: string }

const STANDARD: Reason[] = [
  { code: 'price', label: 'Price too high' },
  { code: 'no_budget', label: 'No budget' },
  { code: 'no_decision', label: 'No decision made' },
  { code: 'competitor', label: 'Chose a competitor' },
  { code: 'timing', label: 'Timing was wrong' },
  { code: 'no_response', label: 'Stopped responding' },
  { code: 'other', label: 'Other' },
]

const SETTINGS: AreaSetting[] = [
  setting('reasons', { type: 'label_list', label: 'Reasons a deal can be lost', unit: 'characters', min: 1, max: 60, default: STANDARD }),
  setting('required', { type: 'flag', label: 'A reason is required before a deal can be marked Lost', default: false }),
]

interface Rule {
  reasons: Reason[]
  required: boolean
}

const SAVED: Rule = {
  reasons: [
    { code: 'price_too_high', label: 'Price too high' },
    { code: 'went_with_a_rival', label: 'Went with a rival' },
    { code: 'other', label: 'Other' },
  ],
  required: true,
}

/** The one example the area offers, in its own words. */
const PRESETS: PolicyPreset[] = [
  {
    key: 'standard',
    label: 'Standard reasons',
    hint: 'Example: the 7 reasons the system offers today, from Price too high to Other. Choosing one from the list is not required.',
    rules: { reasons: STANDARD, required: false },
  },
]

const NAMES = 'Price too high, No budget, No decision made, Chose a competitor, Timing was wrong, Stopped responding and Other'

/** What the server writes for a payload: the sentences and the list a lost deal offers, with the codes it gives (an empty list is the standard seven). */
function effective(payload: unknown): Rule {
  const given = payload as { reasons?: Array<{ code?: string; label?: string }>; required?: boolean }
  const rows = (given.reasons ?? []).map((row) => ({ code: row.code ?? (row.label ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''), label: (row.label ?? '').trim() }))

  return { reasons: rows.length === 0 ? STANDARD : rows, required: given.required === true }
}

function ruleSentences(value: Rule) {
  const count = value.reasons.length
  const reasons = count === 1 ? 'A lost deal gets one reason.' : `A lost deal gets one of ${count} reasons.`
  const required = value.required ? 'A reason is required before a deal can be marked Lost.' : 'A reason from the list is not required. A written reason is enough.'

  return [
    { key: 'reasons', label: 'Reasons', sentence: reasons, short: reasons },
    { key: 'required', label: 'Reason required', sentence: required, short: required },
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
    title: 'Loss reasons',
    purpose: 'Why a deal can be lost, and whether a reason must be given.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: PRESETS,
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the server sends for a payload: the sentences, and the list with the switch. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = effective(request.payload)

  return { payload: request.payload, sentences: ruleSentences(value), person: { as_of: TODAY, typical: true, person: null, reasons: value.reasons, required: value.required } } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the row it is about (the later one of two rows with the same words is the wrong one). */
function problems(payload: unknown): Record<string, string> {
  const rows = ((payload as { reasons?: Array<{ label?: string }> }).reasons ?? []) as Array<{ label?: string }>
  const errors: Record<string, string> = {}
  const seen = new Set<string>()

  rows.forEach((row, index) => {
    const words = (row.label ?? '').trim()
    const path = `reasons.${index}.label`

    if (words === '') errors[path] = 'Write the reason, or remove this row.'
    else if (words.length > 60) errors[path] = 'Use at most 60 characters.'
    else if (/[<>]/.test(words)) errors[path] = 'Do not use < or > in a reason.'
    else if (seen.has(words.toLowerCase())) errors[path] = 'Two reasons cannot have the same words.'
    seen.add(words.toLowerCase())
  })
  if (rows.length > 20) errors.reasons = 'A deal can be lost for at most 20 reasons.'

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
        const errors = problems(body.payload)
        if (Object.keys(errors).length > 0) throw refusal(errors)

        return previewOf(body)
      },
      ...more.handlers,
    },
  })

const box = (e: Opened, index: number) => e.field(`reasons.${index}.label`) as HTMLInputElement
const boxes = (e: Opened) => Array.from(e.root().querySelectorAll('input[data-field^="reasons."]')) as HTMLInputElement[]
const values = (e: Opened) => boxes(e).map((input) => input.value)
const rowOf = (input: HTMLElement) => input.closest('li') as HTMLElement
const requiredSwitch = (e: Opened) => e.field('required') as HTMLInputElement
const addButton = (e: Opened) => e.named('Add a reason') as HTMLButtonElement | null
const exampleButton = (e: Opened) => e.named('Start from an example: Standard reasons') as HTMLButtonElement | null
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const lastPayload = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload

const typeWords = async (e: Opened, index: number, text: string) => {
  await typeInto(e.k, box(e, index), text)
  await e.quiet(150)
}

const flip = async (e: Opened) => {
  await e.k.click(requiredSwitch(e))
  await e.quiet(150)
}

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')

describe('loss reasons: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and two groups, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Loss reasons')
    assert.match(e.text(), /Why a deal can be lost, and whether a reason must be given\./)
    assert.deepEqual(groups(e), ['Reasons a deal can be lost', 'Choosing a reason'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'two groups, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws one row for each saved reason, in order, with a box named for its place and its words in it', async () => {
    const e = await open()

    assert.deepEqual(values(e), ['Price too high', 'Went with a rival', 'Other'])
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('aria-label')), ['Reason 1', 'Reason 2', 'Reason 3'])
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('data-field')), ['reasons.0.label', 'reasons.1.label', 'reasons.2.label'])
    assert.match(textOf(rowOf(box(e, 0)).closest('.grid')), /^Reasons/)
  })

  it('draws no code anywhere: not in the words, not in a name, not in the page’s attributes', async () => {
    const e = await open()
    const html = e.root().innerHTML

    for (const code of ['price_too_high', 'went_with_a_rival']) assert.ok(!html.includes(code), `${code} is not on the page`)
    assert.doesNotMatch(textOf(e.root()), /price_too_high|went_with_a_rival|\bother\b(?!\s)/)
  })

  it('says how many rows there can be, how long a reason can be, and that an empty list is the standard reasons', async () => {
    const e = await open()
    assert.match(e.text(), /Up to 20 reasons, in the order people should see them\. Each one can have up to 60 characters, and no two can be the same\. Leave the list empty to use the standard reasons\./)
    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('reasons', { type: 'label_list', min: 1, max: 40, default: STANDARD }), SETTINGS[1]] }))
    assert.match(other.text(), /up to 40 characters/, 'the longest reason is the server’s number')
    assert.equal(box(other, 0).maxLength, 40)
  })

  it('has the screen’s forty-pixel box on every row, the buttons’ height, and a name on each', async () => {
    const e = await open()
    for (const input of boxes(e)) {
      assert.match(input.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.equal(input.maxLength, 60, 'the box stops at the server’s length')
    }
    for (const button of [addButton(e), e.named('Remove Price too high'), e.named('Move Price too high down'), exampleButton(e)]) {
      assert.ok(button, 'the button is there')
      assert.match(button.className, /(^|\s)min-h-10(\s|$)/, 'a thumb can reach it')
    }
  })

  it('says what it is for next to the list and the switch, from the same words every time', async () => {
    const on = await open()
    assert.match(textOf(requiredSwitch(on).closest('.grid')), /Nobody can mark a deal Lost without choosing one of the reasons above\./)
    await disposeAll()

    const off = await open(detailOf({ ...SAVED, required: false }))
    assert.match(textOf(requiredSwitch(off).closest('.grid')), /A deal can be marked Lost with a reason written in words instead of one from the list\./)
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    assert.ok(exampleButton(none) === null, 'no example to start from when nothing can be set')
    await disposeAll()

    const onlyList = await open(detailOf(SAVED, { settings: [SETTINGS[0]] }))
    assert.deepEqual(groups(onlyList), ['Reasons a deal can be lost'])
    assert.equal(onlyList.k.all('[data-field="required"]').length, 0, 'no switch')
    await typeInto(onlyList.k, box(onlyList, 0), 'Too dear')
    await onlyList.quiet(150)
    await onlyList.press('Save')
    assert.deepEqual(sentChange(onlyList).payload, { reasons: [{ code: 'price_too_high', label: 'Too dear' }, { code: 'went_with_a_rival', label: 'Went with a rival' }, { code: 'other', label: 'Other' }] }, 'only what is listed is sent')
    await disposeAll()

    const onlySwitch = await open(detailOf(SAVED, { settings: [SETTINGS[1]] }))
    assert.deepEqual(groups(onlySwitch), ['Choosing a reason'])
    assert.equal(boxes(onlySwitch).length, 0, 'no rows')
    assert.ok(addButton(onlySwitch) === null && exampleButton(onlySwitch) === null)
    await flip(onlySwitch)
    await onlySwitch.press('Save')
    assert.deepEqual(sentChange(onlySwitch).payload, { required: false })
  })

  it('lets a person who may only look see the reasons and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))

    for (const input of boxes(e)) assert.equal(input.disabled, true)
    assert.equal(requiredSwitch(e).disabled, true)
    assert.ok(addButton(e) === null, 'no button to add with')
    assert.ok(e.named('Remove Price too high') === null && e.named('Move Price too high down') === null, 'no buttons to move or remove with')
    assert.ok(exampleButton(e) === null, 'no example to start from')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('loss reasons: the rows', () => {
  afterEach(disposeAll)

  it('keeps what is typed in a row, and sends the row’s code back as it came when its words change', async () => {
    const e = await open()
    await typeWords(e, 0, 'Too expensive for us')

    assert.equal(box(e, 0).value, 'Too expensive for us')
    assert.deepEqual(lastPayload(e), { reasons: [{ code: 'price_too_high', label: 'Too expensive for us' }, { code: 'went_with_a_rival', label: 'Went with a rival' }, { code: 'other', label: 'Other' }], required: true })
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { reasons: Reason[] }).reasons[0], { code: 'price_too_high', label: 'Too expensive for us' }, 'a deal lost for it stays lost for the same reason')
  })

  it('adds a row at the end with no code, puts the cursor in its box, and sends only its words', async () => {
    const e = await open()
    await e.press('Add a reason')
    await e.quiet(150)

    assert.equal(boxes(e).length, 4)
    assert.equal(box(e, 3).value, '')
    assert.ok(e.doc().activeElement === box(e, 3), 'focus is on the new box')
    assert.equal(box(e, 3).getAttribute('aria-label'), 'Reason 4')

    await typeWords(e, 3, 'Regulation blocked it')
    assert.deepEqual((lastPayload(e) as { reasons: unknown[] }).reasons[3], { label: 'Regulation blocked it' }, 'no code is made here')
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { reasons: unknown[] }).reasons[3], { label: 'Regulation blocked it' })
  })

  it('puts the server’s sentence under a new row that is still empty and keeps Save off until it has words', async () => {
    const e = await open()
    await e.press('Add a reason')
    await e.quiet(200)

    assert.match(textOf(rowOf(box(e, 3))), /Write the reason, or remove this row\./)
    assert.equal(box(e, 3).getAttribute('aria-invalid'), 'true')
    const described = box(e, 3).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Write the reason, or remove this row\./, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeWords(e, 3, 'Went quiet')
    assert.doesNotMatch(e.text(), /Write the reason, or remove this row\./)
    assert.equal(e.save().disabled, false)
  })

  it('takes a row out by a button named for its reason, and puts the cursor on the row next to it', async () => {
    const e = await open()
    await e.press('Remove Went with a rival')
    await e.quiet(150)

    assert.deepEqual(values(e), ['Price too high', 'Other'])
    assert.ok(e.doc().activeElement === box(e, 1), 'focus goes to the row that took its place')
    assert.deepEqual((lastPayload(e) as { reasons: Reason[] }).reasons.map((reason) => reason.code), ['price_too_high', 'other'], 'the codes of the others are untouched')

    await e.press('Remove Other')
    await e.quiet(100)
    assert.ok(e.doc().activeElement === box(e, 0), 'the last row went: focus goes to the one above')
  })

  it('puts the cursor on "Add a reason" when the last row is taken out, and says the standard reasons then apply', async () => {
    const e = await open(detailOf({ reasons: [{ code: 'only_one', label: 'The only one' }], required: false }))
    await e.press('Remove The only one')
    await e.quiet(150)

    assert.equal(boxes(e).length, 0)
    assert.ok(e.doc().activeElement === addButton(e), 'focus must not fall to the top of the page')
    assert.match(e.text(), new RegExp(`The list is empty, so a lost deal gets the standard reasons: ${NAMES}\\.`))
    assert.deepEqual(lastPayload(e), { reasons: [], required: false }, 'an empty list is sent as an empty list: the standard reasons')
  })

  it('names the buttons of a row that has no words yet "reason 4"', async () => {
    const e = await open()
    await e.press('Add a reason')

    for (const name of ['Move reason 4 up', 'Move reason 4 down', 'Remove reason 4']) assert.ok(e.named(name), name)
    await typeWords(e, 3, 'Went quiet')
    assert.ok(e.named('Remove Went quiet'), 'and by its words once it has some')
  })

  it('moves a row down and up by its two buttons, keeps each row’s code, and keeps the cursor on the button it pressed', async () => {
    const e = await open()
    await e.press('Move Price too high down')
    await e.quiet(150)

    assert.deepEqual(values(e), ['Went with a rival', 'Price too high', 'Other'])
    assert.deepEqual((lastPayload(e) as { reasons: Reason[] }).reasons.map((reason) => reason.code), ['went_with_a_rival', 'price_too_high', 'other'])
    assert.ok(e.doc().activeElement === e.named('Move Price too high down'), 'the cursor stays on the button, so pressing again keeps moving the same row')

    await e.press('Move Price too high down')
    await e.quiet(100)
    assert.deepEqual(values(e), ['Went with a rival', 'Other', 'Price too high'])
    assert.ok(e.doc().activeElement === box(e, 2), 'it reached the end: the button is off, so the cursor goes to its box')

    await e.press('Move Price too high up')
    await e.quiet(100)
    assert.deepEqual(values(e), ['Went with a rival', 'Price too high', 'Other'])
  })

  it('turns the first row’s "up" and the last row’s "down" off', async () => {
    const e = await open()

    assert.equal((e.named('Move Price too high up') as HTMLButtonElement).disabled, true)
    assert.equal((e.named('Move Price too high down') as HTMLButtonElement).disabled, false)
    assert.equal((e.named('Move Other up') as HTMLButtonElement).disabled, false)
    assert.equal((e.named('Move Other down') as HTMLButtonElement).disabled, true)
  })

  it('counts moving a row as a change, and moving it back as none', async () => {
    const e = await open()
    assert.equal(e.save().disabled, true)
    await e.press('Move Other up')
    await e.quiet(150)
    assert.equal(e.save().disabled, false, 'a different order is a change')
    await e.press('Move Other down')
    await e.quiet(150)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')
  })

  it('stops at twenty rows and says so', async () => {
    const twenty: Rule = { reasons: Array.from({ length: 20 }, (_, n) => ({ code: `r_${n + 1}`, label: `Reason number ${n + 1}` })), required: false }
    const e = await open(detailOf(twenty))

    assert.equal(boxes(e).length, 20)
    assert.equal(addButton(e)!.disabled, true)
    assert.match(e.text(), /The list is full\. 20 reasons is the most\./)
    await disposeAll()

    const nineteen = await open(detailOf({ reasons: twenty.reasons.slice(0, 19), required: false }))
    assert.equal(addButton(nineteen)!.disabled, false)
    await nineteen.press('Add a reason')
    await nineteen.quiet(100)
    assert.equal(addButton(nineteen)!.disabled, true, 'the twentieth row fills it')
  })

  it('keeps every row’s words as typed when another row is taken out', async () => {
    const e = await open()
    await typeInto(e.k, box(e, 2), 'Something else')
    await e.press('Remove Price too high')
    await e.quiet(150)

    assert.deepEqual(values(e), ['Went with a rival', 'Something else'])
  })
})

describe('loss reasons: the switch', () => {
  afterEach(disposeAll)

  it('draws one switch, named and explained in plain words, and takes its state from the rule', async () => {
    const on = await open()
    assert.equal(requiredSwitch(on).type, 'checkbox')
    assert.equal(requiredSwitch(on).getAttribute('role'), 'switch')
    assert.equal(requiredSwitch(on).checked, true)
    assert.equal(requiredSwitch(on).getAttribute('aria-label'), 'A reason is required before a deal can be marked Lost')
    assert.equal(textOf(requiredSwitch(on).closest('label')), 'A reason is required before a deal can be marked Lost', 'the words are beside the switch')
    assert.match(textOf(requiredSwitch(on).closest('.grid')), /^Reason needed/)
    await disposeAll()

    const off = await open(detailOf({ ...SAVED, required: false }))
    assert.equal(requiredSwitch(off).checked, false)
  })

  it('turns on and off, is saved as a yes or a no with the rows as they were, and follows in the sentences', async () => {
    const e = await open(detailOf({ ...SAVED, required: false }))
    assert.equal(e.save().disabled, true, 'nothing has changed yet')

    await flip(e)
    assert.equal(requiredSwitch(e).checked, true)
    assert.match(textOf(panel(e)), /A reason is required before a deal can be marked Lost\./)
    assert.match(textOf(requiredSwitch(e).closest('.grid')), /Nobody can mark a deal Lost/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { reasons: SAVED.reasons, required: true })
    await disposeAll()

    const back = await open()
    await flip(back)
    assert.match(textOf(panel(back)), /A reason from the list is not required\. A written reason is enough\./, 'the server says a written reason is still enough')
    await back.press('Save')
    assert.deepEqual(sentChange(back).payload, { reasons: SAVED.reasons, required: false })
  })

  it('does not move the rows, and typing in a row does not move the switch', async () => {
    const e = await open()
    await typeWords(e, 1, 'Went quiet')
    assert.equal(requiredSwitch(e).checked, true)
    await flip(e)
    assert.deepEqual(values(e), ['Price too high', 'Went quiet', 'Other'])
  })
})

describe('loss reasons: starting from an example', () => {
  afterEach(disposeAll)

  it('offers the server’s example as a button, with the server’s words under it', async () => {
    const e = await open(detailOf(null))
    const button = exampleButton(e)
    assert.ok(button, 'the button is there')
    assert.equal(textOf(button), 'Start from an example: Standard reasons')
    assert.match(e.text(), /Example: the 7 reasons the system offers today, from Price too high to Other\. Choosing one from the list is not required\./)
    assert.match(e.text(), /This is an example\. You can change every reason in it before you save\./)
    const described = button.getAttribute('aria-describedby')!
    assert.match(textOf(e.k.one(`[id="${described}"]`)), /^Example: the 7 reasons/, 'the words are read with the button')
  })

  it('fills the rows with the example, saves nothing, and sends each reason with its own code', async () => {
    const e = await open(detailOf(null))
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    await e.press('Start from an example: Standard reasons')
    await e.quiet(150)

    assert.deepEqual(values(e), STANDARD.map((reason) => reason.label))
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(e.save().disabled, false, 'an example is a change')
    assert.equal(e.dirty.at(-1), true)
    assert.deepEqual(lastPayload(e), { reasons: STANDARD, required: false }, 'the server is asked about the rows on screen')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { reasons: STANDARD, required: false })
  })

  it('leaves the switch as the person has it', async () => {
    const e = await open(detailOf(null))
    await flip(e)
    await e.press('Start from an example: Standard reasons')
    await e.quiet(150)

    assert.equal(requiredSwitch(e).checked, true)
    assert.deepEqual(lastPayload(e), { reasons: STANDARD, required: true })
  })

  it('replaces the rows that are there, also when something is saved', async () => {
    const e = await open()
    await e.press('Start from an example: Standard reasons')
    await e.quiet(150)

    assert.deepEqual(values(e), STANDARD.map((reason) => reason.label))
    assert.equal(e.save().disabled, false)
  })

  it('does nothing the second time it is pressed', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Standard reasons')
    await e.press('Start from an example: Standard reasons')
    await e.quiet(150)

    assert.equal(boxes(e).length, 7)
    assert.equal(saves(e).length, 0)
  })

  it('goes back to the empty form when the change is cancelled, with its note and its example', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Standard reasons')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'the example is a choice')
    await e.press('Cancel')
    await e.quiet(150)

    assert.equal(boxes(e).length, 0)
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
    assert.match(looking.text(), /Nothing is saved yet/)
  })
})

describe('loss reasons: nothing saved yet', () => {
  afterEach(disposeAll)

  it('starts with no rows and the switch off, and says what that means with the standard reasons named', async () => {
    const e = await open(detailOf(null))

    assert.match(e.text(), new RegExp(`Nothing is saved yet\\. Until you save, a lost deal gets one of the standard reasons \\(${NAMES.replace(/[()]/g, '')}\\), and choosing one is not required\\.`))
    assert.equal(boxes(e).length, 0, 'the standard reasons are an example, not rows put in for the person')
    assert.equal(requiredSwitch(e).checked, false)
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)
  })

  it('asks the server what the starting form does, so a first-time screen has its sentences and its list', async () => {
    const e = await open(detailOf(null))

    assert.deepEqual(lastPayload(e), { reasons: [], required: false })
    assert.match(textOf(panel(e)), /A lost deal gets one of 7 reasons\./)
    assert.match(textOf(panel(e)), /A reason from the list is not required\. A written reason is enough\./)
    assert.match(textOf(panel(e)), /Reasons people will see/)
    assert.match(textOf(panel(e)), /Stopped responding/)
  })

  it('lets the standard reasons be kept on purpose with "Use these values", which saves an empty list', async () => {
    const e = await open(detailOf(null))
    await e.press('Use these values')
    await e.quiet(150)

    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { reasons: [], required: false })
  })

  it('lets only the switch be saved, which keeps the standard reasons', async () => {
    const e = await open(detailOf(null))
    await flip(e)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { reasons: [], required: true })
  })

  it('takes the note away as soon as a person chooses something, and lets the first list be saved', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today', 'a first rule starts today')
    await e.press('Add a reason')
    await typeWords(e, 0, 'Too far away')

    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { reasons: [{ label: 'Too far away' }], required: false })
  })

  it('shows an empty saved list as the standard reasons, in words, without making rows', async () => {
    const e = await open(detailOf({ reasons: [], required: true }))

    assert.equal(boxes(e).length, 0)
    assert.match(e.text(), new RegExp(`The list is empty, so a lost deal gets the standard reasons: ${NAMES}\\.`))
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'something is saved: the standard reasons and the switch')
    assert.equal(requiredSwitch(e).checked, true)
  })
})

describe('loss reasons: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s two sentences and the list a lost deal will offer, in order, with the words only', async () => {
    const e = await open()
    const text = textOf(panel(e))

    assert.match(text, /A lost deal gets one of 3 reasons\./)
    assert.match(text, /A reason is required before a deal can be marked Lost\./)
    assert.match(text, /Reasons people will see/)
    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Price too high', 'Went with a rival', 'Other'])
    assert.doesNotMatch(text, /price_too_high|went_with_a_rival/, 'a code is never drawn')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual(lastPayload(e), SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'the list is the organisation’s: no one is named')
  })

  it('follows a change a moment after it is typed, a row added, a row moved and a row taken out', async () => {
    const e = await open()
    await typeWords(e, 0, 'Too expensive')
    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Too expensive', 'Went with a rival', 'Other'])

    await e.press('Move Other up')
    await e.quiet(150)
    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Too expensive', 'Other', 'Went with a rival'])

    await e.press('Remove Other')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /A lost deal gets one of 2 reasons\./)

    await e.press('Add a reason')
    await typeWords(e, 2, 'New reason')
    assert.match(textOf(panel(e)), /A lost deal gets one of 3 reasons\./)
    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Too expensive', 'Went with a rival', 'New reason'])
  })

  it('says one reason in the singular, as the server wrote it', async () => {
    const e = await open(detailOf({ reasons: [{ code: 'only', label: 'The only one' }], required: false }))

    assert.match(textOf(panel(e)), /A lost deal gets one reason\./)
  })

  it('never works the list out itself: what the server sent is shown as it was sent', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, reasons: [{ code: 'x', label: 'Only what the server says' }] } } as unknown as PreviewResult
        },
      },
    })

    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Only what the server says'])
  })

  it('draws nothing it was not given: an answer without the list shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.reasons

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })

    assert.match(textOf(panel(e)), /A lost deal gets one of 3 reasons\./)
    assert.equal(panel(e).querySelectorAll('ol').length, 0)
    assert.doesNotMatch(textOf(panel(e)), /Reasons people will see/)
  })

  it('offers no "Show for": the list is the organisation’s, so naming a person would change nothing', async () => {
    const e = await open()

    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')

    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
  })

  it('shows one line on a phone until the panel is opened, and then the list', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!

    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: A lost deal gets one of 3 reasons\./)
    await e.k.click(toggle)
    assert.deepEqual(Array.from(panel(e).querySelectorAll('ol li')).map(textOf), ['Price too high', 'Went with a rival', 'Other'])
  })
})

describe('loss reasons: errors next to the row', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the row it is about, and no other, and keeps Save off', async () => {
    const e = await open()
    await typeWords(e, 1, 'Price too high')

    assert.match(textOf(rowOf(box(e, 1))), /Two reasons cannot have the same words\./, 'the later of two equal rows is the wrong one')
    assert.doesNotMatch(textOf(rowOf(box(e, 0))), /Two reasons cannot have the same words/)
    assert.equal(box(e, 1).getAttribute('aria-invalid'), 'true')
    assert.equal(box(e, 0).getAttribute('aria-invalid'), null, 'only the box it is about')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeWords(e, 1, 'Went with a rival')
    assert.doesNotMatch(e.text(), /Two reasons cannot have the same words/)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')

    await typeWords(e, 1, 'Went quiet')
    assert.equal(e.save().disabled, false)
  })

  it('shows each kind of refusal under its row: too long, a bracket, empty', async () => {
    const e = await open()
    await typeWords(e, 0, 'a<b')
    assert.match(textOf(rowOf(box(e, 0))), /Do not use < or > in a reason\./)

    await typeWords(e, 0, 'x'.repeat(60))
    assert.doesNotMatch(e.text(), /Use at most 60 characters/, '60 is allowed')

    await typeWords(e, 2, '')
    assert.match(textOf(rowOf(box(e, 2))), /Write the reason, or remove this row\./)
  })

  it('puts a sentence about the list as a whole under the list', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ reasons: 'A deal can be lost for at most 20 reasons.' }) } } })
    await typeWords(e, 0, 'Too expensive')
    await e.press('Save')

    const list = box(e, 0).closest('.grid') as HTMLElement
    assert.match(textOf(list), /A deal can be lost for at most 20 reasons\./)
    assert.ok(e.doc().activeElement === box(e, 0), 'with no row to name, the cursor goes to the first box')
  })

  it('puts a refused save under the row, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'reasons.2.label': 'This reason is no longer available. Remove it and add it again.', required: 'Choose yes or no.' }) } } })
    await typeWords(e, 0, 'Too expensive')
    await e.press('Save')

    assert.deepEqual((sentChange(e).payload as { reasons: Reason[] }).reasons[0], { code: 'price_too_high', label: 'Too expensive' }, 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(box(e, 2))), /This reason is no longer available\. Remove it and add it again\./)
    assert.match(textOf(requiredSwitch(e).closest('.grid')), /Choose yes or no\./, 'the switch has its own sentence')
    assert.ok(e.doc().activeElement === box(e, 2), 'focus is on the first box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved/)
    assert.equal(box(e, 0).value, 'Too expensive', 'what was typed is kept')
  })
})

describe('loss reasons: saving', () => {
  afterEach(disposeAll)

  it('saves the list and the switch as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await typeWords(e, 0, 'Too expensive')
    await e.press('Add a reason')
    await typeWords(e, 3, 'Went cold')
    await flip(e)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], {
      scope_type: 'organisation',
      scope_id: 0,
      state: 'set',
      payload: { reasons: [{ code: 'price_too_high', label: 'Too expensive' }, { code: 'went_with_a_rival', label: 'Went with a rival' }, { code: 'other', label: 'Other' }, { label: 'Went cold' }], required: false },
      effective_from: TODAY,
    })
    assert.deepEqual(Object.keys(sentChange(e).payload as object), ['reasons', 'required'], 'both keys, in the order of the form')
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.deepEqual(values(e), ['Too expensive', 'Went with a rival', 'Other', 'Went cold'], 'the form does not flip back to the old rows')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await typeWords(e, 0, 'Too expensive')
    const choice = bar(e).querySelector('select') as HTMLSelectElement

    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words, with the writers that are not checked', async () => {
    const e = await open()

    assert.match(textOf(bar(e)), /Deals moved by an import, the GTM sync or an automation are not checked for a reason\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Messages already sent|Documents already made/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await typeWords(e, 0, 'Too expensive')
    await e.press('Save')

    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Deals moved by an import, the GTM sync or an automation are not checked for a reason\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('does not call a rule changed because it was typed in again as it was', async () => {
    const e = await open()
    await typeWords(e, 0, 'Price too high!')
    await typeWords(e, 0, 'Price too high')

    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')
  })

  it('does not call a space at the end of the words a change', async () => {
    const e = await open()
    await typeWords(e, 0, 'Price too high   ')

    assert.equal(e.save().disabled, true)
  })

  it('brings an earlier change back into the form, rows and all, and does not save it by itself', async () => {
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
    const older: Rule = { reasons: [{ code: 'budget_cut', label: 'The budget was cut' }, { code: 'price_too_high', label: 'Price too high' }], required: false }
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, older, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()

    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual(values(e), ['The budget was cut', 'Price too high'], 'the rows show the earlier rule')
    assert.equal(requiredSwitch(e).checked, false)
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { reasons: Reason[] }).reasons.map((reason) => reason.code), ['budget_cut', 'price_too_high'], 'with the codes the deals already hold')
  })
})

describe('loss reasons: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Sales & Marketing area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'crm', title: 'Loss reasons', purpose: 'Why a deal can be lost, and whether a reason must be given.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Sales & Marketing'), `chips: ${chips.join(', ')}`)

    await e.press('Sales & Marketing')
    assert.match(e.text(), /Loss reasons/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Loss reasons')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()

    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('loss reasons: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|price_too_high|went_with_a_rival|no_budget|loss_reason|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf({ reasons: [], required: true })), 'an empty list')
    await disposeAll()
    check(await open(detailOf({ reasons: [{ code: 'only', label: 'The only one' }], required: false })), 'one reason')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const started = await open(detailOf(null))
    await started.press('Start from an example: Standard reasons')
    await started.quiet(200)
    check(started, 'after the example')
    await disposeAll()

    const added = await open()
    await added.press('Add a reason')
    await added.quiet(250)
    check(added, 'a new row with the server’s sentence under it')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'reasons.1.label': 'Two reasons cannot have the same words.' }) } } })
    await typeWords(refused, 0, 'Too expensive')
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the switch, the buttons of each row, the choice of day, the two buttons of the bar', async () => {
    const e = await open()
    const controls = Array.from(e.doc().body.querySelectorAll('button, input, select, a')) as HTMLElement[]

    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
    assert.ok(e.named('Move Went with a rival up') && e.named('Move Went with a rival down') && e.named('Remove Went with a rival'), 'each row’s buttons are named for its reason')
  })

  it('has no control that sends a message or deletes a deal: it only sets the list', async () => {
    const e = await open()

    for (const control of Array.from(e.doc().body.querySelectorAll('button, a, [role="switch"]')) as HTMLElement[]) {
      const name = control.getAttribute('aria-label') ?? textOf(control)
      assert.doesNotMatch(name, /\bsend\b|\bturn on\b|\benable\b|\bdelete\b/i, `"${name}" would do more than set the list`)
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
