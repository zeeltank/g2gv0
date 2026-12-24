import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Probation and notice", the second area, in a fake browser with a fake server shaped as the contract writes it (area key `people.probation_notice`, payload
 * `{probation_months, notice_days}`, a preview with `probation` and `notice` and no leave types). The screen is the one Leave policy uses; what is checked here is what is
 * the area's own: the two groups, what the server lists, the sentence next to a box, the two examples, saving the starting numbers, and that nothing about leave leaks in.
 */

const KEY = 'people.probation_notice'

const SETTINGS: AreaSetting[] = [
  { key: 'probation_months', label: 'Months of probation', type: 'months', unit: 'months', min: 1, max: 24, default: null, options: [], help: null },
  { key: 'notice_days', label: 'Days of notice', type: 'days', unit: 'days', min: 0, max: 365, default: 30, options: [], help: null },
]

interface Rule {
  probation_months: number | null
  notice_days: number
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function ruleSentences(rule: Rule) {
  return [
    {
      key: 'probation_months',
      label: 'Probation',
      sentence: rule.probation_months === null ? 'No probation length is set: HR types the dates.' : `New joiners are on probation for ${plural(rule.probation_months, 'month')}.`,
      short: rule.probation_months === null ? 'none' : plural(rule.probation_months, 'month'),
    },
    { key: 'notice_days', label: 'Notice period', sentence: `Notice period: ${plural(rule.notice_days, 'day')}.`, short: plural(rule.notice_days, 'day') },
  ]
}

function levelOf(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, rule: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: { ...rule }, sentences: ruleSentences(rule) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(rule: Rule | null = { probation_months: 6, notice_days: 30 }, over: Partial<AreaDetail> = {}): AreaDetail {
  return detailFixture({
    key: KEY,
    module: 'talent',
    title: 'Probation and notice',
    purpose: 'How long a new joiner’s probation lasts and how much notice someone gives when they leave.',
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: rule ? [levelOf({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, rule)] : [],
    has_organisation_policy: rule !== null,
    ...over,
  })
}

const JOINING = '2027-01-01'

function lastDayOf(from: string, days: number): string {
  const [y, m, d] = from.split('-').map(Number)

  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** What the server sends for a payload: the first of next month is the typical joining day, today the typical notice day. */
function previewOf(request: PreviewRequest): PreviewResult {
  const rule = request.payload as unknown as Rule
  const months = rule.probation_months ?? null
  const days = rule.notice_days ?? 30
  const named = request.user_id !== undefined

  return {
    payload: request.payload,
    sentences: ruleSentences(rule),
    person: {
      as_of: TODAY,
      typical: !named,
      person: named ? { id: request.user_id as number, name: 'Priya Shah', joined: '2024-06-03' } : null,
      probation: { months, joining: JOINING, ends: months === null ? null : new Date(Date.UTC(2027, months, 0)).toISOString().slice(0, 10) },
      notice: { days, notice_date: TODAY, last_working_day: lastDayOf(TODAY, days) },
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const months = (e: Opened) => e.field('probation_months') as HTMLInputElement
const notice = (e: Opened) => e.field('notice_days') as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

describe('probation and notice: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and two groups, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Probation and notice')
    assert.match(e.text(), /How long a new joiner’s probation lasts and how much notice someone gives when they leave\./)
    assert.deepEqual(Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does'), ['Probation', 'Notice period'])
    assert.equal(months(e).getAttribute('aria-label'), 'Months of probation for a new joiner')
    assert.equal(notice(e).getAttribute('aria-label'), 'Days of notice')
    assert.equal(months(e).value, '6')
    assert.equal(notice(e).value, '30')
    assert.match(textOf(months(e).closest('.grid')), /Leave empty if HR types the dates/)
    assert.equal(e.k.all('[role="tab"]').length, 0, 'two groups, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('says "No default" in an empty probation box, which is how HR is told to type the dates', async () => {
    const e = await open(detailOf({ probation_months: null, notice_days: 45 }))
    assert.equal(months(e).value, '')
    assert.equal(months(e).placeholder, 'No default')
    assert.equal(notice(e).value, '45')
  })

  it('shows only what the server lists', async () => {
    const onlyNotice = await open(detailOf({ probation_months: null, notice_days: 30 }, { settings: [SETTINGS[1]] }))
    assert.deepEqual(Array.from(onlyNotice.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does'), ['Notice period'])
    assert.equal(onlyNotice.k.all('[data-field="probation_months"]').length, 0)
    await onlyNotice.typeDays('notice_days', '45')
    await onlyNotice.quiet(100)
    await onlyNotice.press('Save')
    assert.deepEqual((saves(onlyNotice)[0].args[1] as { payload: unknown }).payload, { notice_days: 45 }, 'an unlisted setting is not sent')
    await disposeAll()

    const onlyProbation = await open(detailOf({ probation_months: 6, notice_days: 30 }, { settings: [SETTINGS[0]] }))
    assert.deepEqual(Array.from(onlyProbation.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does'), ['Probation'])
    assert.equal(onlyProbation.k.all('[data-field="notice_days"]').length, 0)
    await disposeAll()

    const none = await open(detailOf({ probation_months: null, notice_days: 30 }, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps each number as typed and lets the probation box be empty again', async () => {
    const e = await open()
    await e.typeDays('probation_months', '')
    await e.quiet(100)
    assert.equal(months(e).value, '')
    await e.press('Save')
    assert.deepEqual((saves(e)[0].args[1] as { payload: unknown }).payload, { probation_months: null, notice_days: 30 })
  })

  it('takes whole numbers only', async () => {
    const e = await open()
    await typeInto(e.k, months(e), '2.5')
    assert.equal(months(e).value, '6', 'a decimal point is not taken')
    await typeInto(e.k, months(e), 'abc')
    assert.equal(months(e).value, '6')
  })

  it('has the screen’s forty-pixel targets on both boxes, and a name on each', async () => {
    const e = await open()
    for (const box of [months(e), notice(e)]) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
  })

  it('lets a person who may only look see the numbers and change nothing', async () => {
    const e = await open(detailOf({ probation_months: 6, notice_days: 30 }, { can_edit: false }))
    assert.equal(months(e).disabled, true)
    assert.equal(notice(e).disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('probation and notice: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and the two examples for a typical person', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /New joiners are on probation for 6 months\./)
    assert.match(text, /Notice period: 30 days\./)
    assert.match(text, /Someone who joins on 1 Jan 2027 is on probation until 30 Jun 2027\./)
    assert.match(text, /Someone who gives notice on 21 Dec 2026 leaves on 20 Jan 2027\./)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, { probation_months: 6, notice_days: 30 })
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed', async () => {
    const e = await open()
    await e.typeDays('probation_months', '12')
    await e.typeDays('notice_days', '60')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /New joiners are on probation for 12 months\./)
    assert.match(text, /Someone who joins on 1 Jan 2027 is on probation until 31 Dec 2027\./)
    assert.match(text, /Someone who gives notice on 21 Dec 2026 leaves on 19 Feb 2027\./)
  })

  it('says HR types the dates when no length is set, and still shows when notice ends', async () => {
    const e = await open(detailOf({ probation_months: null, notice_days: 30 }))
    const text = textOf(panel(e))
    assert.match(text, /No probation length is set: HR types the dates\./)
    assert.match(text, /Someone who joins on 1 Jan 2027 has no probation dates filled in\. HR types them\./)
    assert.doesNotMatch(text, /on probation until/)
    assert.match(text, /Someone who gives notice on 21 Dec 2026 leaves on 20 Jan 2027\./)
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
    assert.match(text, /Priya Shah, joining on 1 Jan 2027, is on probation until 30 Jun 2027\./)
    assert.match(text, /Priya Shah, giving notice on 21 Dec 2026, leaves on 20 Jan 2027\./)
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

  it('shows one line on a phone until the panel is opened, and then the two examples', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: New joiners are on probation for 6 months\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /Someone who joins on 1 Jan 2027 is on probation until 30 Jun 2027\./)
  })

  it('draws nothing it was not given: an answer without examples shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.probation
          delete person.notice

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /New joiners are on probation for 6 months\./)
    assert.doesNotMatch(text, /Someone who/)
  })
})

describe('probation and notice: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box it is about, as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).probation_months === 30) throw refusal({ probation_months: 'Probation can be 1 to 24 months.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('probation_months', '30')
    await e.quiet(150)

    const row = months(e).closest('.grid') as HTMLElement
    assert.match(textOf(row), /Probation can be 1 to 24 months\./)
    assert.equal(months(e).getAttribute('aria-invalid'), 'true')
    const described = months(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Probation can be 1 to 24 months\./, 'read with the box')
    assert.equal(notice(e).getAttribute('aria-invalid'), null, 'and not under the other one')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('probation_months', '12')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Probation can be 1 to 24 months\./)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save’s sentence next to the notice box, lists it above, and moves focus to the box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ notice_days: 'Notice can be 0 to 365 days.' }) } } })
    await e.typeDays('notice_days', '45')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(notice(e).closest('.grid')), /Notice can be 0 to 365 days\./)
    assert.equal(notice(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === notice(e), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Notice can be 0 to 365 days\./)
    assert.equal(notice(e).value, '45', 'what was typed is kept')
  })
})

describe('probation and notice: saving', () => {
  afterEach(disposeAll)

  it('saves the numbers as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('notice_days', '60')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { probation_months: 6, notice_days: 60 }, effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(notice(e).value, '60', 'the form does not flip back to the old numbers')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('probation_months', '9')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Probation and notice dates already set are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('probation_months', '9')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Probation and notice dates already set are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation save the starting numbers as its own rule, which is what lets it add an exception', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a new joiner has no probation length and the notice period is 30 days\./)
    assert.equal(months(e).value, '')
    assert.equal(notice(e).value, '30')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { probation_months: null, notice_days: 30 }, effective_from: TODAY })
  })

  it('starts a first rule today, and typing a number is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('probation_months', '3')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual((saves(e)[0].args[1] as { payload: unknown }).payload, { probation_months: 3, notice_days: 30 })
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

    const after = await open(detailOf({ probation_months: 6, notice_days: 30 }))
    await after.k.click(after.root().querySelector('[data-applies-chip]') as HTMLElement)
    await after.quiet()
    assert.match(textOf(dialog(after)), /Add an exception/)
    assert.doesNotMatch(textOf(dialog(after)), /Save the rule for everyone first/)
  })

  it('edits a category’s rule as its own, starting from the rule for everyone', async () => {
    const base = detailOf({ probation_months: 6, notice_days: 30 })
    const detail: AreaDetail = {
      ...base,
      pickers: { ...base.pickers, categories: [{ value: 'contract', label: 'Contract staff' }], category_field: true },
      levels: [...base.levels, levelOf({ scope_type: 'category', scope_id: 'contract', applies_to: 'Contract staff' }, { probation_months: 3, notice_days: 60 })],
    }
    const e = await open(detail)
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Edit the rule for Contract staff', dialog(e)!)
    await e.quiet()
    assert.match(e.text(), /You are changing the rule for Contract staff\./)
    assert.equal(months(e).value, '3')
    assert.equal(notice(e).value, '60')

    await e.typeDays('notice_days', '90')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'category', scope_id: 'contract', state: 'set', payload: { probation_months: 3, notice_days: 90 }, effective_from: TODAY })
  })
})

describe('probation and notice: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Probation and notice', purpose: 'How long a new joiner’s probation lasts and how much notice someone gives when they leave.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Talent'), `chips: ${chips.join(', ')}`)

    await e.press('Talent')
    assert.match(e.text(), /Probation and notice/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Probation and notice')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('probation and notice: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf({ probation_months: null, notice_days: 30 })), 'no probation length')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ notice_days: 'Notice can be 0 to 365 days.' }) } } })
    await refused.typeDays('notice_days', '45')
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

  it('names every control: both boxes, the button, the choice of day, the two buttons of the bar', async () => {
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
