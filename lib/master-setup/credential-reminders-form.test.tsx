import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Credential reminders", the sixth area, in a fake browser with a fake server shaped as the contract writes it (area key `capability.credential_reminders`, payload
 * `{expiring_days: n, reminder_days: [n, ...]}`, a preview with `expiring_days`, `reminder_days` and `examples: [{days_left, state, reminder}]` and no leave types, errors under
 * `expiring_days`, `reminder_days` and `reminder_days.0` to `reminder_days.3`). The screen is the one Leave policy and the other areas use; what is checked here is what is the area's
 * own: the one group, the expiring-soon box, the one to four reminder boxes with their buttons, what the server lists, the sentence next to each box, the worked examples, saving the
 * starting values, and that nothing about leave leaks in. The fake server works each example out from the days it is given: the screen itself never turns a number of days into a state.
 */

const KEY = 'capability.credential_reminders'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('expiring_days', { unit: 'days', min: 7, max: 365, default: 90 }),
  setting('reminder_days', { type: 'list', unit: 'days', min: 1, max: 365, default: [90, 60, 30] }),
]

interface Rule {
  expiring_days: number
  reminder_days: number[]
}

const rule = (expiring: number, ...reminders: number[]): Rule => ({ expiring_days: expiring, reminder_days: reminders })

const SAVED = rule(45, 60, 14)
const TODAYS = rule(90, 90, 60, 30)

const words = (days: number[]) => (days.length <= 1 ? days.join('') : `${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}`)

function ruleSentences(value: Rule) {
  return [
    { key: 'expiring_days', label: 'Expiring soon', sentence: `A credential reads as expiring soon ${value.expiring_days} days before it lapses.`, short: `${value.expiring_days} days` },
    { key: 'reminder_days', label: 'Reminders', sentence: `People are reminded ${words(value.reminder_days)} days before.`, short: words(value.reminder_days) },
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
    module: 'competency',
    title: 'Credential reminders',
    purpose: 'How many days before a credential lapses it reads as expiring soon and people are reminded.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

const EXAMPLE_DAYS = [100, 75, 45, 20, 5]

/** What a credential with this many days left is, and which reminder it is in, as the fake SERVER works it out from the days it is given. The screen under test has no such function. */
function exampleOf(daysLeft: number, value: Rule) {
  const crossed = value.reminder_days.filter((day) => daysLeft <= day)

  return { days_left: daysLeft, state: daysLeft <= value.expiring_days ? 'expiring' : 'compliant', reminder: crossed.length > 0 ? Math.min(...crossed) : null }
}

/** What the server sends for a payload: the sentences, the two numbers, and a worked example for five credentials. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: null,
      expiring_days: value.expiring_days,
      reminder_days: value.reminder_days,
      examples: EXAMPLE_DAYS.map((daysLeft) => exampleOf(daysLeft, value)),
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const expiring = (e: Opened) => e.field('expiring_days') as HTMLInputElement
const reminder = (e: Opened, index: number) => e.field(`reminder_days.${index}`) as HTMLInputElement
const reminderBoxes = (e: Opened) => Array.from(e.root().querySelectorAll('input[data-field^="reminder_days."]')) as HTMLInputElement[]
const reminderValues = (e: Opened) => reminderBoxes(e).map((box) => box.value)
const add = (e: Opened) => e.named('Add a reminder') as HTMLButtonElement | null
const remove = (e: Opened, position: number) => e.named(`Remove reminder ${position}`) as HTMLButtonElement | null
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
const itemOf = (box: HTMLElement) => box.closest('li') as HTMLElement

describe('credential reminders: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Credential reminders')
    assert.match(e.text(), /How many days before a credential lapses it reads as expiring soon and people are reminded\./)
    assert.deepEqual(groups(e), ['Credential reminders'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the expiring-soon box and one box for each reminder, with their numbers, their names and their unit', async () => {
    const e = await open()
    const boxes = e.k.all('input[data-field]') as HTMLInputElement[]
    assert.equal(boxes.length, 3, 'one box for the expiring-soon day and one for each of the two reminders')

    assert.equal(expiring(e).value, '45')
    assert.equal(expiring(e).getAttribute('aria-label'), 'Show as expiring soon this many days before it lapses')
    assert.match(textOf(rowOf(expiring(e))), /^Show as expiring soon this many days before it lapses/)
    assert.equal(textOf(expiring(e).parentElement), 'days', 'the unit is beside the box')

    assert.deepEqual(reminderValues(e), ['60', '14'])
    assert.equal(reminder(e, 0).getAttribute('aria-label'), 'Remind people this many days before, reminder 1')
    assert.equal(reminder(e, 1).getAttribute('aria-label'), 'Remind people this many days before, reminder 2')
    assert.match(textOf(rowOf(reminder(e, 0))), /^Remind people this many days before/)
    assert.equal(textOf(reminder(e, 1).parentElement), 'days')
  })

  it('says what is allowed next to each setting', async () => {
    const e = await open()
    assert.match(e.text(), /Use a whole number from 7 to 365\./)
    assert.match(e.text(), /Use whole numbers from 1 to 365, largest first, up to 4 reminders\. A requirement with its own reminder day keeps it\./)

    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('expiring_days', { min: 14, max: 180, default: 90 }), setting('reminder_days', { min: 2, max: 120, default: [90, 60, 30] })] }))
    assert.match(other.text(), /Use a whole number from 14 to 180\./)
    assert.match(other.text(), /Use whole numbers from 2 to 120, largest first/)
  })

  it('says "day" for one and "days" for the rest', async () => {
    const one = await open(detailOf(rule(7, 1)))
    assert.equal(textOf(reminder(one, 0).parentElement), 'day')
    assert.equal(textOf(expiring(one).parentElement), 'days')
    await disposeAll()

    const many = await open()
    assert.equal(textOf(reminder(many, 0).parentElement), 'days')
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    assert.ok(add(none) === null, 'no button to add a reminder')
    await disposeAll()

    const onlyExpiring = await open(detailOf(SAVED, { settings: [setting('expiring_days', { min: 7, max: 365, default: 90 })] }))
    assert.equal(onlyExpiring.k.all('input[data-field]').length, 1)
    assert.equal(expiring(onlyExpiring).value, '45')
    assert.ok(add(onlyExpiring) === null, 'no reminders listed, no way to add one')
    await onlyExpiring.typeDays('expiring_days', '30')
    await onlyExpiring.quiet(100)
    await onlyExpiring.press('Save')
    assert.deepEqual(sentChange(onlyExpiring).payload, { expiring_days: 30 }, 'only what is listed is sent')
    await disposeAll()

    const onlyReminders = await open(detailOf(SAVED, { settings: [setting('reminder_days', { min: 1, max: 365, default: [90, 60, 30] })] }))
    assert.equal(onlyReminders.k.all('input[data-field]').length, 2)
    assert.ok(onlyReminders.k.all('input[data-field="expiring_days"]').length === 0, 'no expiring-soon box')
    await onlyReminders.typeDays('reminder_days.1', '10')
    await onlyReminders.quiet(100)
    await onlyReminders.press('Save')
    assert.deepEqual(sentChange(onlyReminders).payload, { reminder_days: [60, 10] })
  })

  it('keeps each number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await e.typeDays('expiring_days', '60')
    assert.equal(expiring(e).value, '60')
    await e.typeDays('expiring_days', '60.5')
    assert.equal(expiring(e).value, '60', 'half a day is not a window')
    await e.typeDays('reminder_days.0', 'abc')
    assert.equal(reminder(e, 0).value, '60')
    await e.typeDays('reminder_days.1', '10')
    assert.equal(reminder(e, 1).value, '10')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(60, 60, 10))
  })

  it('does not let a box be left empty: it shows the rule’s number again when it loses focus, and nothing has changed', async () => {
    const e = await open()
    await e.typeDays('reminder_days.1', '')
    await e.quiet(100)
    assert.equal(reminder(e, 1).value, '', 'the box may be empty while the person types')
    assert.equal(e.save().disabled, true, 'an empty box is not a change')

    await e.k.act(async () => {
      reminder(e, 1).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      reminder(e, 1).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(reminder(e, 1).value, '14', 'on leaving the box it shows the rule’s number again')
  })

  it('has the screen’s forty-pixel box on every number, the buttons’ height, and a name on each', async () => {
    const e = await open()
    for (const box of [expiring(e), ...reminderBoxes(e)]) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
    for (const button of [add(e), remove(e, 1), remove(e, 2)]) {
      assert.ok(button, 'the button is there')
      assert.match(button.className, /(^|\s)min-h-10(\s|$)/, 'a thumb can reach it')
    }
    assert.equal(textOf(remove(e, 1)), 'Remove', 'the word on the button')
  })

  it('lets a person who may only look see the numbers and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    assert.equal(expiring(e).disabled, true)
    assert.deepEqual(reminderBoxes(e).map((box) => box.disabled), [true, true])
    assert.ok(add(e) === null && remove(e, 1) === null, 'no buttons to change the list with')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('credential reminders: the boxes of the reminders', () => {
  afterEach(disposeAll)

  it('adds a box at the end that starts below the last day, and puts the cursor in it', async () => {
    const e = await open()
    await e.press('Add a reminder')
    assert.deepEqual(reminderValues(e), ['60', '14', '7'], 'half of 14')
    assert.equal(reminder(e, 2).getAttribute('aria-label'), 'Remind people this many days before, reminder 3')
    assert.ok(e.doc().activeElement === reminder(e, 2), 'focus is in the new box, not at the top of the page')
    assert.equal(e.save().disabled, false, 'a new box is a change')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(45, 60, 14, 7))
  })

  it('stops at four boxes, keeps the button where it is, and says it is off', async () => {
    const e = await open(detailOf(rule(90, 90, 60, 30)))
    await e.press('Add a reminder')
    assert.equal(reminderBoxes(e).length, 4)
    assert.equal(add(e)!.disabled, true, 'four is the most')
    assert.deepEqual(reminderValues(e), ['90', '60', '30', '15'])
    assert.match(e.text(), /up to 4 reminders/)
  })

  it('takes a box out, and the boxes after it show the numbers that moved up', async () => {
    const e = await open(detailOf(rule(90, 90, 60, 30)))
    await e.press('Remove reminder 2')
    assert.deepEqual(reminderValues(e), ['90', '30'], 'the middle one is gone and the last has moved up')
    assert.ok(e.doc().activeElement === reminder(e, 0), 'focus goes to the box before the one taken out')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(90, 90, 30))
  })

  it('takes the first box out and keeps focus in the list', async () => {
    const e = await open(detailOf(rule(90, 90, 60, 30)))
    await e.press('Remove reminder 1')
    assert.deepEqual(reminderValues(e), ['60', '30'])
    assert.ok(e.doc().activeElement === reminder(e, 0), 'focus goes to the box that is now first')
  })

  it('keeps one box: the last cannot be taken out', async () => {
    const e = await open(detailOf(rule(45, 60)))
    assert.deepEqual(reminderValues(e), ['60'])
    assert.equal(remove(e, 1)!.disabled, true, 'a rule has at least one reminder')
    assert.equal(add(e)!.disabled, false)
  })

  it('does not take focus from where a person is when the list changes from outside', async () => {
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
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, TODAYS, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.deepEqual(reminderValues(e), ['90', '60', '30'], 'the earlier rule has three boxes')
    assert.ok(!reminderBoxes(e).some((box) => e.doc().activeElement === box), 'no box was given focus by a change the person did not make with the buttons')
  })
})

describe('credential reminders: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and the five worked examples, each with the state and the reminder the server gave', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /A credential reads as expiring soon 45 days before it lapses\./)
    assert.match(text, /People are reminded 60 and 14 days before\./)
    assert.match(text, /A credential with 100 days left reads as compliant\. No reminder applies yet\./)
    assert.match(text, /A credential with 75 days left reads as compliant\. No reminder applies yet\./)
    assert.match(text, /A credential with 45 days left reads as expiring soon\. The 60-day reminder applies to it\./)
    assert.match(text, /A credential with 20 days left reads as expiring soon\. The 60-day reminder applies to it\./)
    assert.match(text, /A credential with 5 days left reads as expiring soon\. The 14-day reminder applies to it\./)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed, and each example moves to what the server says', async () => {
    const e = await open()
    await e.typeDays('expiring_days', '100')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A credential reads as expiring soon 100 days before it lapses\./)
    assert.match(text, /A credential with 100 days left reads as expiring soon\./)
    assert.match(text, /A credential with 75 days left reads as expiring soon\. No reminder applies yet\./, 'inside the new window, and before the first reminder')
    assert.doesNotMatch(text, /A credential with 100 days left reads as compliant/)
  })

  it('follows a box added or taken out', async () => {
    const e = await open()
    await e.press('Add a reminder')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /People are reminded 60, 14 and 7 days before\./)
    assert.match(textOf(panel(e)), /A credential with 5 days left reads as expiring soon\. The 7-day reminder applies to it\./)

    await e.press('Remove reminder 1')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /People are reminded 14 and 7 days before\./)
    assert.match(textOf(panel(e)), /A credential with 45 days left reads as expiring soon\. No reminder applies yet\./)
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, rule(45, 14, 7), 'the server is asked about the list on screen')
  })

  it('never works a state or a reminder out itself: what the server sent is shown as it was sent', async () => {
    // The server says 100 days left is "expiring" with a 120-day reminder, and 3 days left is "non_compliant", on purpose: that is what is read.
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: [{ days_left: 100, state: 'expiring', reminder: 120 }, { days_left: 3, state: 'non_compliant', reminder: null }, { days_left: 8, state: 'Whatever The Server Says', reminder: 7 }] }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A credential with 100 days left reads as expiring soon\. The 120-day reminder applies to it\./)
    assert.match(text, /A credential with 3 days left reads as not compliant\. No reminder applies yet\./)
    assert.match(text, /A credential with 8 days left reads as whatever the server says\. The 7-day reminder applies to it\./)
  })

  it('says "1 day" for one day left', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, examples: [{ days_left: 1, state: 'expiring', reminder: 14 }] } } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(e)), /A credential with 1 day left reads as expiring soon\./)
  })

  it('offers no "Show for": the days are the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
    assert.match(textOf(panel(e)), /A credential with 5 days left reads as expiring soon\./, 'the examples are there for everyone')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    const buttons = Array.from(dialog(e)!.querySelectorAll('button')).map(textOf)
    assert.ok(buttons.includes('Use this again'), 'and a change can still be brought back')
  })

  it('shows one line on a phone until the panel is opened, and then the examples', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: A credential reads as expiring soon 45 days before it lapses\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /A credential with 5 days left reads as expiring soon\. The 14-day reminder applies to it\./)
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
    assert.match(text, /A credential reads as expiring soon 45 days before it lapses\./)
    assert.doesNotMatch(text, /A credential with/)
  })
})

describe('credential reminders: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the reminder it is about, as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const days = (body.payload as unknown as Rule).reminder_days
          if (days[1] >= days[0]) throw refusal({ 'reminder_days.1': 'Each reminder must be fewer days than the one before.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('reminder_days.1', '90')
    await e.quiet(150)

    assert.match(textOf(itemOf(reminder(e, 1))), /Each reminder must be fewer days than the one before\./)
    assert.doesNotMatch(textOf(itemOf(reminder(e, 0))), /Each reminder must be/, 'only under the box it is about')
    assert.equal(reminder(e, 1).getAttribute('aria-invalid'), 'true')
    assert.equal(reminder(e, 0).getAttribute('aria-invalid'), null)
    const described = reminder(e, 1).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Each reminder must be fewer days than the one before\./, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('reminder_days.1', '10')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Each reminder must be fewer days/)
    assert.equal(e.save().disabled, false)
  })

  it('puts a sentence about the first reminder under the first box, and one about the expiring-soon day under that box', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const value = body.payload as unknown as Rule
          if (value.reminder_days[0] > value.expiring_days) {
            throw refusal({ 'reminder_days.0': 'The first reminder cannot be later than the day it reads as expiring soon.', expiring_days: 'Enter a whole number from 7 to 365.' })
          }
          return previewOf(body)
        },
      },
    })
    await e.typeDays('reminder_days.0', '80')
    await e.quiet(150)

    assert.match(textOf(itemOf(reminder(e, 0))), /The first reminder cannot be later than the day it reads as expiring soon\./)
    assert.match(textOf(rowOf(expiring(e))), /Enter a whole number from 7 to 365\./)
    assert.equal(expiring(e).getAttribute('aria-invalid'), 'true')
    assert.equal(reminder(e, 0).getAttribute('aria-invalid'), 'true')
  })

  it('puts a sentence about the list as a whole under the list, and not under one box', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).reminder_days.length === 3) throw refusal({ reminder_days: 'Use one to four reminders, each fewer days than the one before.' })
          return previewOf(body)
        },
      },
    })
    await e.press('Add a reminder')
    await e.quiet(150)

    const row = rowOf(reminder(e, 0))
    assert.match(textOf(row), /Use one to four reminders, each fewer days than the one before\./)
    assert.ok(reminderBoxes(e).every((box) => !/Use one to four reminders/.test(textOf(itemOf(box)))), 'not inside any one box’s own place')
    assert.equal(e.save().disabled, true)
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'reminder_days.1': 'Each reminder must be fewer days than the one before.', 'reminder_days.2': 'Each reminder must be fewer days than the one before.' }) } } })
    await e.typeDays('reminder_days.1', '70')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule(45, 60, 70), 'it was sent, not stopped on the screen')
    assert.match(textOf(itemOf(reminder(e, 1))), /Each reminder must be fewer days than the one before\./)
    assert.equal(reminder(e, 1).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === reminder(e, 1), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Each reminder must be fewer days than the one before\./)
    assert.equal(reminder(e, 1).value, '70', 'what was typed is kept')
  })

  it('puts the cursor in the first reminder when the server names the list and no box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ reminder_days: 'Use one to four reminders.' }) } } })
    await e.typeDays('expiring_days', '50')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(reminder(e, 0))), /Use one to four reminders\./)
    assert.ok(e.doc().activeElement === reminder(e, 0), 'the first box takes the cursor')
  })

  it('puts a refused expiring-soon day under its box and puts the cursor there', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ expiring_days: 'Enter a whole number from 7 to 365.' }) } } })
    await e.typeDays('expiring_days', '3')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule(3, 60, 14), 'a number the server will refuse is sent so it can say why')
    assert.match(textOf(rowOf(expiring(e))), /Enter a whole number from 7 to 365\./)
    assert.ok(e.doc().activeElement === expiring(e))
    assert.equal(expiring(e).value, '3')
  })
})

describe('credential reminders: saving', () => {
  afterEach(disposeAll)

  it('saves the numbers as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('expiring_days', '60')
    await e.typeDays('reminder_days.0', '30')
    await e.typeDays('reminder_days.1', '7')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(60, 30, 7), effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(expiring(e).value, '60', 'the form does not flip back to the old number')
    assert.deepEqual(reminderValues(e), ['30', '7'])
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('expiring_days', '50')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Reminders already sent are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('expiring_days', '50')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Reminders already sent are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation save the starting values as its own rule, which is what lets it keep them', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a credential reads as expiring soon 90 days before it lapses, and people are reminded 90, 60 and 30 days before\./)
    assert.equal(expiring(e).value, '90')
    assert.deepEqual(reminderValues(e), ['90', '60', '30'])
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: TODAYS, effective_from: TODAY })
  })

  it('asks the server what the starting values do, so a first-time screen has examples', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, TODAYS)
    assert.match(textOf(panel(e)), /A credential with 75 days left reads as expiring soon\. The 90-day reminder applies to it\./)
  })

  it('starts a first rule today, and typing a number or adding a reminder is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('expiring_days', '60')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(60, 90, 60, 30))
    await disposeAll()

    const added = await open(detailOf(null))
    await added.press('Add a reminder')
    assert.doesNotMatch(added.text(), /Nothing is saved yet/)
    assert.equal(added.save().disabled, false)
  })

  it('starts from the server’s own numbers when it lists other ones', async () => {
    const e = await open(detailOf(null, { settings: [setting('expiring_days', { min: 7, max: 365, default: 60 }), setting('reminder_days', { min: 1, max: 365, default: [60, 14] })] }))
    assert.equal(expiring(e).value, '60')
    assert.deepEqual(reminderValues(e), ['60', '14'])
    assert.match(e.text(), /a credential reads as expiring soon 60 days before it lapses, and people are reminded 60 and 14 days before/)
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(e.named('Use these values') === null, 'no button to choose with')
  })

  it('brings an earlier change back into the form from the history, boxes and all, and does not save it by itself', async () => {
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
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, TODAYS, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(expiring(e).value, '90')
    assert.deepEqual(reminderValues(e), ['90', '60', '30'], 'three boxes again')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('credential reminders: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Capability area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'competency', title: 'Credential reminders', purpose: 'How many days before a credential lapses it reads as expiring soon and people are reminded.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Capability'), `chips: ${chips.join(', ')}`)

    await e.press('Capability')
    assert.match(e.text(), /Credential reminders/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Credential reminders')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('credential reminders: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|expiring_days|reminder_days|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(rule(7, 1))), 'one day')
    await disposeAll()
    check(await open(detailOf(rule(90, 90, 60, 30, 14))), 'four reminders')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'reminder_days.1': 'Each reminder must be fewer days than the one before.' }) } } })
    await refused.typeDays('reminder_days.1', '70')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the buttons, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })

  it('gives every Remove button its own name, so a screen reader can tell them apart', async () => {
    const e = await open(detailOf(rule(90, 90, 60, 30)))
    const names = Array.from(e.doc().querySelectorAll('button')).map((button) => button.getAttribute('aria-label') ?? textOf(button)).filter((name) => name.startsWith('Remove'))
    assert.deepEqual(names, ['Remove reminder 1', 'Remove reminder 2', 'Remove reminder 3'])
  })
})
