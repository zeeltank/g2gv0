import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Task priorities and deadlines", the third area, in a fake browser with a fake server shaped as the contract writes it (area key `task.priority_sla`, payload
 * `{work_start, work_end, levels: {urgent|high|medium|low: {sla_hours}}}`, a preview with `work` and `examples` and no leave types). The screen is the one Leave policy and Probation
 * and notice use; what is checked here is what is the area's own: the two groups, what the server lists, the sentence next to a box, the worked examples, saving the starting
 * values, and that nothing about leave leaks in. The fake server does not count working hours: it answers each number of hours from a table, so no second clock is written here.
 */

const KEY = 'task.priority_sla'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('work_start', { type: 'time', default: '09:00' }),
  setting('work_end', { type: 'time', default: '18:00' }),
  setting('levels.urgent.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.high.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.medium.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.low.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
]

type Hours = number | null

interface Rule {
  work_start: string
  work_end: string
  levels: { urgent: { sla_hours: Hours }; high: { sla_hours: Hours }; medium: { sla_hours: Hours }; low: { sla_hours: Hours } }
}

const rule = (urgent: Hours, high: Hours, medium: Hours, low: Hours, start = '09:00', end = '18:00'): Rule => ({
  work_start: start,
  work_end: end,
  levels: { urgent: { sla_hours: urgent }, high: { sla_hours: high }, medium: { sla_hours: medium }, low: { sla_hours: low } },
})

const SAVED = rule(4, 8, 24, null)

const NAMES = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' } as const
const ORDER = ['urgent', 'high', 'medium', 'low'] as const

function ruleSentences(value: Rule) {
  return [
    { key: 'work', label: 'Working hours', sentence: `Working hours are ${value.work_start} to ${value.work_end}.`, short: `${value.work_start} to ${value.work_end}` },
    ...ORDER.map((level) => {
      const hours = value.levels[level].sla_hours
      const a = level === 'urgent' ? 'An' : 'A'

      return {
        key: `levels.${level}`,
        label: NAMES[level],
        sentence: hours === null ? `${a} ${NAMES[level]} task gets no automatic due time.` : `${a} ${NAMES[level]} task is due ${hours} working ${hours === 1 ? 'hour' : 'hours'} after it is made.`,
        short: hours === null ? 'none' : `${hours} h`,
      }
    }),
  ]
}

function levelOf(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, value: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: JSON.parse(JSON.stringify(value)), sentences: ruleSentences(value) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  return detailFixture({
    key: KEY,
    module: 'task',
    title: 'Task priorities and deadlines',
    purpose: 'How fast each priority is meant to be done, counted in working hours.',
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [levelOf({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/**
 * The due time the fake server answers for a task made on Monday 21 Dec at 4:00 PM, by the hours it is given. A table, not a clock: the working-hours walk is the server's.
 * (A real server would also walk the weekly offs and holidays; here every answer is simply written down.)
 */
const DUE: Record<number, string> = { 1: '2026-12-21 17:00', 4: '2026-12-22 11:00', 8: '2026-12-22 15:00', 12: '2026-12-23 10:00', 24: '2026-12-24 16:00' }
const MADE = '2026-12-21 16:00'

/** What the server sends for a payload: one example for each level that has hours, and a sentence for each level. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule
  const named = request.user_id !== undefined

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: !named,
      person: named ? { id: request.user_id as number, name: 'Priya Shah', joined: '2024-06-03' } : null,
      work: { start: value.work_start, end: value.work_end },
      examples: ORDER.flatMap((level) => {
        const hours = value.levels[level].sla_hours

        return hours === null ? [] : [{ level, name: NAMES[level], sla_hours: hours, made: MADE, due: DUE[hours] ?? '2026-12-30 10:00' }]
      }),
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const start = (e: Opened) => e.field('work_start') as HTMLInputElement
const end = (e: Opened) => e.field('work_end') as HTMLInputElement
const hours = (e: Opened, level: (typeof ORDER)[number]) => e.field(`levels.${level}.sla_hours`) as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const typeTime = async (e: Opened, path: string, value: string) => {
  await typeInto(e.k, e.field(path), value)
  await e.quiet(40)
}

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }

describe('task priorities and deadlines: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and two groups, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Task priorities and deadlines')
    assert.match(e.text(), /How fast each priority is meant to be done, counted in working hours\./)
    assert.deepEqual(groups(e), ['Working hours', 'Time to finish'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'two groups, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the two times with their values and names, and the four levels with Urgent first', async () => {
    const e = await open()
    assert.equal(start(e).value, '09:00')
    assert.equal(end(e).value, '18:00')
    assert.equal(start(e).type, 'time')
    assert.equal(start(e).getAttribute('aria-label'), 'Time the working day opens')
    assert.equal(end(e).getAttribute('aria-label'), 'Time the working day closes')
    assert.match(textOf(start(e).closest('.grid')), /^Opens/)
    assert.match(textOf(end(e).closest('.grid')), /^Closes/)

    const boxes = Array.from(e.root().querySelectorAll('input[data-field^="levels."]')) as HTMLInputElement[]
    assert.deepEqual(boxes.map((box) => box.getAttribute('data-field')), ORDER.map((level) => `levels.${level}.sla_hours`), 'Urgent first, the order is fixed')
    assert.deepEqual(boxes.map((box) => box.value), ['4', '8', '24', ''])
    assert.deepEqual(boxes.map((box) => box.getAttribute('aria-label')), [
      'Working hours to finish an Urgent task',
      'Working hours to finish a High task',
      'Working hours to finish a Medium task',
      'Working hours to finish a Low task',
    ])
    assert.match(textOf(boxes[0].closest('.grid')), /^Urgent .*working hours/)
  })

  it('says what an empty box means, and that weekly offs and holidays are not set here', async () => {
    const e = await open()
    assert.equal(hours(e, 'low').placeholder, 'No automatic due time')
    assert.match(e.text(), /Counted in working hours\. Weekly offs and holidays come from the Holiday calendar\./)
    assert.equal(e.k.all('input[data-field]').filter((box) => /holiday|weekly/i.test(box.getAttribute('data-field') ?? '')).length, 0, 'no box for weekly offs or holidays')
  })

  it('shows only what the server lists', async () => {
    const onlyUrgent = await open(detailOf(SAVED, { settings: [SETTINGS[0], SETTINGS[2]] }))
    assert.deepEqual(groups(onlyUrgent), ['Working hours', 'Time to finish'])
    assert.equal(onlyUrgent.k.all('[data-field="work_end"]').length, 0)
    assert.deepEqual(onlyUrgent.k.all('input[data-field^="levels."]').map((box) => box.getAttribute('data-field')), ['levels.urgent.sla_hours'])
    await onlyUrgent.typeDays('levels.urgent.sla_hours', '6')
    await onlyUrgent.quiet(100)
    await onlyUrgent.press('Save')
    assert.deepEqual(sentChange(onlyUrgent).payload, { work_start: '09:00', levels: { urgent: { sla_hours: 6 } } }, 'an unlisted setting is not sent')
    await disposeAll()

    const onlyHours = await open(detailOf(SAVED, { settings: [SETTINGS[0], SETTINGS[1]] }))
    assert.deepEqual(groups(onlyHours), ['Working hours'])
    assert.equal(onlyHours.k.all('input[data-field^="levels."]').length, 0)
    await disposeAll()

    const onlyLevels = await open(detailOf(SAVED, { settings: SETTINGS.slice(2) }))
    assert.deepEqual(groups(onlyLevels), ['Time to finish'])
    assert.equal(onlyLevels.k.all('input[type="time"]').length, 0)
    await disposeAll()

    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps each number as typed and lets a level be emptied: no automatic due time', async () => {
    const e = await open()
    await e.typeDays('levels.urgent.sla_hours', '')
    await e.quiet(100)
    assert.equal(hours(e, 'urgent').value, '')
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as Rule).levels.urgent, { sla_hours: null })
  })

  it('gives a level its hours without touching the others', async () => {
    const e = await open()
    await e.typeDays('levels.low.sla_hours', '48')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(4, 8, 24, 48))
  })

  it('takes whole numbers only', async () => {
    const e = await open()
    await typeInto(e.k, hours(e, 'urgent'), '2.5')
    assert.equal(hours(e, 'urgent').value, '4', 'a decimal point is not taken')
    await typeInto(e.k, hours(e, 'urgent'), 'abc')
    assert.equal(hours(e, 'urgent').value, '4')
  })

  it('changes the working day and keeps a half-typed time out of the rule', async () => {
    const e = await open()
    await typeTime(e, 'work_start', '08:30')
    assert.equal(start(e).value, '08:30')
    await typeTime(e, 'work_end', '')
    assert.equal(end(e).value, '', 'the box may be empty while the person types')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(4, 8, 24, null, '08:30', '18:00'), 'the empty box did not become a time')

    await e.k.act(async () => {
      end(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      end(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(end(e).value, '18:00', 'on leaving the box it shows the rule’s time again')
  })

  it('has the screen’s forty-pixel targets on every box, and a name on each', async () => {
    const e = await open()
    const boxes = [start(e), end(e), ...ORDER.map((level) => hours(e, level))]
    assert.equal(boxes.length, 6)
    for (const box of boxes) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
  })

  it('lets a person who may only look see the values and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    for (const box of [start(e), end(e), ...ORDER.map((level) => hours(e, level))]) assert.equal(box.disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('task priorities and deadlines: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and a worked example for each level that has hours', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Working hours are 09:00 to 18:00\./)
    assert.match(text, /An Urgent task is due 4 working hours after it is made\./)
    assert.match(text, /A Low task gets no automatic due time\./)
    assert.match(text, /An Urgent task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./)
    assert.match(text, /A High task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 3:00 PM\./)
    assert.match(text, /A Medium task made on Mon 21 Dec at 4:00 PM is due on Thu 24 Dec at 4:00 PM\./)
    assert.doesNotMatch(text, /A Low task made on/, 'no hours, no example')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed', async () => {
    const e = await open()
    await e.typeDays('levels.urgent.sla_hours', '8')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /An Urgent task is due 8 working hours after it is made\./)
    assert.match(text, /An Urgent task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 3:00 PM\./)
    assert.doesNotMatch(text, /due on Tue 22 Dec at 11:00 AM/)
  })

  it('never works the due time out itself: a due time the server did not send is not shown', async () => {
    // 5 hours is not in the fake server's table: it answers a time of its own, and that is the time shown.
    const e = await open()
    await e.typeDays('levels.urgent.sla_hours', '5')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /An Urgent task made on Mon 21 Dec at 4:00 PM is due on Wed 30 Dec at 10:00 AM\./)
  })

  it('says the year when a day is not in this year', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: [{ level: 'urgent', name: 'Urgent', sla_hours: 4, made: '2026-12-31 16:00', due: '2027-01-01 11:00' }] }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(e)), /An Urgent task made on Thu 31 Dec at 4:00 PM is due on Fri 1 Jan 2027 at 11:00 AM\./)
  })

  it('draws the examples for a person searched by name, asked for by their number', async () => {
    const e = await open()
    const box = e.labelled('Show for') as HTMLInputElement
    await e.k.click(box)
    await typeInto(e.k, box, 'Priya')
    await e.quiet(500)
    await e.k.click(e.k.all('[role="option"]')[1])
    await e.quiet(200)

    const last = e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest
    assert.equal(last.user_id, 41)
    const text = textOf(panel(e))
    assert.match(text, /An Urgent task made for Priya Shah on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./)
    assert.ok(!e.text().includes('41'), 'the number is never shown')
  })

  it('asks nothing of the leave year: no balance, no year, no "see the year" in the history', async () => {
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
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Working hours are 09:00 to 18:00\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /An Urgent task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./)
  })

  it('draws nothing it was not given: an answer without examples shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.examples
          delete person.work

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /An Urgent task is due 4 working hours after it is made\./)
    assert.doesNotMatch(text, /task made on/)
  })
})

describe('task priorities and deadlines: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box it is about, as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).levels.high.sla_hours === 900) throw refusal({ 'levels.high.sla_hours': 'Working hours can be 1 to 720.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('levels.high.sla_hours', '900')
    await e.quiet(150)

    const row = hours(e, 'high').closest('.grid') as HTMLElement
    assert.match(textOf(row), /Working hours can be 1 to 720\./)
    assert.equal(hours(e, 'high').getAttribute('aria-invalid'), 'true')
    const described = hours(e, 'high').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Working hours can be 1 to 720\./, 'read with the box')
    assert.equal(hours(e, 'urgent').getAttribute('aria-invalid'), null, 'and not under the other ones')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('levels.high.sla_hours', '12')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Working hours can be 1 to 720\./)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused closing time under the Closes box and not under the Opens box', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).work_end === '09:30') throw refusal({ work_end: 'The working day must be at least 1 hour long.' })
          return previewOf(body)
        },
      },
    })
    await typeTime(e, 'work_end', '09:30')
    await e.quiet(150)
    assert.match(textOf(end(e).closest('.grid')), /The working day must be at least 1 hour long\./)
    assert.equal(end(e).getAttribute('aria-invalid'), 'true')
    assert.equal(start(e).getAttribute('aria-invalid'), null)
    assert.equal(e.save().disabled, true)
  })

  it('puts a refused save’s sentence next to the box, lists it above, and moves focus to the box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'levels.urgent.sla_hours': 'Working hours can be 1 to 720.' }) } } })
    await e.typeDays('levels.urgent.sla_hours', '6')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(hours(e, 'urgent').closest('.grid')), /Working hours can be 1 to 720\./)
    assert.equal(hours(e, 'urgent').getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === hours(e, 'urgent'), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Working hours can be 1 to 720\./)
    assert.equal(hours(e, 'urgent').value, '6', 'what was typed is kept')
  })

  it('puts a sentence about a whole level under that level’s box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'levels.medium': 'Medium needs hours.' }) } } })
    await e.typeDays('levels.high.sla_hours', '6')
    await e.quiet(100)
    await e.press('Save')
    assert.match(textOf(hours(e, 'medium').closest('.grid')), /Medium needs hours\./)
    assert.ok(e.doc().activeElement === hours(e, 'medium'), 'focus goes to the level’s own box')
  })
})

describe('task priorities and deadlines: saving', () => {
  afterEach(disposeAll)

  it('saves the values as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('levels.urgent.sla_hours', '2')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(2, 8, 24, null), effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(hours(e, 'urgent').value, '2', 'the form does not flip back to the old numbers')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('levels.high.sla_hours', '9')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Tasks already made are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('levels.high.sla_hours', '9')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Tasks already made are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation save the starting values as its own rule, which is what lets it add an exception', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, the working day is 9:00 AM to 6:00 PM and no task gets an automatic due time\./)
    assert.equal(start(e).value, '09:00')
    assert.equal(end(e).value, '18:00')
    for (const level of ORDER) assert.equal(hours(e, level).value, '')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(null, null, null, null), effective_from: TODAY })
  })

  it('asks the server what the starting values do, so a first-time screen has examples (none: no hours yet)', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, rule(null, null, null, null))
    assert.match(textOf(panel(e)), /An Urgent task gets no automatic due time\./)
    assert.doesNotMatch(textOf(panel(e)), /task made on/)
  })

  it('starts a first rule today, and typing a number is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('levels.urgent.sla_hours', '4')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload), rule(4, null, null, null))
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(e.named('Use these values') === null, 'no button to choose with')
  })

  it('never offers an exception before the rule for everyone is saved, and does after', async () => {
    const before = await open(detailOf(null))
    await before.k.click(before.root().querySelector('[data-applies-chip]') as HTMLElement)
    await before.quiet()
    assert.match(textOf(dialog(before)), /Save the rule for everyone first\. Then you can add exceptions\./)
    await disposeAll()

    const after = await open(detailOf())
    await after.k.click(after.root().querySelector('[data-applies-chip]') as HTMLElement)
    await after.quiet()
    assert.match(textOf(dialog(after)), /Add an exception/)
    assert.doesNotMatch(textOf(dialog(after)), /Save the rule for everyone first/)
  })

  it('edits a department’s rule as its own, starting from that department’s hours', async () => {
    const base = detailOf(SAVED)
    const detail: AreaDetail = {
      ...base,
      levels: [...base.levels, levelOf({ scope_type: 'department', scope_id: 5, applies_to: 'the Sales department' }, rule(2, 6, 12, 48, '10:00', '19:00'))],
    }
    const e = await open(detail)
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Edit the rule for the Sales department', dialog(e)!)
    await e.quiet()
    assert.match(e.text(), /You are changing the rule for the Sales department\./)
    assert.equal(start(e).value, '10:00')
    assert.equal(end(e).value, '19:00')
    assert.deepEqual(ORDER.map((level) => hours(e, level).value), ['2', '6', '12', '48'])

    await e.typeDays('levels.urgent.sla_hours', '3')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'department', scope_id: 5, state: 'set', payload: rule(3, 6, 12, 48, '10:00', '19:00'), effective_from: TODAY })
  })
})

describe('task priorities and deadlines: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Task management area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'task', title: 'Task priorities and deadlines', purpose: 'How fast each priority is meant to be done, counted in working hours.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Task management'), `chips: ${chips.join(', ')}`)

    await e.press('Task management')
    assert.match(e.text(), /Task priorities and deadlines/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Task priorities and deadlines')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('task priorities and deadlines: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|sla_hours|work_start|work_end|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(rule(null, null, null, null))), 'no hours at all')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'levels.urgent.sla_hours': 'Working hours can be 1 to 720.' }) } } })
    await refused.typeDays('levels.urgent.sla_hours', '6')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const named = await open()
    const box = named.labelled('Show for') as HTMLInputElement
    await named.k.click(box)
    await typeInto(named.k, box, 'Priya')
    await named.quiet(500)
    await named.k.click(named.k.all('[role="option"]')[1])
    await named.quiet(200)
    check(named, 'a named person')
    await named.press('History')
    check(named, 'the history')
  })

  it('names every control: both times, the four hours, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })
})

// ── The switch for support tickets ─────────────────────────────────────────────────────────────────────────────────────────────

const TICKETS_SETTING = setting('tickets_working_hours', { type: 'flag', default: false, label: 'Count support ticket response time in working hours only', help: 'Weekly offs and holidays are skipped, as for tasks. It covers the reply time and the finish time.' })
const WITH_TICKETS: AreaSetting[] = [...SETTINGS, TICKETS_SETTING]

/** A rule that holds a yes for support tickets: the server stores the key only when it is a yes. */
const SAVED_ON = { ...SAVED, tickets_working_hours: true } as Rule

/**
 * The ticket example the fake server answers, from a table (as for the tasks: no clock is written here): a ticket made on Monday 21 Dec at 4:00 PM with an example response of 4 hours is
 * due that evening on a plain clock and on Tuesday 22 Dec at 11:00 AM in working hours.
 */
const TICKET_PLAIN = { working_hours: false, response_hours: 4, made: MADE, due: '2026-12-21 20:00' }
const TICKET_WORKING = { working_hours: true, response_hours: 4, made: MADE, due: '2026-12-22 11:00' }

function previewWithTicket(request: PreviewRequest): PreviewResult {
  const full = previewOf(request)
  const on = (request.payload as Record<string, unknown>).tickets_working_hours === true

  return { ...full, person: { ...full.person, ticket: on ? TICKET_WORKING : TICKET_PLAIN } } as unknown as PreviewResult
}

/** The area as a server that has the switch lists it. */
const openWithSwitch = (value: Rule | null = SAVED, over: Partial<AreaDetail> = {}, more: Parameters<typeof openArea>[0] = {}) =>
  open(detailOf(value, { settings: WITH_TICKETS, ...over }), { ...more, handlers: { previewPolicy: async (_key, body) => previewWithTicket(body), ...more.handlers } })

const ticketSwitch = (e: Opened) => e.field('tickets_working_hours') as HTMLInputElement
const flip = async (e: Opened) => {
  await e.k.click(ticketSwitch(e))
  await e.quiet(100)
}
const lastAsked = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload as Record<string, unknown>

describe('task priorities and deadlines: the support ticket switch', () => {
  afterEach(disposeAll)

  it('draws a third group with one switch, off, named and explained in plain words', async () => {
    const e = await openWithSwitch()
    assert.deepEqual(groups(e), ['Working hours', 'Time to finish', 'Ticket response time'])

    const box = ticketSwitch(e)
    assert.equal(box.type, 'checkbox')
    assert.equal(box.getAttribute('role'), 'switch')
    assert.equal(box.checked, false, 'off until it is turned on')
    assert.equal(box.getAttribute('aria-label'), 'Count support ticket response time in working hours only')
    assert.equal(textOf(box.closest('label')), 'Count support ticket response time in working hours only', 'the words are beside the switch')

    const row = box.closest('.grid') as HTMLElement
    assert.match(textOf(row), /^Response time/)
    assert.match(textOf(row), /Weekly offs and holidays are skipped, as for tasks\./)
    const described = box.getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Weekly offs and holidays are skipped, as for tasks\./, 'read with the switch')
    assert.match(e.text(), /How the time a ticket may wait for its first reply, and the time it may take to finish, are counted\. Tickets already made are counted the new way too\./)
  })

  it('is not drawn when the server does not list it, and then nothing about tickets is sent', async () => {
    const e = await open()
    assert.equal(e.k.all('[data-field="tickets_working_hours"]').length, 0)
    assert.deepEqual(groups(e), ['Working hours', 'Time to finish'])
    assert.doesNotMatch(e.text(), /ticket/i)

    await e.typeDays('levels.urgent.sla_hours', '2')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(2, 8, 24, null), 'no key about tickets')
    assert.equal('tickets_working_hours' in (lastAsked(e)), false)
  })

  it('is the only thing on the screen when it is the only thing the server lists', async () => {
    const e = await openWithSwitch(SAVED, { settings: [TICKETS_SETTING] })
    assert.deepEqual(groups(e), ['Ticket response time'])
    assert.doesNotMatch(e.text(), /Nothing can be set here yet\./)

    await flip(e)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { tickets_working_hours: true })
  })

  it('turns on, and is saved as a yes with the rest of the rule as it was', async () => {
    const e = await openWithSwitch()
    assert.equal(e.save().disabled, true, 'nothing has changed yet')

    await flip(e)
    assert.equal(ticketSwitch(e).checked, true)
    assert.equal(e.save().disabled, false)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { ...SAVED, tickets_working_hours: true }, effective_from: TODAY })
  })

  it('opens on for a saved yes, and turning it off is sent as a no (the server stores nothing for a no)', async () => {
    const e = await openWithSwitch(SAVED_ON)
    assert.equal(ticketSwitch(e).checked, true)
    assert.equal(e.save().disabled, true, 'the same as what is saved')

    await flip(e)
    assert.equal(ticketSwitch(e).checked, false)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...SAVED, tickets_working_hours: false })
  })

  it('opens off for a rule that was saved before the switch existed', async () => {
    const e = await openWithSwitch(SAVED)
    assert.equal(ticketSwitch(e).checked, false)
    assert.equal(e.save().disabled, true, 'the missing key and an off switch are the same rule')
  })

  it('does not move the hours, and typing hours does not move the switch', async () => {
    const e = await openWithSwitch(SAVED_ON)
    await e.typeDays('levels.low.sla_hours', '48')
    await e.quiet(100)
    assert.equal(ticketSwitch(e).checked, true)
    await flip(e)
    assert.deepEqual(ORDER.map((level) => hours(e, level).value), ['4', '8', '24', '48'])
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { ...rule(4, 8, 24, 48), tickets_working_hours: false })
  })

  it('shows one more example in "What this does", worked out by the server for the switch as it stands', async () => {
    const e = await openWithSwitch()
    assert.match(textOf(panel(e)), /A support ticket with a 4-hour response made on Mon 21 Dec at 4:00 PM is due on Mon 21 Dec at 8:00 PM\./, 'off: the plain clock')
    assert.equal(lastAsked(e).tickets_working_hours, false, 'the server is asked with the switch as it is on screen')

    await flip(e)
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A support ticket with a 4-hour response made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./, 'on: the server\'s working-hours moment')
    assert.doesNotMatch(text, /due on Mon 21 Dec at 8:00 PM/)
    assert.equal(lastAsked(e).tickets_working_hours, true)
    assert.match(text, /An Urgent task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./, 'the task examples are still there')
  })

  it('never works the ticket\'s due time out itself: it shows the time the server sent', async () => {
    const e = await openWithSwitch(SAVED, {}, {
      handlers: { previewPolicy: async (_key, body) => ({ ...previewOf(body), person: { ...previewOf(body).person, ticket: { ...TICKET_WORKING, response_hours: 2.5, due: '2026-12-28 09:30' } } }) as unknown as PreviewResult },
    })
    assert.match(textOf(panel(e)), /A support ticket with a 2\.5-hour response made on Mon 21 Dec at 4:00 PM is due on Mon 28 Dec at 9:30 AM\./)
  })

  it('shows the ticket example even when no priority has hours, and none when the server sent none', async () => {
    const noHours = await openWithSwitch(rule(null, null, null, null))
    const text = textOf(panel(noHours))
    assert.doesNotMatch(text, /task made on/)
    assert.match(text, /A support ticket with a 4-hour response made on Mon 21 Dec at 4:00 PM/)
    await disposeAll()

    const older = await openWithSwitch(SAVED, {}, { handlers: { previewPolicy: async (_key, body) => previewOf(body) } })
    assert.doesNotMatch(textOf(panel(older)), /support ticket with a/)
    assert.match(textOf(panel(older)), /An Urgent task made on/)
  })

  it('puts the server\'s sentence under the switch as it is turned, and keeps Save off until it is fixed', async () => {
    const e = await openWithSwitch(SAVED, {}, {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as Record<string, unknown>).tickets_working_hours === true) throw refusal({ tickets_working_hours: 'Choose yes or no.' })

          return previewWithTicket(body)
        },
      },
    })
    await flip(e)
    await e.quiet(150)

    const row = ticketSwitch(e).closest('.grid') as HTMLElement
    assert.match(textOf(row), /Choose yes or no\./)
    assert.equal(ticketSwitch(e).getAttribute('aria-invalid'), 'true')
    const described = ticketSwitch(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Choose yes or no\./, 'read with the switch')
    assert.equal(hours(e, 'urgent').getAttribute('aria-invalid'), null, 'and not under the hours')
    assert.equal(e.save().disabled, true)

    await flip(e)
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Choose yes or no\./)
    assert.equal(ticketSwitch(e).getAttribute('aria-invalid'), null)
  })

  it('puts a refused save\'s sentence next to the switch, lists it above, and moves focus to the switch', async () => {
    const e = await openWithSwitch(SAVED, {}, { handlers: { saveChange: () => { throw refusal({ tickets_working_hours: 'Choose yes or no.' }) } } })
    await flip(e)
    await e.press('Save')

    assert.match(textOf(ticketSwitch(e).closest('.grid')), /Choose yes or no\./)
    assert.equal(ticketSwitch(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === ticketSwitch(e), 'focus is on the switch the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Choose yes or no\./)
    assert.equal(ticketSwitch(e).checked, true, 'what was chosen is kept')
  })

  it('lets a person who may only look see the switch as it is and change nothing', async () => {
    const e = await openWithSwitch(SAVED_ON, { can_edit: false })
    assert.equal(ticketSwitch(e).disabled, true)
    assert.equal(ticketSwitch(e).checked, true)
    assert.ok(bar(e) === null, 'no bar to save with')
  })

  it('lets an organisation save its first rule with the switch as one more choice', async () => {
    const e = await openWithSwitch(null)
    assert.equal(ticketSwitch(e).checked, false)
    assert.equal(e.save().disabled, true, 'nothing has been chosen')

    await flip(e)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'turning the switch on is a choice, as typing hours is')
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { ...rule(null, null, null, null), tickets_working_hours: true }, effective_from: TODAY })
  })

  it('edits a department\'s rule with the switch as that rule holds it', async () => {
    const base = detailOf(SAVED, { settings: WITH_TICKETS })
    const detail: AreaDetail = {
      ...base,
      levels: [...base.levels, levelOf({ scope_type: 'department', scope_id: 5, applies_to: 'the Sales department' }, { ...rule(2, 6, 12, 48, '10:00', '19:00'), tickets_working_hours: true } as Rule)],
    }
    const e = await open(detail, { handlers: { previewPolicy: async (_key, body) => previewWithTicket(body) } })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Edit the rule for the Sales department', dialog(e)!)
    await e.quiet()
    assert.equal(ticketSwitch(e).checked, true, 'the department\'s own rule says yes')

    await flip(e)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'department', scope_id: 5, state: 'set', payload: { ...rule(2, 6, 12, 48, '10:00', '19:00'), tickets_working_hours: false }, effective_from: TODAY })
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await openWithSwitch(SAVED, {}, { phone: true })
    await flip(e)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Tasks already made are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
    assert.equal((sentChange(e).payload as Record<string, unknown>).tickets_working_hours, true)
  })

  it('holds none of the maker\'s vocabulary in any state a person can reach, and names its switch', async () => {
    const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|sla_hours|work_start|work_end|tickets_working_hours|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/
    const check = (e: Opened, where: string) => {
      const parts = readableParts(e.doc().body)
      assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

      for (const part of parts) {
        assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
        assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
      }
      assert.ok((ticketSwitch(e).getAttribute('aria-label') ?? '').trim() !== '', `${where}: the switch has a name`)
    }

    check(await openWithSwitch(), 'off')
    await disposeAll()
    check(await openWithSwitch(SAVED_ON), 'on')
    await disposeAll()
    check(await openWithSwitch(null), 'nothing saved yet')
    await disposeAll()
    check(await openWithSwitch(SAVED, {}, { phone: true }), 'a phone')
    await disposeAll()

    const refused = await openWithSwitch(SAVED, {}, { handlers: { saveChange: () => { throw refusal({ tickets_working_hours: 'Choose yes or no.' }) } } })
    await flip(refused)
    await refused.press('Save')
    check(refused, 'a refused save')
  })
})

// ── The words of the four priorities ──────────────────────────────────────────────────────────────────────

const WORD_SETTINGS: AreaSetting[] = ORDER.map((level) => setting(`levels.${level}.label`, { type: 'text', unit: 'characters', min: 1, max: 30, default: NAMES[level], label: `Word for ${NAMES[level]}` }))
const WITH_WORDS: AreaSetting[] = [...SETTINGS, ...WORD_SETTINGS]

/** A rule that holds words: the server stores a word only when one was really chosen. */
const SAVED_WORDS = { ...SAVED, levels: { ...SAVED.levels, urgent: { sla_hours: 4, label: 'P1' }, low: { sla_hours: null, label: 'Whenever' } } } as unknown as Rule

/** The word a level has under a payload, and the "a" or "an" the server picks from how the word is said: "An S1", "A P1". */
const wordIn = (value: Rule, level: (typeof ORDER)[number]) => (value.levels[level] as { label?: string }).label ?? NAMES[level]
const articleOf = (word: string) => (/^[A-Za-z]\d+$/.test(word) ? ('aefhilmnorsx'.includes(word[0].toLowerCase()) ? 'An' : 'A') : (/^[aeiou]/i.test(word) ? 'An' : 'A'))

/** What the server answers for a payload with words: the sentences and the examples say the organisation's word, never the stored one. */
function previewWithWords(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule
  const full = previewOf(request)

  return {
    ...full,
    sentences: ruleSentences(value).map((line) => {
      const level = ORDER.find((candidate) => line.key === `levels.${candidate}`)
      if (!level) return line
      const word = wordIn(value, level)
      const hours = value.levels[level].sla_hours

      return { ...line, label: word, sentence: hours === null ? `${articleOf(word)} ${word} task gets no automatic due time.` : `${articleOf(word)} ${word} task is due ${hours} working ${hours === 1 ? 'hour' : 'hours'} after it is made.` }
    }),
    person: { ...full.person, examples: ORDER.flatMap((level) => {
      const hours = value.levels[level].sla_hours

      return hours === null ? [] : [{ level, name: wordIn(value, level), sla_hours: hours, made: MADE, due: DUE[hours] ?? '2026-12-30 10:00' }]
    }) },
  } as unknown as PreviewResult
}

const openWithWords = (value: Rule | null = SAVED, over: Partial<AreaDetail> = {}, more: Parameters<typeof openArea>[0] = {}) =>
  open(detailOf(value, { settings: WITH_WORDS, ...over }), { ...more, handlers: { previewPolicy: async (_key, body) => previewWithWords(body), ...more.handlers } })

const word = (e: Opened, level: (typeof ORDER)[number]) => e.field(`levels.${level}.label`) as HTMLInputElement
const typeWord = async (e: Opened, level: (typeof ORDER)[number], text: string) => {
  await typeInto(e.k, word(e, level), text)
  await e.quiet(150)
}

describe('task priorities and deadlines: the words of the four priorities', () => {
  afterEach(disposeAll)

  it('draws a third group with one box for each priority, Urgent first, each showing its standard word', async () => {
    const e = await openWithWords()
    assert.deepEqual(groups(e), ['Working hours', 'Time to finish', 'Words for the priorities'])

    const boxes = Array.from(e.root().querySelectorAll('input[data-field$=".label"]')) as HTMLInputElement[]
    assert.deepEqual(boxes.map((box) => box.getAttribute('data-field')), ORDER.map((level) => `levels.${level}.label`))
    assert.deepEqual(boxes.map((box) => box.placeholder), ['Urgent', 'High', 'Medium', 'Low'], 'an empty box keeps the standard word, which the box shows')
    assert.deepEqual(boxes.map((box) => box.value), ['', '', '', ''])
    assert.deepEqual(boxes.map((box) => box.getAttribute('aria-label')), ['Word for Urgent', 'Word for High', 'Word for Medium', 'Word for Low'])
    assert.deepEqual(boxes.map((box) => box.maxLength), [30, 30, 30, 30])
    assert.ok(boxes.every((box) => box.type === 'text'))
    assert.match(textOf(boxes[0].closest('.grid')), /^Urgent/)
  })

  it('says in plain words that the word is used everywhere and that the stored word is not changed', async () => {
    const e = await openWithWords()
    assert.match(e.text(), /Give a priority a word of your own, up to 30 characters\. Leave a box empty to keep the standard word\./)
    assert.match(e.text(), /Reports, exports and answers use these words too\. The stored word is not changed\./)
  })

  it('has a name, a forty-four pixel target on a phone and a visible group heading', async () => {
    const e = await openWithWords()
    for (const level of ORDER) {
      assert.ok((word(e, level).getAttribute('aria-label') ?? '').trim() !== '')
      assert.match(word(e, level).className, /(^|\s)h-11(\s|$)/, 'a thumb can reach it')
    }
    const section = Array.from(e.root().querySelectorAll('section')).find((candidate) => textOf(candidate.querySelector('h3')) === 'Words for the priorities')
    assert.ok(section?.getAttribute('aria-labelledby'), 'the group is named by its heading')
  })

  it('opens with the words a saved rule holds, and the other boxes empty', async () => {
    const e = await openWithWords(SAVED_WORDS)
    assert.deepEqual(ORDER.map((level) => word(e, level).value), ['P1', '', '', 'Whenever'])
    assert.equal(e.save().disabled, true, 'nothing has changed')
  })

  it('names each priority in the hours rows by its word, with the right a or an', async () => {
    const e = await openWithWords(SAVED_WORDS)
    assert.deepEqual(ORDER.map((level) => hours(e, level).getAttribute('aria-label')), [
      'Working hours to finish a P1 task',
      'Working hours to finish a High task',
      'Working hours to finish a Medium task',
      'Working hours to finish a Whenever task',
    ])
    assert.match(textOf(hours(e, 'urgent').closest('.grid')), /^P1 /)

    await typeWord(e, 'high', 'S1')
    assert.equal(hours(e, 'high').getAttribute('aria-label'), 'Working hours to finish an S1 task', 'S1 is said "es one"')
    assert.match(textOf(hours(e, 'high').closest('.grid')), /^S1 /)

    await typeWord(e, 'high', '')
    assert.equal(hours(e, 'high').getAttribute('aria-label'), 'Working hours to finish a High task', 'an empty box is the standard word again')
  })

  it('saves a word beside the hours, and sends the stored key of the level, never a word in its place', async () => {
    const e = await openWithWords()
    await typeWord(e, 'urgent', '  P1 ')
    assert.equal(e.save().disabled, false)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.deepEqual(sentChange(e).payload, { ...SAVED, levels: { ...SAVED.levels, urgent: { sla_hours: 4, label: 'P1' } } })
    assert.deepEqual(Object.keys((sentChange(e).payload as Rule).levels), ['urgent', 'high', 'medium', 'low'], 'the four keys are still the standard ones')
    assert.equal(word(e, 'urgent').value.trim(), 'P1', 'the form does not flip back to the standard word')
  })

  it('sends nothing for an empty box or for the standard word, and takes a saved word back when the box is emptied', async () => {
    const e = await openWithWords()
    await typeWord(e, 'high', 'High')
    assert.equal(e.save().disabled, true, 'typing the standard word is no change')
    await disposeAll()

    const back = await openWithWords(SAVED_WORDS)
    await typeWord(back, 'urgent', '')
    await back.press('Save')
    assert.deepEqual((sentChange(back).payload as Rule).levels.urgent, { sla_hours: 4 }, 'no word is sent: the standard word is back')
    assert.deepEqual((sentChange(back).payload as Rule).levels.low, { sla_hours: null, label: 'Whenever' }, 'the other word is as it was')
  })

  it('asks the server what the rule says with the word in it, and shows the server’s own sentence and example', async () => {
    const e = await openWithWords()
    await typeWord(e, 'urgent', 'P1')
    await typeWord(e, 'high', 'S1')

    const asked = lastAsked(e) as unknown as Rule
    assert.deepEqual(asked.levels.urgent, { sla_hours: 4, label: 'P1' })
    assert.deepEqual(asked.levels.high, { sla_hours: 8, label: 'S1' })

    const text = textOf(panel(e))
    assert.match(text, /A P1 task is due 4 working hours after it is made\./)
    assert.match(text, /An S1 task is due 8 working hours after it is made\./)
    assert.match(text, /A P1 task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 11:00 AM\./)
    assert.match(text, /An S1 task made on Mon 21 Dec at 4:00 PM is due on Tue 22 Dec at 3:00 PM\./)
    assert.doesNotMatch(text, /An Urgent task|A High task made/, 'the stored words are not in the preview once a level is renamed')
  })

  it('puts the server’s refusal of a word under that word’s box, keeps Save off, and not under the hours', async () => {
    const e = await openWithWords(SAVED, {}, {
      handlers: {
        previewPolicy: async (_key, body) => {
          const levels = (body.payload as unknown as Rule).levels as Record<string, { label?: string }>
          if (levels.high.label === 'P1') throw refusal({ 'levels.high.label': 'Two priorities cannot have the same word.' })
          return previewWithWords(body)
        },
      },
    })
    await typeWord(e, 'urgent', 'P1')
    await typeWord(e, 'high', 'P1')

    const row = word(e, 'high').closest('.grid') as HTMLElement
    assert.match(textOf(row), /Two priorities cannot have the same word\./)
    assert.equal(word(e, 'high').getAttribute('aria-invalid'), 'true')
    const described = word(e, 'high').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Two priorities cannot have the same word\./, 'read with the box')
    assert.equal(word(e, 'urgent').getAttribute('aria-invalid'), null, 'not under the other word')
    assert.equal(hours(e, 'high').getAttribute('aria-invalid'), null, 'and not under the hours')
    assert.equal(e.save().disabled, true)

    await typeWord(e, 'high', 'P2')
    assert.doesNotMatch(e.text(), /Two priorities cannot have the same word\./)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save’s sentence next to the word’s box and moves focus to it', async () => {
    const e = await openWithWords(SAVED, {}, { handlers: { saveChange: () => { throw refusal({ 'levels.urgent.label': 'High is the standard word of another priority. Choose a different word.' }) } } })
    await typeWord(e, 'urgent', 'High')
    await e.press('Save')

    assert.match(textOf(word(e, 'urgent').closest('.grid')), /High is the standard word of another priority\. Choose a different word\./)
    assert.equal(word(e, 'urgent').getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === word(e, 'urgent'), 'focus is on the box the server named')
    assert.equal(word(e, 'urgent').value, 'High', 'what was typed is kept')
  })

  it('shows every sentence the server can refuse a word with, next to its box', async () => {
    for (const sentence of [
      'Enter the word as text, 1 to 30 characters.',
      'Use at most 30 characters.',
      'Do not use < or > in a word.',
      'A priority of your own is already called this. Choose a different word.',
      'The words for priorities are the same for the whole organisation. Set them in the rule for everyone, not for one department, category or person.',
    ]) {
      const e = await openWithWords(SAVED, {}, { handlers: { saveChange: () => { throw refusal({ 'levels.medium.label': sentence }) } } })
      await typeWord(e, 'medium', 'Normal')
      await e.press('Save')
      assert.ok(textOf(word(e, 'medium').closest('.grid')).includes(sentence), sentence)
      await disposeAll()
    }
  })

  it('is not drawn when the server does not list it, and then no word is sent', async () => {
    const e = await open()
    assert.equal(e.k.all('input[data-field$=".label"]').length, 0)
    assert.deepEqual(groups(e), ['Working hours', 'Time to finish'])
    assert.doesNotMatch(e.text(), /Words for the priorities|stored word/)
    assert.deepEqual(ORDER.map((level) => hours(e, level).getAttribute('aria-label')), [
      'Working hours to finish an Urgent task', 'Working hours to finish a High task', 'Working hours to finish a Medium task', 'Working hours to finish a Low task',
    ])
  })

  it('is the only thing on the screen when it is the only thing the server lists', async () => {
    const e = await openWithWords(SAVED, { settings: [WORD_SETTINGS[0]] })
    assert.deepEqual(groups(e), ['Words for the priorities'])
    assert.doesNotMatch(e.text(), /Nothing can be set here yet\./)
    assert.deepEqual(e.k.all('input[data-field$=".label"]').map((box) => box.getAttribute('data-field')), ['levels.urgent.label'])

    await typeWord(e, 'urgent', 'P1')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { levels: { urgent: { label: 'P1' } } })
  })

  it('lets a person who may only look see the words and change nothing', async () => {
    const e = await openWithWords(SAVED_WORDS, { can_edit: false })
    for (const level of ORDER) assert.equal(word(e, level).disabled, true)
    assert.equal(word(e, 'urgent').value, 'P1')
  })

  it('starts from the standard words, and "Use these values" saves the rule with no word in it', async () => {
    const e = await openWithWords(null)
    assert.deepEqual(ORDER.map((level) => word(e, level).value), ['', '', '', ''])
    await e.press('Use these values')
    await e.press('Save')

    assert.deepEqual(Object.values((sentChange(e).payload as Rule).levels).filter((level) => 'label' in level), [])
  })

  it('holds none of the maker’s vocabulary in any state a person can reach', async () => {
    const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|sla_hours|work_start|work_end|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/
    const check = (e: Opened, where: string) => {
      const parts = readableParts(e.doc().body)
      assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

      for (const part of parts) {
        assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
        assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
      }
    }

    check(await openWithWords(), 'words, none chosen')
    await disposeAll()
    check(await openWithWords(SAVED_WORDS), 'words chosen')
    await disposeAll()
    check(await openWithWords(null), 'nothing saved yet')
    await disposeAll()
    check(await openWithWords(SAVED_WORDS, {}, { phone: true }), 'a phone')
  })
})
