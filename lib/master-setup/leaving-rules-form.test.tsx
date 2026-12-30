import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult, SettingOption } from '@/types/master-setup'

/**
 * "Leaving the company", in a fake browser with a fake server shaped as the contract writes the area (area key `people.leaving_rules`; ONE saved version of THREE settings, all of which are
 * sent on every save: `access_grace_days`, `day_of_pay_basis`, `recover_unserved_notice`; a preview with three sentences and three worked examples `{key, at, sentence}`; errors under the box's
 * own path). The screen is the one Leave policy and the other areas use; what is checked here is what is the area's own: two groups and three boxes, what the server lists and says (its label, its
 * help, its words), the words of the contract when it says none, saving every box (0 days included), what else the saved rule holds, a box the server names, and that nothing about leave leaks in.
 */

const KEY = 'people.leaving_rules'

const DAYS_LABEL = 'Days a person can still open their payslips and documents after their last working day'
const DAYS_HELP = 'On their last working day they work as usual. The day after, they can open only their own payslips and documents. When these days are over their login is switched off, and payroll and the attendance grid stop listing them (they list only people whose login is on), so keep the days long enough to run the payroll of the last month. Use 0 to switch the login off the day after the last working day.'
const DAY_LABEL = "One day of pay is a month's pay divided by"
const DAY_HELP = 'The first choice is what payroll does today. This values one day in the draft final dues and in leave cash-in. Payroll itself is not changed: it pays by the days of the month.'
const NOTICE_LABEL = 'A person who resigns and does not serve all their notice'
const NOTICE_HELP = "While this is not decided, the draft final dues says it needs HR's input and the total stays open. A person whose job is ended by the organisation is never charged."

const DAY_OPTIONS: SettingOption[] = [
  { value: 'calendar_days', label: 'Every calendar day of the month (what payroll does today)' },
  { value: 'fixed_30', label: 'A fixed 30 days' },
  { value: 'shift_working_days', label: "The working days of the person's own shift" },
]
const NOTICE_OPTIONS: SettingOption[] = [
  { value: 'not_decided', label: 'Not decided yet: the draft final dues asks HR' },
  { value: 'none', label: 'They are not charged for the days missing' },
  { value: 'basic', label: 'They are charged the days missing, at their basic pay per day' },
]

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('access_grace_days', { label: DAYS_LABEL, help: DAYS_HELP, unit: 'days', min: 0, max: 365, default: 30 }),
  setting('day_of_pay_basis', { label: DAY_LABEL, help: DAY_HELP, type: 'choice', default: 'calendar_days', options: DAY_OPTIONS }),
  setting('recover_unserved_notice', { label: NOTICE_LABEL, help: NOTICE_HELP, type: 'choice', default: 'not_decided', options: NOTICE_OPTIONS }),
]

interface Rule {
  access_grace_days?: number
  day_of_pay_basis?: string
  recover_unserved_notice?: string
  [other: string]: unknown
}

const SAVED: Rule = { access_grace_days: 45, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' }

const DAY_WORDS: Record<string, string> = { calendar_days: 'every calendar day of the month', fixed_30: 'a fixed 30 days', shift_working_days: "the working days of the person's own shift" }
const NOTICE_WORDS: Record<string, string> = { not_decided: 'Notice that was not served is not decided yet, so the draft final dues asks HR.', none: 'A person is not charged for notice they did not serve.', basic: 'A person is charged the notice days missing, at their basic pay per day.' }

function ruleSentences(value: Rule) {
  const days = typeof value.access_grace_days === 'number' ? value.access_grace_days : 30
  const basis = typeof value.day_of_pay_basis === 'string' ? value.day_of_pay_basis : 'calendar_days'
  const notice = typeof value.recover_unserved_notice === 'string' ? value.recover_unserved_notice : 'not_decided'

  return [
    { key: 'window', label: 'After the last working day', sentence: days === 0 ? 'A person can only sign in until their last working day.' : `A person can still open their payslips and documents for ${days} days after their last working day.`, short: `${days} days` },
    { key: 'day_of_pay', label: 'A day of pay', sentence: `One day of pay is a month's pay divided by ${DAY_WORDS[basis] ?? basis}.`, short: DAY_WORDS[basis] ?? basis },
    { key: 'notice', label: 'Notice not served', sentence: NOTICE_WORDS[notice] ?? notice, short: notice },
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
    title: 'Leaving the company',
    purpose: 'What a person can still open after their last working day, and how their final dues are worked out.',
    archetype: 'versioned_policy',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the fake SERVER says for a payload: its three sentences and one worked sentence for each example. The screen under test has no such function. */
function previewOf(request: PreviewRequest): PreviewResult {
  const rule = request.payload as Rule
  const days = typeof rule.access_grace_days === 'number' ? rule.access_grace_days : 30
  const basis = typeof rule.day_of_pay_basis === 'string' ? rule.day_of_pay_basis : 'calendar_days'

  return {
    payload: request.payload,
    sentences: ruleSentences(rule),
    person: {
      as_of: TODAY,
      typical: true,
      person: null,
      access_grace_days: days,
      examples: [
        { key: 'work', at: '2027-01-01', sentence: days === 0 ? 'Someone whose last working day is 31 Dec 2026 can open nothing after that day.' : `Someone whose last working day is 31 Dec 2026 can still open their payslips and documents until ${days} days later.` },
        { key: 'login', at: '2027-02-01', sentence: days === 0 ? 'Their login is switched off on 1 Jan 2027.' : `Their login is switched off ${days} days after that.` },
        { key: 'day_of_pay', at: null, sentence: `In August one day of pay is a month's pay divided by ${DAY_WORDS[basis] ?? basis}.` },
      ],
    },
  } as unknown as PreviewResult
}

const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const days = (e: Opened) => e.field('access_grace_days') as HTMLInputElement
const chosen = (e: Opened, key: string) => e.field(key) as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const useTheseValues = (e: Opened) => e.named('Use these values') as HTMLButtonElement | null
const rowOf = (field: HTMLElement) => field.closest('.grid') as HTMLElement
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const radiosOf = (e: Opened, group: string) => Array.from(e.root().querySelectorAll(`input[type="radio"][name$="-${group}"]`)) as HTMLInputElement[]

function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

describe('leaving the company: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header, two groups and no tabs, and nothing about leave', async () => {
    const e = await open()

    assert.equal(textOf(e.root().querySelector('h2')), 'Leaving the company')
    assert.match(e.text(), /What a person can still open after their last working day, and how their final dues are worked out\./)
    assert.deepEqual(groups(e), ['After the last working day', 'Final dues'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'two groups, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the number of days with its name beside it, its unit and the server’s help, in the first group', async () => {
    const e = await open()

    assert.equal(days(e).value, '45')
    assert.equal(days(e).getAttribute('aria-label'), DAYS_LABEL)
    assert.match(textOf(rowOf(days(e))), new RegExp(`^${DAYS_LABEL}`), 'the name is on screen beside the box, not only for a screen reader')
    assert.equal(textOf(days(e).parentElement), 'days', 'the unit is beside the box')
    assert.ok(textOf(rowOf(days(e))).includes(DAYS_HELP), 'the help')
    assert.match(textOf(rowOf(days(e))), /payroll and the attendance grid stop listing them/, 'the help says what happens to payroll and the attendance grid')
    assert.match(textOf(rowOf(days(e))), /Use a whole number from 0 to 365\./)
  })

  it('draws each choice as the server’s own words, one radio button each, with its label and its help under it', async () => {
    const e = await open(detailOf({ access_grace_days: 45, day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'basic' }))

    assert.deepEqual(radiosOf(e, 'day_of_pay_basis').map((radio) => radio.value), ['calendar_days', 'fixed_30', 'shift_working_days'], 'its words, in its order')
    assert.deepEqual(radiosOf(e, 'recover_unserved_notice').map((radio) => radio.value), ['not_decided', 'none', 'basic'])
    assert.equal(chosen(e, 'day_of_pay_basis').value, 'fixed_30', 'the saved word is the chosen one')
    assert.equal(chosen(e, 'recover_unserved_notice').value, 'basic')

    const dayRow = textOf(rowOf(chosen(e, 'day_of_pay_basis')))
    assert.match(dayRow, new RegExp(`^${DAY_LABEL}`))
    for (const option of DAY_OPTIONS) assert.ok(dayRow.includes(option.label), option.label)
    assert.ok(dayRow.includes(DAY_HELP), 'the server’s help is under the box')

    const noticeRow = textOf(rowOf(chosen(e, 'recover_unserved_notice')))
    assert.match(noticeRow, new RegExp(`^${NOTICE_LABEL}`))
    for (const option of NOTICE_OPTIONS) assert.ok(noticeRow.includes(option.label), option.label)
    assert.ok(noticeRow.includes(NOTICE_HELP))
  })

  it('names each group of radio buttons by its label, so a screen reader says what is being chosen', async () => {
    const e = await open()
    const fieldset = chosen(e, 'day_of_pay_basis').closest('fieldset') as HTMLElement
    const labelled = e.doc().getElementById(fieldset.getAttribute('aria-labelledby') ?? '')

    assert.equal(textOf(labelled), DAY_LABEL)
    assert.match(fieldset.getAttribute('aria-describedby') ?? '', /\S/, 'and the help is read with it')
  })

  it('says the words of this file and the contract when the server sends none: the label, the help and the choices', async () => {
    const bare = [setting('access_grace_days', { unit: 'days', min: 0, max: 365, default: 30 }), setting('day_of_pay_basis', { type: 'choice' }), setting('recover_unserved_notice', { type: 'choice' })]
    const e = await open(detailOf(SAVED, { settings: bare }))

    assert.equal(days(e).getAttribute('aria-label'), DAYS_LABEL)
    assert.ok(textOf(rowOf(days(e))).includes(DAYS_HELP))
    assert.match(textOf(rowOf(chosen(e, 'day_of_pay_basis'))), new RegExp(`^${DAY_LABEL}`))
    assert.ok(textOf(rowOf(chosen(e, 'day_of_pay_basis'))).includes(DAY_HELP))
    assert.deepEqual(radiosOf(e, 'day_of_pay_basis').map((radio) => radio.value), ['calendar_days', 'fixed_30', 'shift_working_days'])
    assert.deepEqual(radiosOf(e, 'recover_unserved_notice').map((radio) => radio.value), ['not_decided', 'none', 'basic'])
    assert.ok(textOf(rowOf(chosen(e, 'recover_unserved_notice'))).includes('Not decided yet: the draft final dues asks HR'))
  })

  it('says "day" for one and "days" for the rest, and for none', async () => {
    const one = await open(detailOf({ ...SAVED, access_grace_days: 1 }))
    assert.equal(textOf(days(one).parentElement), 'day')
    await disposeAll()

    const none = await open(detailOf({ ...SAVED, access_grace_days: 0 }))
    assert.equal(days(none).value, '0', '0 is an answer')
    assert.equal(textOf(days(none).parentElement), 'days')
  })

  it('shows only what the server lists, a box at a time', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    await disposeAll()

    const onlyDays = await open(detailOf(SAVED, { settings: [SETTINGS[0]] }))
    assert.deepEqual(groups(onlyDays), ['After the last working day'])
    assert.equal(onlyDays.k.all('input[type="radio"]').length, 0)
    await disposeAll()

    const onlyChoices = await open(detailOf(SAVED, { settings: [SETTINGS[1], SETTINGS[2]] }))
    assert.deepEqual(groups(onlyChoices), ['Final dues'])
    assert.equal(onlyChoices.k.all('input[type="text"]').length, 0)
  })

  it('has boxes, choices and a button that a thumb can reach: forty-four pixels high, with a name', async () => {
    const e = await open(detailOf(null))

    assert.match(days(e).className, /(^|\s)h-11(\s|$)/, 'the box is 44 pixels high')
    assert.ok(days(e).getAttribute('aria-label'), 'a name')
    for (const radio of radiosOf(e, 'day_of_pay_basis')) assert.match(radio.closest('label')!.className, /(^|\s)min-h-11(\s|$)/, 'each choice is a row 44 pixels high')

    const button = useTheseValues(e)
    assert.ok(button, 'the button is there')
    assert.match(button.className, /(^|\s)min-h-11(\s|$)/, 'and so is the button')
  })

  it('lets a person who may only look see everything and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))

    assert.equal(days(e).value, '45')
    assert.equal(days(e).disabled, true)
    assert.ok(radiosOf(e, 'day_of_pay_basis').every((radio) => radio.disabled), 'the choices cannot be changed')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('leaving the company: the number of days', () => {
  afterEach(disposeAll)

  it('keeps what is typed and takes nothing that is not a whole number of days', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '60')
    assert.equal(days(e).value, '60')
    await e.typeDays('access_grace_days', '6.5')
    assert.equal(days(e).value, '60', 'half a day is not a number of days')
    await e.typeDays('access_grace_days', 'abc')
    assert.equal(days(e).value, '60')
    await e.typeDays('access_grace_days', '-5')
    assert.equal(days(e).value, '60')
    await e.typeDays('access_grace_days', '1234')
    assert.equal(days(e).value, '60', 'more digits than any number of days needs')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { ...SAVED, access_grace_days: 60 }, 'all three are sent, the number as it was typed')
  })

  it('takes 0, and sends it: the login goes the day after the last working day', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '0')
    await e.quiet(150)

    assert.equal(days(e).value, '0')
    assert.ok(textOf(panel(e)).includes('A person can only sign in until their last working day.'), 'the server says what 0 comes to')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...SAVED, access_grace_days: 0 })
  })

  it('goes back to the rule’s number when the box is left empty, because a number is needed', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '')
    await e.quiet(100)
    assert.equal(days(e).value, '', 'while it is being typed, the box may be empty')
    assert.equal(e.save().disabled, true, 'and nothing has changed')

    await e.k.act(async () => {
      days(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      days(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(days(e).value, '45')
  })

  it('shows the number as digits when the box loses focus ("007" is 7)', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '007')
    await e.k.act(async () => {
      days(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      days(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()

    assert.equal(days(e).value, '7')
  })

  it('treats typing the number that is already saved as no change', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '4')
    await e.typeDays('access_grace_days', '45')
    await e.quiet(100)

    assert.equal(e.save().disabled, true)
  })
})

describe('leaving the company: the two choices', () => {
  afterEach(disposeAll)

  it('change when a word is chosen, and send it with the other two', async () => {
    const e = await open()
    await e.choosing('A fixed 30 days')
    await e.choosing('They are not charged for the days missing')
    await e.quiet(100)

    assert.equal(chosen(e, 'day_of_pay_basis').value, 'fixed_30')
    assert.equal(chosen(e, 'recover_unserved_notice').value, 'none')
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { access_grace_days: 45, day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'none' })
  })

  it('treat choosing the word that is already saved as no change', async () => {
    const e = await open()
    await e.choosing('Every calendar day of the month (what payroll does today)')
    await e.quiet(100)

    assert.equal(e.save().disabled, true)
  })

  it('can be moved with the arrow keys and read by a screen reader: they are real radio buttons in one group each', async () => {
    const e = await open()
    const day = radiosOf(e, 'day_of_pay_basis')

    assert.equal(new Set(day.map((radio) => radio.name)).size, 1, 'one group')
    assert.notEqual(day[0].name, radiosOf(e, 'recover_unserved_notice')[0].name, 'and not the same group as the other choice')
    assert.deepEqual(day.map((radio) => radio.checked), [true, false, false])
  })

  it('follow what the server says about the rule on screen', async () => {
    const e = await open()
    await e.choosing('The working days of the person’s own shift'.replace('’', "'"))
    await e.quiet(150)

    assert.ok(textOf(panel(e)).includes("One day of pay is a month's pay divided by the working days of the person's own shift."))
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, { ...SAVED, day_of_pay_basis: 'shift_working_days' }, 'the server is asked about all three')
  })
})

describe('leaving the company: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s three sentences and its three worked examples, as they came', async () => {
    const e = await open()
    const text = textOf(panel(e))

    assert.match(text, /A person can still open their payslips and documents for 45 days after their last working day\./)
    assert.match(text, /One day of pay is a month's pay divided by every calendar day of the month\./)
    assert.match(text, /Notice that was not served is not decided yet, so the draft final dues asks HR\./)
    assert.match(text, /Someone whose last working day is 31 Dec 2026 can still open their payslips and documents until 45 days later\./)
    assert.match(text, /Their login is switched off 45 days after that\./)
    assert.match(text, /In August one day of pay is a month's pay divided by every calendar day of the month\./)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
  })

  it('follows a number a moment after it is typed', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '10')
    await e.quiet(150)

    assert.match(textOf(panel(e)), /for 10 days after their last working day\./)
    assert.match(textOf(panel(e)), /Their login is switched off 10 days after that\./)
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, { ...SAVED, access_grace_days: 10 }, 'the server is asked about the number on screen')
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

    assert.match(text, /A person can still open their payslips and documents for 45 days/)
    assert.doesNotMatch(text, /Someone whose last working day/)
  })

  it('offers no "Show for": the rules are the same for everybody', async () => {
    const e = await open()

    assert.equal(e.doc()!.querySelector('[aria-label="Show for"]'), null)
    assert.ok(!/Show for/.test(textOf(panel(e))))
  })
})

describe('leaving the company: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const value = (body.payload as Rule).access_grace_days
          if (typeof value === 'number' && value > 365) throw refusal({ access_grace_days: 'Enter a whole number of days from 0 to 365.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('access_grace_days', '400')
    await e.quiet(150)

    assert.match(textOf(rowOf(days(e))), /Enter a whole number of days from 0 to 365\./)
    assert.equal(days(e).getAttribute('aria-invalid'), 'true')
    assert.equal(e.save().disabled, true)

    await e.typeDays('access_grace_days', '40')
    await e.quiet(150)
    assert.doesNotMatch(textOf(rowOf(days(e))), /Enter a whole number of days from 0 to 365\./)
    assert.equal(days(e).getAttribute('aria-invalid'), null)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ access_grace_days: 'Enter a whole number of days from 0 to 365.' }) } } })
    await e.typeDays('access_grace_days', '999')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { ...SAVED, access_grace_days: 999 }, 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(days(e))), /Enter a whole number of days from 0 to 365\./)
    assert.ok(e.doc().activeElement === days(e), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Enter a whole number of days from 0 to 365\./)
    assert.equal(days(e).value, '999', 'what was typed is kept')
  })

  it('names the box the server says is missing, next to that box, and puts the cursor on its chosen word', async () => {
    const missing = 'Choose what happens to a person who does not serve all their notice.'
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ recover_unserved_notice: missing }) } } })
    await e.choosing('A fixed 30 days')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(chosen(e, 'recover_unserved_notice'))), new RegExp(missing.replace(/[.]/g, '\\.')))
    assert.doesNotMatch(textOf(rowOf(chosen(e, 'day_of_pay_basis'))), /Choose what happens/, 'and not under the other boxes')
    assert.ok(e.doc().activeElement === chosen(e, 'recover_unserved_notice'), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), new RegExp(`This could not be saved ${missing.replace(/[.]/g, '\\.')}`))
    const fieldset = chosen(e, 'recover_unserved_notice').closest('fieldset') as HTMLElement
    assert.match(fieldset.getAttribute('aria-describedby') ?? '', /\S/, 'the sentence is read with the box')
  })
})

describe('leaving the company: saving', () => {
  afterEach(disposeAll)

  it('saves all three as the area’s own rule for the whole organisation, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '90')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { access_grace_days: 90, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' }, effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(days(e).value, '90', 'the form does not flip back to the old number')
  })

  it('offers a day to start from, and no "Next leave year"', async () => {
    const e = await open()
    await e.typeDays('access_grace_days', '90')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement

    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()

    assert.match(textOf(bar(e)), /A login that is already switched off is not turned back on\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('access_grace_days', '90')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(e.k.one('[role="alertdialog"]')), /Save these rules\? 124 people, from 21 Dec\. A login that is already switched off is not turned back on\./)
    await e.press('Save', e.k.one('[role="alertdialog"]')!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation keep the starting values as its own choice: "Use these values", and then Save sends all three', async () => {
    const e = await open(detailOf(null))

    assert.match(e.text(), /Nothing is saved yet\. Until you save, everyone works with the rules shown here\./)
    assert.equal(days(e).value, '30')
    assert.equal(chosen(e, 'day_of_pay_basis').value, 'calendar_days')
    assert.equal(chosen(e, 'recover_unserved_notice').value, 'not_decided')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { access_grace_days: 30, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' }, effective_from: TODAY })
  })

  it('counts choosing a word on a form that was never saved as saying so too', async () => {
    const e = await open(detailOf(null))
    await e.choosing('They are charged the days missing, at their basic pay per day')
    await e.quiet(100)

    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { access_grace_days: 30, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'basic' })
  })

  it('starts from the server’s own values when it lists them', async () => {
    const settings = [
      setting('access_grace_days', { unit: 'days', min: 0, max: 365, default: 14 }),
      setting('day_of_pay_basis', { type: 'choice', default: 'fixed_30', options: DAY_OPTIONS }),
      setting('recover_unserved_notice', { type: 'choice', default: 'none', options: NOTICE_OPTIONS }),
    ]
    const e = await open(detailOf(null, { settings }))

    assert.equal(days(e).value, '14')
    assert.equal(chosen(e, 'day_of_pay_basis').value, 'fixed_30')
    assert.equal(chosen(e, 'recover_unserved_notice').value, 'none')
    assert.equal(e.save().disabled, true, 'a starting value is still not a choice')
    await e.press('Use these values')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { access_grace_days: 14, day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'none' })
  })

  it('sends all three even when the saved rule held only the days', async () => {
    const e = await open(detailOf({ access_grace_days: 45 }))
    await e.typeDays('access_grace_days', '20')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { access_grace_days: 20, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' })
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))

    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(useTheseValues(e) === null)
    assert.equal(days(e).disabled, true)
  })

  it('sends back whatever else the saved rule held, so that saving does not wipe it', async () => {
    const e = await open(detailOf({ ...SAVED, something_new: 'keep me' }))
    await e.typeDays('access_grace_days', '20')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, { something_new: 'keep me', ...SAVED, access_grace_days: 20 })
    assert.equal(e.k.all('input[data-field]').length, 3, 'and the screen still draws only the three boxes')
  })

  it('brings an earlier rule back into the boxes from the history, and does not save it by itself', async () => {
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
    const older: Rule = { access_grace_days: 90, day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'basic' }
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, older, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    await e.press('Use the rules from 20 Mar again', e.k.one('[role="dialog"]')!)
    await e.quiet()

    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(days(e).value, '90')
    assert.equal(chosen(e, 'day_of_pay_basis').value, 'fixed_30')
    assert.equal(chosen(e, 'recover_unserved_notice').value, 'basic')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('leaving the company: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Leaving the company', purpose: 'What a person can still open after their last working day, and how their final dues are worked out.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })

    assert.match(e.text(), /Leaving the company/)
    await e.press('Leaving the company')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()

    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('leaving the company: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|access_grace_days|day_of_pay_basis|recover_unserved_notice|calendar_days|fixed_30|shift_working_days|not_decided|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf({ ...SAVED, access_grace_days: 0, day_of_pay_basis: 'shift_working_days', recover_unserved_notice: 'basic' })), 'no days, the other words')
    await disposeAll()
    check(await open(detailOf(SAVED, { settings: [setting('access_grace_days', { unit: 'days' }), setting('day_of_pay_basis', { type: 'choice' }), setting('recover_unserved_notice', { type: 'choice' })] })), 'the words of the contract standing in')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ access_grace_days: 'Enter a whole number of days from 0 to 365.', recover_unserved_notice: 'Choose what happens to a person who does not serve all their notice.' }) } } })
    await refused.typeDays('access_grace_days', '999')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
  })

  it('names every control: the box, the choices, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const controls = Array.from((e.doc() as Document).body.querySelectorAll('button, input, select, a')) as HTMLElement[]

    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.closest('label')
      const name = control.getAttribute('aria-label') ?? (label ? textOf(label) : textOf(control))
      assert.ok(name !== '', `a control has no name: ${control.outerHTML.slice(0, 120)}`)
    }
  })
})
