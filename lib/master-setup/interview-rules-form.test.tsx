import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Interview rules", the fifteenth area, in a fake browser with a fake server shaped as the area writes it (key `talent.interview_rules`, a payload of ten keys that is always sent whole, a
 * preview with `examples: [{key, at, sentence}]` and no leave types, errors under the ten paths). The screen is the one Leave policy and the other areas use; what is checked here is what is
 * the area's own: the three groups, the choice of who reads the others' scorecards and what "Always" says, the seven number boxes with their units, the two time boxes, what the server lists,
 * the sentence next to each box, the server's worked sentences, saving the starting values, and that nothing about leave leaks in. The fake server writes each worked sentence from the rules
 * it is given: the screen itself never adds hours to a time.
 */

const KEY = 'talent.interview_rules'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const WORDS = [
  { value: 'after_own', label: 'After they have submitted their own' },
  { value: 'never', label: 'Never: each person writes alone and only HR reads them all' },
  { value: 'always', label: 'Always' },
]

const SETTINGS: AreaSetting[] = [
  setting('scorecard_visibility', { label: "Who can read the other interviewers' scorecards", type: 'choice', default: 'after_own', options: WORDS, help: 'The first choice is the one we recommend.' }),
  setting('edit_window_hours', { label: 'Hours a submitted scorecard can still be changed', unit: 'hours', min: 1, max: 168, default: 24, help: 'After this the scorecard is locked.' }),
  setting('overdue_after_hours', { label: 'Hours after an interview before a missing scorecard is overdue', unit: 'hours', min: 1, max: 720, default: 24 }),
  setting('first_after_minutes', { label: 'Send the first reminder this long after the interview ends', unit: 'minutes', min: 0, max: 1440, default: 60, help: 'Use 0 to remind as soon as the interview ends.' }),
  setting('repeat_every_hours', { label: 'Then remind again every', unit: 'hours', min: 1, max: 168, default: 24 }),
  setting('max', { label: 'Most reminders for one scorecard', unit: 'reminders', min: 0, max: 30, default: 7, help: 'Use 0 to send none.' }),
  setting('window_start', { label: 'Send reminders from', type: 'time', default: '08:00' }),
  setting('window_end', { label: 'Send reminders until', type: 'time', default: '20:00', help: 'The hours may go past midnight.' }),
  setting('manual_nudge_hours', { label: 'Hours before HR can remind the same person again', unit: 'hours', min: 1, max: 168, default: 6 }),
  setting('guest_access_days', { label: 'Days an outside guest can open an interview after it ends', unit: 'days', min: 1, max: 30, default: 3 }),
]

interface Rule {
  scorecard_visibility: string
  edit_window_hours: number
  overdue_after_hours: number
  first_after_minutes: number
  repeat_every_hours: number
  max: number
  window_start: string
  window_end: string
  manual_nudge_hours: number
  guest_access_days: number
}

const SAVED: Rule = {
  scorecard_visibility: 'never',
  edit_window_hours: 48,
  overdue_after_hours: 12,
  first_after_minutes: 30,
  repeat_every_hours: 12,
  max: 3,
  window_start: '09:00',
  window_end: '17:30',
  manual_nudge_hours: 2,
  guest_access_days: 10,
}

const TODAYS: Rule = { scorecard_visibility: 'after_own', edit_window_hours: 24, overdue_after_hours: 24, first_after_minutes: 60, repeat_every_hours: 24, max: 7, window_start: '08:00', window_end: '20:00', manual_nudge_hours: 6, guest_access_days: 3 }

const ORDER = ['scorecard_visibility', 'edit_window_hours', 'overdue_after_hours', 'first_after_minutes', 'repeat_every_hours', 'max', 'window_start', 'window_end', 'manual_nudge_hours', 'guest_access_days']

const rule = (over: Partial<Rule> = {}): Rule => ({ ...SAVED, ...over })

function ruleSentences(value: Rule) {
  const first = `Interviewers ${value.scorecard_visibility === 'never' ? 'never' : 'can'} read the others' scorecards.`
  const amend = `A submitted scorecard can be changed for ${value.edit_window_hours} hours.`

  return [
    { key: 'visibility', label: 'Other scorecards', sentence: first, short: first },
    { key: 'amend', label: 'Changing a scorecard', sentence: amend, short: amend },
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
    module: 'talent',
    title: 'Interview rules',
    purpose: 'How interview scorecards are asked for, read and changed, and how long an outside guest can open an interview.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the server sends for a payload: the sentences, and worked sentences about one typical interview, written from the rules it is given. The screen under test has no such function. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: null,
      leave_types: [],
      rules: value,
      examples: [
        { key: 'amend', at: '2026-12-22 11:30', sentence: `A scorecard handed in at 11:30 AM can be changed until ${value.edit_window_hours} hours later.` },
        { key: 'reminders', at: null, times: [], sentence: value.max === 0 ? 'No reminder is sent for this interview.' : `Up to ${value.max} reminders are sent, from ${value.window_start} to ${value.window_end}.` },
        { key: 'guests', at: '2026-12-25 11:00', sentence: `An outside guest can open this interview for ${value.guest_access_days} days.` },
      ],
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const box = (e: Opened, path: string) => e.field(path) as HTMLInputElement
const radios = (e: Opened) => Array.from(e.root().querySelectorAll('input[type="radio"]')) as HTMLInputElement[]
const chosen = (e: Opened) => radios(e).find((radio) => radio.checked)?.value
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: Record<string, unknown>; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const rowOf = (element: HTMLElement) => element.closest('.grid') as HTMLElement
const unitOf = (element: HTMLElement) => textOf(element.parentElement)
const typeTime = async (e: Opened, path: string, value: string) => {
  await typeInto(e.k, e.field(path), value)
  await e.quiet(40)
}
const note = (e: Opened) => e.k.all('[role="status"]').map(textOf).filter((text) => /ratings/.test(text))

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')

describe('interview rules: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and three groups, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Interview rules')
    assert.match(e.text(), /How interview scorecards are asked for, read and changed, and how long an outside guest can open an interview\./)
    assert.deepEqual(groups(e), ['Scorecards', 'Reminders', 'Outside guests'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'three groups, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the choice with the server’s words, the saved one chosen, and a name for the group', async () => {
    const e = await open()
    assert.deepEqual(radios(e).map((radio) => textOf(radio.closest('label'))), WORDS.map((word) => word.label))
    assert.deepEqual(radios(e).map((radio) => radio.value), ['after_own', 'never', 'always'])
    assert.equal(chosen(e), 'never')
    assert.ok(box(e, 'scorecard_visibility').checked, 'the field path is on the chosen word, where focus goes')

    const fieldset = e.root().querySelector('fieldset') as HTMLElement
    assert.equal(textOf(e.k.one(`[id="${fieldset.getAttribute('aria-labelledby')}"]`)), "Who can read the other interviewers' scorecards")
  })

  it('draws a box for each number with its value, its name and its unit, and a time box for each of the two hours', async () => {
    const e = await open()
    const expected: Array<[string, string, string, string]> = [
      ['edit_window_hours', '48', 'Hours a submitted scorecard can still be changed', 'hours'],
      ['overdue_after_hours', '12', 'Hours after an interview before a missing scorecard is overdue', 'hours'],
      ['first_after_minutes', '30', 'Send the first reminder this long after the interview ends', 'minutes'],
      ['repeat_every_hours', '12', 'Then remind again every', 'hours'],
      ['max', '3', 'Most reminders for one scorecard', 'reminders'],
      ['manual_nudge_hours', '2', 'Hours before HR can remind the same person again', 'hours'],
      ['guest_access_days', '10', 'Days an outside guest can open an interview after it ends', 'days'],
    ]

    for (const [path, value, label, unit] of expected) {
      assert.equal(box(e, path).value, value, path)
      assert.equal(box(e, path).getAttribute('aria-label'), label, path)
      assert.equal(unitOf(box(e, path)), unit, `${path}: the unit is beside the box`)
      assert.match(box(e, path).className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
    }

    assert.equal(box(e, 'window_start').type, 'time')
    assert.equal(box(e, 'window_start').value, '09:00')
    assert.equal(box(e, 'window_start').getAttribute('aria-label'), 'Send reminders from')
    assert.equal(box(e, 'window_end').value, '17:30')
    assert.equal(box(e, 'window_end').getAttribute('aria-label'), 'Send reminders until')
    assert.equal(e.k.all('input[data-field]').length, 10, 'the nine boxes and the chosen word carry a field path, so a refused save can put focus on each')
  })

  it('says "hour", "minute", "reminder" and "day" for one', async () => {
    const e = await open(detailOf(rule({ edit_window_hours: 1, first_after_minutes: 1, max: 1, guest_access_days: 1 })))
    assert.deepEqual(['edit_window_hours', 'first_after_minutes', 'max', 'guest_access_days'].map((path) => unitOf(box(e, path))), ['hour', 'minute', 'reminder', 'day'])
    assert.equal(unitOf(box(e, 'overdue_after_hours')), 'hours')
  })

  it('says what is allowed next to each number, and adds the server’s own help', async () => {
    const e = await open()
    assert.match(textOf(rowOf(box(e, 'edit_window_hours'))), /Use a whole number from 1 to 168\. After this the scorecard is locked\./)
    assert.match(textOf(rowOf(box(e, 'first_after_minutes'))), /Use a whole number from 0 to 1440\. Use 0 to remind as soon as the interview ends\./)
    assert.match(textOf(rowOf(box(e, 'window_end'))), /The hours may go past midnight\./)
    assert.match(textOf(rowOf(box(e, 'scorecard_visibility'))), /The first choice is the one we recommend\./, 'the choice has the server’s help too, and no number to bound')
    assert.doesNotMatch(textOf(rowOf(box(e, 'scorecard_visibility'))), /Use a whole number/)
  })

  it('takes the bounds the server lists', async () => {
    const e = await open(detailOf(SAVED, { settings: SETTINGS.map((one) => (one.key === 'guest_access_days' ? { ...one, min: 2, max: 14 } : one)) }))
    assert.match(textOf(rowOf(box(e, 'guest_access_days'))), /Use a whole number from 2 to 14\./)
  })

  it('shows only what the server lists, and sends only that', async () => {
    const some = SETTINGS.filter((one) => ['edit_window_hours', 'guest_access_days'].includes(one.key))
    const e = await open(detailOf(SAVED, { settings: some }))

    assert.deepEqual(groups(e), ['Scorecards', 'Outside guests'], 'a group with nothing in it is not drawn')
    assert.equal(e.k.all('input[data-field]').length, 2)
    assert.equal(radios(e).length, 0)
    await e.typeDays('guest_access_days', '5')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { edit_window_hours: 48, guest_access_days: 5 }, 'only what is listed is sent')
  })

  it('draws nothing for a choice the server sends no words for, and says when there is nothing to set', async () => {
    const noWords = await open(detailOf(SAVED, { settings: SETTINGS.map((one) => (one.key === 'scorecard_visibility' ? { ...one, options: [] } : one)) }))
    assert.equal(radios(noWords).length, 0, 'the words are the server’s: none are made up here')
    assert.equal(noWords.k.all('input[data-field]').length, 9)
    await disposeAll()

    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps each number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await e.typeDays('edit_window_hours', '72')
    assert.equal(box(e, 'edit_window_hours').value, '72')
    await e.typeDays('edit_window_hours', '72.5')
    assert.equal(box(e, 'edit_window_hours').value, '72', 'half an hour is not a window')
    await e.typeDays('max', 'abc')
    assert.equal(box(e, 'max').value, '3')
    await e.typeDays('max', '0')
    assert.equal(box(e, 'max').value, '0', 'none is a number here')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ edit_window_hours: 72, max: 0 }))
  })

  it('does not let a number box be left empty: it shows the rule’s number again when it loses focus, and nothing has changed', async () => {
    const e = await open()
    await e.typeDays('overdue_after_hours', '')
    await e.quiet(100)
    assert.equal(box(e, 'overdue_after_hours').value, '', 'the box may be empty while the person types')
    assert.equal(e.save().disabled, true, 'an empty box is not a change')

    await e.k.act(async () => {
      box(e, 'overdue_after_hours').dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      box(e, 'overdue_after_hours').dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(box(e, 'overdue_after_hours').value, '12', 'on leaving the box it shows the rule’s number again')
  })

  it('takes a time of day, and leaves the rule alone while a time is half typed', async () => {
    const e = await open()
    await typeTime(e, 'window_start', '10:15')
    assert.equal(box(e, 'window_start').value, '10:15')
    await typeTime(e, 'window_end', '')
    assert.equal(box(e, 'window_end').value, '', 'a box may be empty while the person types')
    assert.equal(e.save().disabled, false, 'the earlier change of the first time is still there')
    await e.k.act(async () => {
      box(e, 'window_end').dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      box(e, 'window_end').dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(box(e, 'window_end').value, '17:30', 'on leaving the box it shows the rule’s time again')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ window_start: '10:15' }), 'the half-typed time was never sent')
  })

  it('lets a person who may only look see the rules and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    assert.ok(e.k.all('input[data-field]').every((input) => (input as HTMLInputElement).disabled || (input as HTMLInputElement).type === 'radio'), 'every box is off')
    assert.ok(radios(e).every((radio) => radio.disabled))
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('interview rules: the choice and what "Always" says', () => {
  afterEach(disposeAll)

  it('changes the rule when another word is chosen, and sends the word', async () => {
    const e = await open()
    await e.choosing('After they have submitted their own')
    assert.equal(chosen(e), 'after_own')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ scorecard_visibility: 'after_own' }))
  })

  it('says in plain words what "Always" does to what people write, only while it is chosen', async () => {
    const e = await open()
    assert.deepEqual(note(e), [], 'not for the saved "Never"')

    await e.choosing('Always')
    assert.equal(note(e).length, 1)
    assert.match(note(e)[0], /Everyone on the panel will see each other’?'?s? ratings before they write their own\. That is known to make people copy each other, so the ratings stop being independent\./)
    assert.equal(e.k.all('[role="status"]').filter((el) => /ratings/.test(textOf(el))).length, 1, 'one note, announced politely')

    await e.choosing('Never: each person writes alone and only HR reads them all')
    assert.deepEqual(note(e), [], 'gone when another word is chosen')
  })

  it('says it too when a rule that was saved says "Always", and when the starting form does', async () => {
    const saved = await open(detailOf(rule({ scorecard_visibility: 'always' })))
    assert.equal(note(saved).length, 1)
    await disposeAll()

    const none = await open(detailOf(null, { settings: SETTINGS.map((one) => (one.key === 'scorecard_visibility' ? { ...one, default: 'always' } : one)) }))
    assert.equal(note(none).length, 1)
  })

  it('gives the choice a field path, so a refused save can put focus on it', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ scorecard_visibility: 'Choose who can read the other interviewers’ scorecards.' }) } } })
    await e.choosing('Always')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(box(e, 'scorecard_visibility'))), /Choose who can read the other interviewers’ scorecards\./)
    assert.ok(e.doc().activeElement === box(e, 'scorecard_visibility'), 'focus is on the chosen word')
  })
})

describe('interview rules: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and its worked sentences, as it wrote them, in its order', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Interviewers never read the others' scorecards\./)
    assert.match(text, /A scorecard handed in at 11:30 AM can be changed until 48 hours later\./)
    assert.match(text, /Up to 3 reminders are sent, from 09:00 to 17:30\./)
    assert.match(text, /An outside guest can open this interview for 10 days\./)
    assert.ok(text.indexOf('A scorecard handed in') < text.indexOf('Up to 3 reminders') && text.indexOf('Up to 3 reminders') < text.indexOf('An outside guest'), 'in the server’s order')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed, and shows what the server says about it', async () => {
    const e = await open()
    await e.typeDays('max', '0')
    await e.typeDays('edit_window_hours', '100')
    await e.quiet(150)

    assert.match(textOf(panel(e)), /A scorecard handed in at 11:30 AM can be changed until 100 hours later\./)
    assert.match(textOf(panel(e)), /No reminder is sent for this interview\./)
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, rule({ edit_window_hours: 100, max: 0 }), 'the server is asked about the rules on screen')
  })

  it('never works a time out: what the server wrote is shown as it was written', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, examples: [{ key: 'reminders', at: null, sentence: 'Reminders are sent on Mon 1 Jun at 3:15 PM, whatever the numbers say.' }] } } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(e)), /Reminders are sent on Mon 1 Jun at 3:15 PM, whatever the numbers say\./)
  })

  it('offers no "Show for": the rules are the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))))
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
    assert.match(text, /Interviewers never read the others' scorecards\./)
    assert.doesNotMatch(text, /A scorecard handed in/)
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    const dialog = e.k.one('[role="dialog"]')!
    assert.ok(dialog.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog) === null, 'no year to see')
  })
})

describe('interview rules: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box it is about, as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const value = body.payload as unknown as Rule
          if (value.edit_window_hours > 168) throw refusal({ edit_window_hours: 'Enter the number of hours, a whole number from 1 to 168.', window_end: 'Enter the time reminders stop, on the 24-hour clock, like 20:00.' })

          return previewOf(body)
        },
      },
    })
    await e.typeDays('edit_window_hours', '500')
    await e.quiet(150)

    assert.match(textOf(rowOf(box(e, 'edit_window_hours'))), /Enter the number of hours, a whole number from 1 to 168\./)
    assert.match(textOf(rowOf(box(e, 'window_end'))), /Enter the time reminders stop, on the 24-hour clock, like 20:00\./)
    assert.doesNotMatch(textOf(rowOf(box(e, 'overdue_after_hours'))), /Enter the number of hours/, 'only under the box it is about')
    assert.equal(box(e, 'edit_window_hours').getAttribute('aria-invalid'), 'true')
    assert.equal(box(e, 'window_end').getAttribute('aria-invalid'), 'true')
    assert.equal(box(e, 'overdue_after_hours').getAttribute('aria-invalid'), null)
    const described = box(e, 'edit_window_hours').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Enter the number of hours/, 'read with the box')
    assert.equal(e.save().disabled, true)

    await e.typeDays('edit_window_hours', '50')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter the number of hours, a whole number from 1 to 168/)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ guest_access_days: 'Enter the number of days, a whole number from 1 to 30.' }) } } })
    await e.typeDays('guest_access_days', '99')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule({ guest_access_days: 99 }), 'a number the server will refuse is sent so it can say why')
    assert.match(textOf(rowOf(box(e, 'guest_access_days'))), /Enter the number of days, a whole number from 1 to 30\./)
    assert.equal(box(e, 'guest_access_days').getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === box(e, 'guest_access_days'), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Enter the number of days, a whole number from 1 to 30\./)
    assert.equal(box(e, 'guest_access_days').value, '99', 'what was typed is kept')
  })

  it('puts a refused time under its box too', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ window_start: 'Enter the time reminders may start, on the 24-hour clock, like 08:00.' }) } } })
    await typeTime(e, 'window_start', '07:00')
    await e.press('Save')

    assert.match(textOf(rowOf(box(e, 'window_start'))), /Enter the time reminders may start, on the 24-hour clock, like 08:00\./)
    assert.ok(e.doc().activeElement === box(e, 'window_start'))
  })
})

describe('interview rules: saving', () => {
  afterEach(disposeAll)

  it('saves every rule, all ten, in the order of the form, as the organisation’s own, from today, and says so', async () => {
    const e = await open()
    await e.typeDays('edit_window_hours', '60')
    await e.choosing('Always')
    await typeTime(e, 'window_end', '18:00')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule({ edit_window_hours: 60, scorecard_visibility: 'always', window_end: '18:00' }), effective_from: TODAY })
    assert.deepEqual(Object.keys(sentChange(e).payload), ORDER, 'the order of the form')
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(box(e, 'edit_window_hours').value, '60', 'the form does not flip back to the old number')
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Scorecards already submitted and reminders already sent are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles/)
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('max', '5')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('lets an organisation save the starting values as its own rules, which is what lets it keep them', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, everyone works with the rules shown here\./)
    assert.equal(chosen(e), 'after_own')
    assert.equal(box(e, 'edit_window_hours').value, '24')
    assert.equal(box(e, 'window_end').value, '20:00')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: TODAYS, effective_from: TODAY })
  })

  it('asks the server what the starting values do, so a first-time screen has worked sentences', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, TODAYS)
    assert.match(textOf(panel(e)), /An outside guest can open this interview for 3 days\./)
  })

  it('treats typing a number or choosing a word as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    await e.typeDays('max', '5')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...TODAYS, max: 5 })
    await disposeAll()

    const chose = await open(detailOf(null))
    await chose.choosing('Never: each person writes alone and only HR reads them all')
    assert.doesNotMatch(chose.text(), /Nothing is saved yet/)
    assert.equal(chose.save().disabled, false)
  })

  it('starts from the server’s own numbers when it lists other ones', async () => {
    const e = await open(detailOf(null, { settings: SETTINGS.map((one) => (one.key === 'edit_window_hours' ? { ...one, default: 36 } : one.key === 'scorecard_visibility' ? { ...one, default: 'never' } : one)) }))
    assert.equal(box(e, 'edit_window_hours').value, '36')
    assert.equal(chosen(e), 'never')
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(e.named('Use these values') === null, 'no button to choose with')
  })

  it('brings an earlier change back into the form from the history, and does not save it by itself', async () => {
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
    await e.press('Use the rules from 20 Mar again', e.k.one('[role="dialog"]')!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(box(e, 'edit_window_hours').value, '24')
    assert.equal(box(e, 'window_start').value, '08:00', 'a time comes back too')
    assert.equal(chosen(e), 'after_own')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('interview rules: the list and the console', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Interview rules', purpose: 'How interview scorecards are asked for, read and changed, and how long an outside guest can open an interview.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Talent'), `chips: ${chips.join(', ')}`)

    await e.press('Talent')
    assert.match(e.text(), /Interview rules/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Interview rules')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('interview rules: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|edit_window_hours|first_after_minutes|scorecard_visibility|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(rule({ scorecard_visibility: 'always' }))), 'the open choice')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ guest_access_days: 'Enter the number of days, a whole number from 1 to 30.' }) } } })
    await refused.typeDays('guest_access_days', '99')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the choice, the buttons, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const controls = Array.from(e.doc().body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control.closest('label') ?? control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })
})
