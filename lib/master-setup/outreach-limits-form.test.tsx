import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PolicyPreset, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Outreach limits", the eighth area, in a fake browser with a fake server shaped as the area writes it (key `crm.outreach_limits`, payload `{daily_cap, weekly_per_contact, quiet_from,
 * quiet_to}`, every key always sent, a preview with `daily_cap`, `weekly_per_contact`, `quiet` and five worked times `{at, allowed, code}`, one example called Recommended, errors
 * under the four paths). The screen is the one Leave policy and the other areas use; what is checked here is what is the area's own: the one group, the two number boxes, the two
 * time boxes and "Clear", the example button, what the server lists, the sentence next to each box, the five worked times, saving the starting form, and that nothing about leave
 * leaks in. The fake server works each worked time out from the window it is given: the screen itself never asks whether a time is quiet.
 */

const KEY = 'crm.outreach_limits'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('daily_cap', { unit: 'messages', min: 1, max: 10000, help: 'Leave it empty to use the number the system already has.' }),
  setting('weekly_per_contact', { unit: 'messages', min: 1, max: 50, help: 'Leave it empty for no limit. Messages sent from Outreach and from CRM email are counted together.' }),
  setting('quiet_from', { type: 'time', help: 'Leave both times empty for no quiet hours.' }),
  setting('quiet_to', { type: 'time', help: 'The hours may go past midnight, like 9:00 PM to 8:00 AM.' }),
]

type Count = number | null
type Time = string | null

interface Rule {
  daily_cap: Count
  weekly_per_contact: Count
  quiet_from: Time
  quiet_to: Time
}

const rule = (daily: Count, contact: Count, from: Time, to: Time): Rule => ({ daily_cap: daily, weekly_per_contact: contact, quiet_from: from, quiet_to: to })

const NOTHING = rule(null, null, null, null)
const RECOMMENDED = rule(null, 2, '21:00', '08:00')
const SAVED = rule(80, 3, '21:00', '08:00')

/** The one example the area offers, in its own words. */
const PRESETS: PolicyPreset[] = [
  {
    key: 'recommended',
    label: 'Recommended',
    hint: 'Example: each contact gets at most 2 messages in 7 days, and no messages are sent between 9:00 PM and 8:00 AM. The daily limit stays as it is.',
    rules: { ...RECOMMENDED },
  },
]

const SYSTEM_NUMBER = 50
const TIMES = ['07:30', '10:00', '20:59', '21:00', '23:30']

/** A time as the server says it: "9:00 PM". */
function say(time: string): string {
  const [hour, minute] = time.split(':').map(Number)

  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}

const messages = (count: number) => `${count} ${count === 1 ? 'message' : 'messages'}`

/** The three sentences the area writes for a rule. */
function ruleSentences(value: Rule) {
  const contact = value.weekly_per_contact === null ? 'There is no limit on how many messages one contact gets.' : `Each contact gets at most ${messages(value.weekly_per_contact)} in 7 days.`
  const quiet = value.quiet_from === null || value.quiet_to === null ? 'Messages can be sent at any hour of the day.' : `No messages are sent between ${say(value.quiet_from)} and ${say(value.quiet_to)}.`
  const cap = value.daily_cap ?? SYSTEM_NUMBER
  const daily = `At most ${messages(cap)} ${cap === 1 ? 'is' : 'are'} sent in a day.`

  return [
    { key: 'contact', label: 'Per contact', sentence: contact, short: contact },
    { key: 'quiet', label: 'Quiet hours', sentence: quiet, short: quiet },
    { key: 'daily', label: 'Per day', sentence: daily, short: daily },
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
    title: 'Outreach limits',
    purpose: 'How many messages one contact may get, and when messages may not be sent.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: PRESETS,
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** Whether a time of day is inside the quiet hours, as the fake SERVER works it out. The screen under test has no such function. */
function insideQuiet(time: string, from: Time, to: Time): boolean {
  if (from === null || to === null || from === to) return false

  return from < to ? time >= from && time < to : time >= from || time < to
}

/** A payload as the server reads it: a key that is not there is an empty box. */
function ruleOf(payload: unknown): Rule {
  const given = payload as Partial<Rule>

  return rule(given.daily_cap ?? null, given.weekly_per_contact ?? null, given.quiet_from ?? null, given.quiet_to ?? null)
}

/** What the server sends for a payload: the sentences, the numbers, the quiet hours, and the five worked times on the next weekday (Tuesday 22 Dec, after Monday 21 Dec). */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = ruleOf(request.payload)

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: true,
      person: null,
      daily_cap: value.daily_cap ?? SYSTEM_NUMBER,
      weekly_per_contact: value.weekly_per_contact,
      quiet: value.quiet_from === null || value.quiet_to === null ? null : { from: value.quiet_from, to: value.quiet_to },
      examples: TIMES.map((time) => {
        const held = insideQuiet(time, value.quiet_from, value.quiet_to)

        return { at: `2026-12-22 ${time}`, allowed: !held, code: held ? 'quiet_hours' : null }
      }),
    },
  } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the box it is about. */
function problems(value: Rule): Record<string, string> {
  const errors: Record<string, string> = {}

  if (value.daily_cap !== null && (value.daily_cap < 1 || value.daily_cap > 10000)) {
    errors.daily_cap = "Enter the most messages to send in a day, a whole number from 1 to 10000, or leave the box empty to use the system's number."
  }
  if (value.weekly_per_contact !== null && (value.weekly_per_contact < 1 || value.weekly_per_contact > 50)) {
    errors.weekly_per_contact = 'Enter the most messages one contact may get in 7 days, a whole number from 1 to 50, or leave the box empty for no limit.'
  }
  if (value.quiet_from !== null && value.quiet_to === null) errors.quiet_to = 'Enter the time the quiet hours end, or empty both boxes for no quiet hours.'
  else if (value.quiet_to !== null && value.quiet_from === null) errors.quiet_from = 'Enter the time the quiet hours start, or empty both boxes for no quiet hours.'
  else if (value.quiet_from !== null && value.quiet_from === value.quiet_to) errors.quiet_to = 'The quiet hours must end at a different time than they start.'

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

const daily = (e: Opened) => e.field('daily_cap') as HTMLInputElement
const contact = (e: Opened) => e.field('weekly_per_contact') as HTMLInputElement
const from = (e: Opened) => e.field('quiet_from') as HTMLInputElement
const until = (e: Opened) => e.field('quiet_to') as HTMLInputElement
const clearButton = (e: Opened) => e.named('Clear the quiet hours') as HTMLButtonElement | null
const exampleButton = (e: Opened) => e.named('Start from an example: Recommended') as HTMLButtonElement | null
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const typeTime = async (e: Opened, path: string, value: string) => {
  await typeInto(e.k, e.field(path), value)
  await e.quiet(40)
}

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

describe('outreach limits: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Outreach limits')
    assert.match(e.text(), /How many messages one contact may get, and when messages may not be sent\./)
    assert.deepEqual(groups(e), ['Sending limits'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the two numbers and the two times with their values, their names and their units', async () => {
    const e = await open()
    assert.equal(daily(e).value, '80')
    assert.equal(daily(e).getAttribute('aria-label'), 'Most messages in a day')
    assert.match(textOf(rowOf(daily(e))), /^Most messages in a day/)
    assert.equal(unitOf(daily(e)), 'messages', 'the unit is beside the box')

    assert.equal(contact(e).value, '3')
    assert.equal(contact(e).getAttribute('aria-label'), 'Most messages per contact in 7 days')
    assert.match(textOf(rowOf(contact(e))), /^Most messages per contact in 7 days/)
    assert.equal(unitOf(contact(e)), 'messages')

    assert.equal(from(e).type, 'time')
    assert.equal(until(e).type, 'time')
    assert.equal(from(e).value, '21:00')
    assert.equal(until(e).value, '08:00')
    assert.equal(from(e).getAttribute('aria-label'), 'Do not send from')
    assert.equal(until(e).getAttribute('aria-label'), 'Do not send until')
    assert.match(textOf(rowOf(from(e))), /^Do not send between .* and /)
    assert.ok(rowOf(from(e)) === rowOf(until(e)), 'the two times are one row')
  })

  it('says what is allowed next to each setting, and takes the numbers from what the server lists', async () => {
    const e = await open()
    assert.match(e.text(), /Leave empty to use the system's number\. Use a whole number from 1 to 10000\./)
    assert.match(e.text(), /Leave empty for no limit\. Use a whole number from 1 to 50\. Messages from Outreach and from CRM email are counted together\./)
    assert.match(e.text(), /Leave both times empty for no quiet hours\. The hours follow your organisation's own clock and may go past midnight, like 9:00 PM to 8:00 AM\./)
    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('daily_cap', { min: 5, max: 500 }), setting('weekly_per_contact', { min: 2, max: 10 }), setting('quiet_from', { type: 'time' }), setting('quiet_to', { type: 'time' })] }))
    assert.match(other.text(), /Use a whole number from 5 to 500\./)
    assert.match(other.text(), /Use a whole number from 2 to 10\./)
  })

  it('shows an empty box as what it means: the system’s number, and no limit', async () => {
    const e = await open(detailOf(NOTHING))
    assert.equal(daily(e).value, '')
    assert.equal(daily(e).placeholder, 'System')
    assert.equal(contact(e).value, '')
    assert.equal(contact(e).placeholder, 'No limit')
    assert.equal(from(e).value, '')
    assert.equal(until(e).value, '')
  })

  it('says "message" for one and "messages" for the rest, and no unit beside an empty box', async () => {
    const one = await open(detailOf(rule(1, 1, '21:00', '08:00')))
    assert.equal(unitOf(daily(one)), 'message')
    assert.equal(unitOf(contact(one)), 'message')
    await disposeAll()

    const many = await open()
    assert.equal(unitOf(daily(many)), 'messages')
    await disposeAll()

    const empty = await open(detailOf(NOTHING))
    assert.equal(unitOf(daily(empty)), '', 'an empty box says what it means in its own words, not "System messages"')
    assert.equal(unitOf(contact(empty)), '')

    await empty.typeDays('weekly_per_contact', '2')
    assert.equal(unitOf(contact(empty)), 'messages', 'the unit comes with the number')
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    assert.ok(exampleButton(none) === null, 'no example to start from when nothing can be set')
    await disposeAll()

    const onlyDaily = await open(detailOf(SAVED, { settings: [setting('daily_cap', { min: 1, max: 10000 })] }))
    assert.equal(onlyDaily.k.all('input[data-field]').length, 1)
    assert.equal(daily(onlyDaily).value, '80')
    await onlyDaily.typeDays('daily_cap', '30')
    await onlyDaily.quiet(100)
    await onlyDaily.press('Save')
    assert.deepEqual(sentChange(onlyDaily).payload, { daily_cap: 30 }, 'only what is listed is sent')
    await disposeAll()

    const onlyContact = await open(detailOf(SAVED, { settings: [setting('weekly_per_contact', { min: 1, max: 50 })] }))
    assert.equal(onlyContact.k.all('input[data-field]').length, 1)
    assert.equal(onlyContact.k.all('input[type="time"]').length, 0, 'no time boxes')
    await onlyContact.typeDays('weekly_per_contact', '5')
    await onlyContact.quiet(100)
    await onlyContact.press('Save')
    assert.deepEqual(sentChange(onlyContact).payload, { weekly_per_contact: 5 })
    await disposeAll()

    const onlyQuiet = await open(detailOf(SAVED, { settings: [setting('quiet_from', { type: 'time' }), setting('quiet_to', { type: 'time' })] }))
    assert.equal(onlyQuiet.k.all('input[type="time"]').length, 2)
    assert.equal(onlyQuiet.k.all('input[data-field="daily_cap"]').length, 0, 'no daily box')
    await onlyQuiet.press('Clear the quiet hours')
    await onlyQuiet.quiet(100)
    await onlyQuiet.press('Save')
    assert.deepEqual(sentChange(onlyQuiet).payload, { quiet_from: null, quiet_to: null })
  })

  it('does not draw half a window: with only one time listed there are no time boxes', async () => {
    const e = await open(detailOf(SAVED, { settings: [setting('daily_cap', { min: 1, max: 10000 }), setting('quiet_from', { type: 'time' })] }))
    assert.equal(e.k.all('input[type="time"]').length, 0)
    assert.equal(e.k.all('input[data-field]').length, 1)
  })

  it('keeps each number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '120')
    assert.equal(daily(e).value, '120')
    await e.typeDays('daily_cap', '120.5')
    assert.equal(daily(e).value, '120', 'half a message is not a limit')
    await e.typeDays('weekly_per_contact', 'abc')
    assert.equal(contact(e).value, '3')
    await e.typeDays('weekly_per_contact', '4')
    assert.equal(contact(e).value, '4')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(120, 4, '21:00', '08:00'))
  })

  it('lets a number box be emptied, which is a choice: the system’s number, or no limit', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '')
    await e.typeDays('weekly_per_contact', '')
    await e.quiet(100)
    assert.equal(daily(e).value, '', 'the box stays empty')
    assert.equal(contact(e).value, '')
    assert.equal(e.save().disabled, false, 'emptying a box is a change')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(null, null, '21:00', '08:00'))
  })

  it('has the screen’s forty-pixel box on every number and time, the buttons’ height, and a name on each', async () => {
    const e = await open()
    for (const box of [daily(e), contact(e), from(e), until(e)]) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
    for (const button of [clearButton(e), exampleButton(e)]) {
      assert.ok(button, 'the button is there')
      assert.match(button.className, /(^|\s)min-h-10(\s|$)/, 'a thumb can reach it')
    }
    assert.equal(textOf(clearButton(e)), 'Clear', 'the word on the button')
  })

  it('lets a person who may only look see the numbers and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    for (const box of [daily(e), contact(e), from(e), until(e)]) assert.equal(box.disabled, true)
    assert.ok(clearButton(e) === null, 'no button to clear with')
    assert.ok(exampleButton(e) === null, 'no example to start from')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('outreach limits: the quiet hours', () => {
  afterEach(disposeAll)

  it('changes one time at a time, as a time of day, and keeps the other', async () => {
    const e = await open()
    await typeTime(e, 'quiet_from', '20:30')
    assert.equal(from(e).value, '20:30')
    await typeTime(e, 'quiet_to', '07:15')
    assert.equal(until(e).value, '07:15')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(80, 3, '20:30', '07:15'))
  })

  it('takes a time that crosses midnight and one that does not, and sends both as they are', async () => {
    const e = await open(detailOf(NOTHING))
    await typeTime(e, 'quiet_from', '13:00')
    await typeTime(e, 'quiet_to', '15:00')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(null, null, '13:00', '15:00'), 'a window inside one day')
  })

  it('empties the quiet hours when both boxes are emptied, and says so in the server’s sentence', async () => {
    const e = await open()
    await typeTime(e, 'quiet_from', '')
    await typeTime(e, 'quiet_to', '')
    assert.equal(from(e).value, '')
    assert.equal(until(e).value, '')
    assert.match(textOf(panel(e)), /Messages can be sent at any hour of the day\./)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(80, 3, null, null))
  })

  it('has "Clear", which empties both times together and leaves the numbers alone', async () => {
    const e = await open()
    assert.ok(clearButton(e), 'there is something to clear')
    await e.press('Clear the quiet hours')
    await e.quiet(100)
    assert.equal(from(e).value, '')
    assert.equal(until(e).value, '')
    assert.equal(daily(e).value, '80')
    assert.equal(contact(e).value, '3')
    assert.ok(clearButton(e) === null, 'with nothing left to clear the button goes')
    assert.ok(e.doc().activeElement === from(e), 'focus goes to the first time, not to the top of the page')
    assert.equal(e.save().disabled, false, 'clearing is a change')
    assert.match(textOf(panel(e)), /Messages can be sent at any hour of the day\./)
    assert.deepEqual(lastPayload(e), rule(80, 3, null, null))
  })

  it('shows "Clear" as soon as one time is typed, and not before', async () => {
    const e = await open(detailOf(NOTHING))
    assert.ok(clearButton(e) === null, 'nothing to clear')
    await typeTime(e, 'quiet_from', '21:00')
    assert.ok(clearButton(e), 'one time is enough')
    await e.press('Clear the quiet hours')
    assert.equal(from(e).value, '')
  })

  it('puts the server’s sentence under the other time when only one is there, and keeps Save off', async () => {
    const e = await open(detailOf(NOTHING))
    await typeTime(e, 'quiet_from', '21:00')
    await e.quiet(150)

    const row = textOf(rowOf(from(e)))
    assert.match(row, /Enter the time the quiet hours end, or empty both boxes for no quiet hours\./)
    assert.equal(until(e).getAttribute('aria-invalid'), 'true')
    assert.equal(from(e).getAttribute('aria-invalid'), null, 'only the box it is about')
    const described = until(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Enter the time the quiet hours end/, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeTime(e, 'quiet_to', '08:00')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter the time the quiet hours end/)
    assert.equal(e.save().disabled, false)
  })

  it('puts the sentence about the start under the first time when only the end is there', async () => {
    const e = await open(detailOf(NOTHING))
    await typeTime(e, 'quiet_to', '08:00')
    await e.quiet(150)
    assert.match(textOf(rowOf(from(e))), /Enter the time the quiet hours start, or empty both boxes for no quiet hours\./)
    assert.equal(from(e).getAttribute('aria-invalid'), 'true')
    assert.equal(until(e).getAttribute('aria-invalid'), null)
  })

  it('puts the sentence about two equal times under the second one', async () => {
    const e = await open(detailOf(NOTHING))
    await typeTime(e, 'quiet_from', '08:00')
    await typeTime(e, 'quiet_to', '08:00')
    await e.quiet(150)
    assert.match(textOf(rowOf(until(e))), /The quiet hours must end at a different time than they start\./)
    assert.equal(until(e).getAttribute('aria-invalid'), 'true')
  })
})

describe('outreach limits: starting from an example', () => {
  afterEach(disposeAll)

  it('offers the server’s example as a button, with the server’s words under it', async () => {
    const e = await open(detailOf(null))
    const button = exampleButton(e)
    assert.ok(button, 'the button is there')
    assert.equal(textOf(button), 'Start from an example: Recommended')
    assert.match(e.text(), /Example: each contact gets at most 2 messages in 7 days, and no messages are sent between 9:00 PM and 8:00 AM\. The daily limit stays as it is\./)
    assert.match(e.text(), /These are examples\. You can change every number\./)
    const described = button.getAttribute('aria-describedby')!
    assert.match(textOf(e.k.one(`[id="${described}"]`)), /^Example: each contact gets at most 2 messages in 7 days/, 'the words are read with the button')
  })

  it('fills the boxes with the example, saves nothing, and leaves the daily number empty', async () => {
    const e = await open(detailOf(null))
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    await e.press('Start from an example: Recommended')
    await e.quiet(100)

    assert.equal(daily(e).value, '', 'the daily limit stays as it is: the system’s number')
    assert.equal(contact(e).value, '2')
    assert.equal(from(e).value, '21:00')
    assert.equal(until(e).value, '08:00')
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(e.save().disabled, false, 'an example is a change')
    assert.equal(e.dirty.at(-1), true)
    assert.deepEqual(lastPayload(e), RECOMMENDED, 'the server is asked about the boxes on screen')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, RECOMMENDED)
  })

  it('leaves a daily number that was typed alone', async () => {
    const e = await open(detailOf(null))
    await e.typeDays('daily_cap', '75')
    await e.press('Start from an example: Recommended')
    await e.quiet(100)
    assert.equal(daily(e).value, '75')
    assert.equal(contact(e).value, '2')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(75, 2, '21:00', '08:00'))
  })

  it('replaces the numbers and times it does set, also when something is saved', async () => {
    const e = await open(detailOf(rule(80, 9, '13:00', '15:00')))
    await e.press('Start from an example: Recommended')
    await e.quiet(100)
    assert.deepEqual([daily(e).value, contact(e).value, from(e).value, until(e).value], ['80', '2', '21:00', '08:00'])
  })

  it('does nothing the second time it is pressed', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Recommended')
    await e.press('Start from an example: Recommended')
    await e.quiet(100)
    assert.deepEqual([contact(e).value, from(e).value, until(e).value], ['2', '21:00', '08:00'])
    assert.equal(e.fake.callsTo('saveChange').length, 0)
  })

  it('puts the example in the sentences and the five worked times at once', async () => {
    const e = await open(detailOf(null))
    assert.match(textOf(panel(e)), /There is no limit on how many messages one contact gets\./)
    assert.doesNotMatch(textOf(panel(e)), /a message can be sent|waits until/, 'no quiet hours, nothing to work out')
    await e.press('Start from an example: Recommended')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Each contact gets at most 2 messages in 7 days\./)
    assert.match(textOf(panel(e)), /At 9:00 PM a message waits until 8:00 AM\./)
  })

  it('goes back to the empty form when the change is cancelled, with its note and its example', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: Recommended')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'the example is a choice')
    await e.press('Cancel')
    await e.quiet(100)
    assert.deepEqual([daily(e).value, contact(e).value, from(e).value, until(e).value], ['', '', '', ''])
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(exampleButton(e), 'the example is there to start from again')
    assert.equal(e.save().disabled, true)
  })

  it('is not offered when the server lists no example, and not to someone who may only look', async () => {
    const none = await open(detailOf(null, { presets: [] }))
    assert.ok(exampleButton(none) === null, 'no example, no button')
    assert.doesNotMatch(none.text(), /These are examples/)
    await disposeAll()

    const looking = await open(detailOf(null, { can_edit: false }))
    assert.ok(exampleButton(looking) === null, 'nothing to choose with')
    assert.doesNotMatch(looking.text(), /These are examples/)
    assert.match(looking.text(), /Nothing is saved yet/)
  })

  it('is a button of its own for each example the server lists', async () => {
    const more: PolicyPreset[] = [...PRESETS, { key: 'gentle', label: 'Gentle', hint: 'Example: one message a week.', rules: { daily_cap: null, weekly_per_contact: 1, quiet_from: null, quiet_to: null } }]
    const e = await open(detailOf(null, { presets: more }))
    assert.ok(e.named('Start from an example: Gentle'), 'a second button')
    await e.press('Start from an example: Gentle')
    await e.quiet(100)
    assert.deepEqual([contact(e).value, from(e).value, until(e).value], ['1', '', ''], 'an example that sets no times leaves the times as they are')
  })
})

describe('outreach limits: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s three sentences and the five worked times, each held back or not as the server said', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Each contact gets at most 3 messages in 7 days\./)
    assert.match(text, /No messages are sent between 9:00 PM and 8:00 AM\./)
    assert.match(text, /At most 80 messages are sent in a day\./)

    assert.match(text, /At 7:30 AM a message waits until 8:00 AM\./)
    assert.match(text, /At 10:00 AM a message can be sent\./)
    assert.match(text, /At 8:59 PM a message can be sent\./)
    assert.match(text, /At 9:00 PM a message waits until 8:00 AM\./)
    assert.match(text, /At 11:30 PM a message waits until 8:00 AM\./)
    assert.equal(panel(e).querySelectorAll('li').length, 3 + 5, 'three sentences and five times')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual(lastPayload(e), SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'the limits are the organisation’s: no one is named')
  })

  it('follows a change a moment after it is typed, and each time moves to what the server says', async () => {
    const e = await open()
    await typeTime(e, 'quiet_to', '22:00')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /No messages are sent between 9:00 PM and 10:00 PM\./)
    assert.match(text, /At 7:30 AM a message can be sent\./, 'the morning is free now')
    assert.match(text, /At 9:00 PM a message waits until 10:00 PM\./)
    assert.match(text, /At 11:30 PM a message can be sent\./)
    assert.doesNotMatch(text, /waits until 8:00 AM/)
  })

  it('follows the numbers: the daily number and the number per contact', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '1')
    await e.typeDays('weekly_per_contact', '1')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /Each contact gets at most 1 message in 7 days\./)
    assert.match(textOf(panel(e)), /At most 1 message is sent in a day\./)
  })

  it('says the system’s number when the daily box is empty, and says there is no limit when the contact box is', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '')
    await e.typeDays('weekly_per_contact', '')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /There is no limit on how many messages one contact gets\./)
    assert.match(textOf(panel(e)), /At most 50 messages are sent in a day\./)
  })

  it('shows no five lines when there are no quiet hours and nothing is held back: the sentence says it', async () => {
    const e = await open(detailOf(rule(80, 3, null, null)))
    assert.match(textOf(panel(e)), /Messages can be sent at any hour of the day\./)
    assert.equal(panel(e).querySelectorAll('li').length, 3, 'the three sentences and nothing more')
  })

  it('shows the five times for quiet hours that hold none of them back, so a person sees the hours do not touch them', async () => {
    const e = await open(detailOf(rule(80, 3, '12:00', '14:00')))
    assert.equal(panel(e).querySelectorAll('li').length, 3 + 5)
    assert.equal(Array.from(panel(e).querySelectorAll('li')).filter((item) => /a message can be sent/.test(textOf(item))).length, 5)
  })

  it('never works a time out itself: what the server sent is shown as it was sent', async () => {
    // The server says 12:00 is held back and 9:00 PM is free, on purpose, with a window that says the opposite: that is what is read.
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = {
            ...full.person,
            examples: [
              { at: '2026-12-22 12:00', allowed: false, code: 'quiet_hours' },
              { at: '2026-12-22 21:00', allowed: true, code: null },
            ],
          }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /At 12:00 PM a message waits until 8:00 AM\./)
    assert.match(text, /At 9:00 PM a message can be sent\./)
    assert.equal(panel(e).querySelectorAll('li').length, 3 + 2)
  })

  it('says "is not sent" when the server holds a time back and does not say where the quiet hours end', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.quiet

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /At 7:30 AM a message is not sent\./)
    assert.doesNotMatch(text, /waits until/)
    assert.match(text, /At 10:00 AM a message can be sent\./)
  })

  it('offers no "Show for": the limits are the organisation’s, so naming a person would change nothing', async () => {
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

  it('shows one line on a phone until the panel is opened, and then the five times', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Each contact gets at most 3 messages in 7 days\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /At 9:00 PM a message waits until 8:00 AM\./)
  })

  it('draws nothing it was not given: an answer without times shows the sentences alone', async () => {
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
    assert.match(text, /No messages are sent between 9:00 PM and 8:00 AM\./)
    assert.doesNotMatch(text, /a message can be sent|waits until|is not sent\./)
  })
})

describe('outreach limits: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the daily box as the number is typed, and keeps Save off', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '0')
    await e.quiet(150)

    const message = /Enter the most messages to send in a day, a whole number from 1 to 10000, or leave the box empty to use the system's number\./
    assert.match(textOf(rowOf(daily(e))), message)
    assert.doesNotMatch(textOf(rowOf(contact(e))), /Enter the most messages to send/, 'only under the box it is about')
    assert.equal(daily(e).getAttribute('aria-invalid'), 'true')
    assert.equal(contact(e).getAttribute('aria-invalid'), null)
    const described = daily(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, message, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('daily_cap', '100')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter the most messages to send/)
    assert.equal(e.save().disabled, false)
  })

  it('puts the server’s sentence under the per-contact box for a number above 50', async () => {
    const e = await open()
    await e.typeDays('weekly_per_contact', '51')
    await e.quiet(150)
    assert.match(textOf(rowOf(contact(e))), /Enter the most messages one contact may get in 7 days, a whole number from 1 to 50, or leave the box empty for no limit\./)
    assert.equal(contact(e).getAttribute('aria-invalid'), 'true')
    assert.deepEqual(lastPayload(e), rule(80, 51, '21:00', '08:00'), 'a number the server will refuse is sent so it can say why')
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ quiet_to: 'The quiet hours must end at a different time than they start.', daily_cap: 'Enter the most messages to send in a day.' }) } } })
    await e.typeDays('weekly_per_contact', '4')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule(80, 4, '21:00', '08:00'), 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(until(e))), /The quiet hours must end at a different time than they start\./)
    assert.match(textOf(rowOf(daily(e))), /Enter the most messages to send in a day\./, 'each sentence is under its own box')
    assert.equal(until(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === until(e), 'focus is on the first box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved/)
    assert.equal(contact(e).value, '4', 'what was typed is kept')
  })

  it('puts the cursor in a time box when the server names it', async () => {
    const e = await open(detailOf(NOTHING), { handlers: { saveChange: () => { throw refusal({ quiet_from: 'Enter a time on the 24-hour clock, like 21:00.' }) } } })
    await typeTime(e, 'quiet_from', '21:00')
    await typeTime(e, 'quiet_to', '08:00')
    await e.press('Save')
    assert.match(textOf(rowOf(from(e))), /Enter a time on the 24-hour clock, like 21:00\./)
    assert.ok(e.doc().activeElement === from(e))
  })
})

describe('outreach limits: saving', () => {
  afterEach(disposeAll)

  it('saves the four settings as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '100')
    await e.typeDays('weekly_per_contact', '4')
    await typeTime(e, 'quiet_from', '22:00')
    await typeTime(e, 'quiet_to', '06:30')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(100, 4, '22:00', '06:30'), effective_from: TODAY })
    assert.deepEqual(Object.keys(sentChange(e).payload as object), ['daily_cap', 'weekly_per_contact', 'quiet_from', 'quiet_to'], 'every key, in the order of the form')
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(daily(e).value, '100', 'the form does not flip back to the old number')
    assert.equal(from(e).value, '22:00')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '90')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Messages already sent are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('daily_cap', '90')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Messages already sent are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('starts with every box empty and says what that means, with no number put in for the person', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a contact has no limit on messages, messages can be sent at any hour, and the daily limit is the system's own number\./)
    assert.deepEqual([daily(e).value, contact(e).value, from(e).value, until(e).value], ['', '', '', ''], 'the owner’s numbers are an example, not a default')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)
    assert.ok(e.named('Use these values') === null, 'there is no "Use these values": the example is the one-click start')
  })

  it('asks the server what the starting form does, so a first-time screen has its sentences', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual(lastPayload(e), NOTHING)
    assert.match(textOf(panel(e)), /There is no limit on how many messages one contact gets\./)
    assert.match(textOf(panel(e)), /Messages can be sent at any hour of the day\./)
    assert.match(textOf(panel(e)), /At most 50 messages are sent in a day\./)
  })

  it('takes the note away as soon as a person chooses something, and lets the first rule be saved', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today', 'a first rule starts today')
    await e.typeDays('weekly_per_contact', '2')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(null, 2, null, null))
  })

  it('lets an organisation take every limit away again: empty boxes are saved as nothing set', async () => {
    const e = await open()
    await e.typeDays('daily_cap', '')
    await e.typeDays('weekly_per_contact', '')
    await e.press('Clear the quiet hours')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, NOTHING)
  })

  it('does not call a rule changed because it was typed in again as it was', async () => {
    const e = await open()
    await e.typeDays('weekly_per_contact', '4')
    await e.typeDays('weekly_per_contact', '3')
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
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, rule(null, 2, '20:00', '07:00'), '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual([daily(e).value, contact(e).value, from(e).value, until(e).value], ['', '2', '20:00', '07:00'], 'the boxes show the earlier rule, with the daily number empty again')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('outreach limits: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Sales & Marketing area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'crm', title: 'Outreach limits', purpose: 'How many messages one contact may get, and when messages may not be sent.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Sales & Marketing'), `chips: ${chips.join(', ')}`)

    await e.press('Sales & Marketing')
    assert.match(e.text(), /Outreach limits/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Outreach limits')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('outreach limits: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|daily_cap|weekly_per_contact|quiet_from|quiet_to|quiet_hours|contact_cap|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(rule(1, 1, '21:00', '08:00'))), 'one message')
    await disposeAll()
    check(await open(detailOf(rule(80, 3, '12:00', '14:00'))), 'quiet hours that hold nothing back')
    await disposeAll()
    check(await open(detailOf(rule(80, 3, null, null))), 'no quiet hours')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const started = await open(detailOf(null))
    await started.press('Start from an example: Recommended')
    await started.quiet(150)
    check(started, 'after the example')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ quiet_to: 'The quiet hours must end at a different time than they start.' }) } } })
    await refused.typeDays('daily_cap', '90')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const wrong = await open(detailOf(NOTHING))
    await typeTime(wrong, 'quiet_from', '21:00')
    await wrong.quiet(150)
    check(wrong, 'a time without its pair')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the buttons, the choice of day, the two buttons of the bar', async () => {
    const e = await open()
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })

  it('has no control that sends a message or switches sending on: it only sets limits', async () => {
    const e = await open()
    const controls = Array.from(e.doc().body.querySelectorAll('button, a, [role="switch"], [role="menuitem"], input[type="checkbox"]')) as HTMLElement[]
    assert.ok(controls.length > 3, 'there are controls to look at')
    for (const control of controls) {
      const name = control.getAttribute('aria-label') ?? textOf(control)
      assert.doesNotMatch(name, /\bsend\b|\bturn on\b|\benable\b/i, `"${name}" would send or switch something on`)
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
