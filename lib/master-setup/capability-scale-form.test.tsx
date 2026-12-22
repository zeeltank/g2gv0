import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Capability scale and scoring", the fourth area, in a fake browser with a fake server shaped as the contract writes it (area key `capability.scale`, payload
 * `{bands: {"5": n, "4": n, "3": n, "2": n}, min_questions: n}`, a preview with `bands`, `examples` and `min_questions` and no leave types). The screen is the one Leave policy and the
 * other areas use; what is checked here is what is the area's own: the one group, what the server lists, the sentence next to a box, the worked examples, saving the starting
 * values, and that nothing about leave leaks in. The fake server answers each example from the bands it is given: the screen itself never turns a percent into a level.
 */

const KEY = 'capability.scale'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('bands.5', { unit: 'percent', min: 1, max: 100, default: 90 }),
  setting('bands.4', { unit: 'percent', min: 1, max: 100, default: 75 }),
  setting('bands.3', { unit: 'percent', min: 1, max: 100, default: 60 }),
  setting('bands.2', { unit: 'percent', min: 1, max: 100, default: 40 }),
  setting('min_questions', { min: 1, max: 10, default: 2 }),
]

interface Rule {
  bands: { '5': number; '4': number; '3': number; '2': number }
  min_questions: number
}

const rule = (five: number, four: number, three: number, two: number, min: number): Rule => ({ bands: { '5': five, '4': four, '3': three, '2': two }, min_questions: min })

const SAVED = rule(85, 70, 55, 35, 3)
const TODAYS = rule(90, 75, 60, 40, 2)

const LEVELS = [5, 4, 3, 2] as const
const word = (count: number, one: string, many: string) => (count === 1 ? one : many)

function ruleSentences(value: Rule) {
  return [
    ...LEVELS.map((level) => ({ key: `bands.${level}`, label: `Level ${level}`, sentence: `A score of ${value.bands[String(level) as '5']}% or more is level ${level}.`, short: `${value.bands[String(level) as '5']}%` })),
    { key: 'below', label: 'Level 1', sentence: `A score below ${value.bands['2']}% is level 1.`, short: `below ${value.bands['2']}%` },
    {
      key: 'min_questions',
      label: 'Scored questions',
      sentence: `A level is proposed only when at least ${value.min_questions} scored ${word(value.min_questions, 'question was', 'questions were')} marked.`,
      short: String(value.min_questions),
    },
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
    title: 'Capability scale and scoring',
    purpose: 'How a test score becomes a level from 1 to 5.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** The level a score is, as the fake SERVER works it out from the bands it is given. The screen under test has no such function. */
function scoreLevel(percent: number, value: Rule): number {
  for (const level of LEVELS) if (percent >= value.bands[String(level) as '5']) return level

  return 1
}

const EXAMPLE_SCORES = [95, 80, 65, 45, 20]

/** What the server sends for a payload: the sentences, the bands, and a level for each of five scores. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule
  const named = request.user_id !== undefined

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: !named,
      person: null,
      bands: LEVELS.map((level, index) => ({ level, from: value.bands[String(level) as '5'], to: index === 0 ? 100 : value.bands[String(LEVELS[index - 1]) as '5'] - 0.01 })),
      examples: EXAMPLE_SCORES.map((percent) => ({ percent, level: scoreLevel(percent, value) })),
      min_questions: value.min_questions,
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const band = (e: Opened, level: (typeof LEVELS)[number]) => e.field(`bands.${level}`) as HTMLInputElement
const minimum = (e: Opened) => e.field('min_questions') as HTMLInputElement
const allBoxes = (e: Opened) => [...LEVELS.map((level) => band(e, level)), minimum(e)]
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

describe('capability scale and scoring: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Capability scale and scoring')
    assert.match(e.text(), /How a test score becomes a level from 1 to 5\./)
    assert.deepEqual(groups(e), ['Score to level'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the four bands with Level 5 first, each with its number and its name, and the minimum', async () => {
    const e = await open()
    const boxes = Array.from(e.root().querySelectorAll('input[data-field^="bands."]')) as HTMLInputElement[]
    assert.deepEqual(boxes.map((box) => box.getAttribute('data-field')), ['bands.5', 'bands.4', 'bands.3', 'bands.2'], 'Level 5 first, the order is fixed')
    assert.deepEqual(boxes.map((box) => box.value), ['85', '70', '55', '35'])
    assert.deepEqual(boxes.map((box) => box.getAttribute('aria-label')), [
      'Lowest score for Level 5, in percent',
      'Lowest score for Level 4, in percent',
      'Lowest score for Level 3, in percent',
      'Lowest score for Level 2, in percent',
    ])
    assert.match(textOf(rowOf(boxes[0])), /^Level 5 from.*% or more/)
    assert.match(textOf(rowOf(boxes[3])), /^Level 2 from.*% or more/)

    assert.equal(minimum(e).value, '3')
    assert.equal(minimum(e).getAttribute('aria-label'), 'Scored questions needed before a level is proposed')
    assert.match(textOf(rowOf(minimum(e))), /^Scored questions needed before a level is proposed/)
    assert.equal(textOf(minimum(e).parentElement), 'questions', 'the unit is beside the box')
    assert.match(e.text(), /With fewer scored questions, no level is proposed\./)
  })

  it('says that everything below Level 2 is Level 1, and gives Level 1 no box of its own', async () => {
    const e = await open()
    assert.match(e.text(), /Below Level 2 is Level 1/)
    assert.equal(e.k.all('input[data-field]').filter((box) => /bands\.1|level_?1/i.test(box.getAttribute('data-field') ?? '')).length, 0, 'no box for Level 1')
    assert.equal(e.k.all('input[data-field]').length, 5, 'four bands and the minimum, nothing else')
  })

  it('says "question" for one and "questions" for the rest', async () => {
    const one = await open(detailOf(rule(90, 75, 60, 40, 1)))
    assert.equal(textOf(minimum(one).parentElement), 'question')
    await disposeAll()

    const many = await open()
    assert.equal(textOf(minimum(many).parentElement), 'questions')
  })

  it('sends the level words to where they are set, in a new tab, and has no box for them', async () => {
    const e = await open()
    assert.match(e.text(), /Level names are set in Frameworks and requirements, under Levels\./)
    const link = e.named('Open Levels in a new tab') as HTMLAnchorElement | null
    assert.ok(link, 'the quiet link is there')
    assert.equal(link.getAttribute('href'), '/module/capability-intelligence/competency-framework?tab=proficiency')
    assert.equal(link.getAttribute('target'), '_blank', 'unsaved numbers are not lost')
    assert.match(link.getAttribute('rel') ?? '', /noreferrer/)
    assert.equal(e.k.all('input[data-field]').filter((box) => /name|word|label/i.test(box.getAttribute('data-field') ?? '')).length, 0, 'no box for a level name')
  })

  it('shows only what the server lists', async () => {
    const onlyTwo = await open(detailOf(SAVED, { settings: [SETTINGS[0], SETTINGS[3]] }))
    assert.deepEqual(groups(onlyTwo), ['Score to level'])
    assert.deepEqual(onlyTwo.k.all('input[data-field]').map((box) => box.getAttribute('data-field')), ['bands.5', 'bands.2'])
    await onlyTwo.typeDays('bands.5', '88')
    await onlyTwo.quiet(100)
    await onlyTwo.press('Save')
    assert.deepEqual(sentChange(onlyTwo).payload, { bands: { '5': 88, '2': 35 } }, 'an unlisted setting is not sent')
    await disposeAll()

    const onlyMinimum = await open(detailOf(SAVED, { settings: [SETTINGS[4]] }))
    assert.deepEqual(onlyMinimum.k.all('input[data-field]').map((box) => box.getAttribute('data-field')), ['min_questions'])
    assert.doesNotMatch(onlyMinimum.text(), /Below Level 2 is Level 1/, 'no bands, no line about them')
    await disposeAll()

    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps each number as typed, halves included, and takes nothing that is not a number', async () => {
    const e = await open()
    await typeInto(e.k, band(e, 5), '87.5')
    assert.equal(band(e, 5).value, '87.5', 'half a point is taken')
    await typeInto(e.k, band(e, 5), '87.555')
    assert.equal(band(e, 5).value, '87.5', 'a third decimal is not')
    await typeInto(e.k, band(e, 4), 'abc')
    assert.equal(band(e, 4).value, '70')
    await typeInto(e.k, minimum(e), '2.5')
    assert.equal(minimum(e).value, '3', 'questions are counted whole')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(87.5, 70, 55, 35, 3))
  })

  it('gives a band its number without touching the others', async () => {
    const e = await open()
    await e.typeDays('bands.3', '58')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(85, 70, 58, 35, 3))
  })

  it('changes the minimum alone', async () => {
    const e = await open()
    await e.typeDays('min_questions', '5')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(85, 70, 55, 35, 5))
  })

  it('does not let a box be left empty: it shows the rule’s number again when it loses focus, and nothing has changed', async () => {
    const e = await open()
    await e.typeDays('bands.4', '')
    await e.quiet(100)
    assert.equal(band(e, 4).value, '', 'the box may be empty while the person types')
    assert.equal(e.save().disabled, true, 'an empty box is not a change')

    await e.k.act(async () => {
      band(e, 4).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      band(e, 4).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(band(e, 4).value, '70', 'on leaving the box it shows the rule’s number again')
  })

  it('has the screen’s forty-pixel targets on every box, and a name on each', async () => {
    const e = await open()
    const boxes = allBoxes(e)
    assert.equal(boxes.length, 5)
    for (const box of boxes) {
      assert.match(box.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(box.getAttribute('aria-label'), 'a name')
    }
  })

  it('lets a person who may only look see the numbers and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    for (const box of allBoxes(e)) assert.equal(box.disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('capability scale and scoring: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and the five example scores, and the minimum in plain words', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /A score of 85% or more is level 5\./)
    assert.match(text, /A score below 35% is level 1\./)
    assert.match(text, /A score of 95% is Level 5\./)
    assert.match(text, /A score of 80% is Level 4\./)
    assert.match(text, /A score of 65% is Level 3\./)
    assert.match(text, /A score of 45% is Level 2\./)
    assert.match(text, /A score of 20% is Level 1\./)
    assert.match(text, /With fewer than 3 scored questions, no level is proposed\./, 'the minimum is seen without opening "Show more"')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed, and each example moves to the level the server says', async () => {
    const e = await open()
    await e.typeDays('bands.5', '96')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A score of 96% or more is level 5\./)
    assert.match(text, /A score of 95% is Level 4\./, 'the server moved it')
    assert.doesNotMatch(text, /A score of 95% is Level 5\./)
  })

  it('follows a change of the minimum', async () => {
    const e = await open()
    await e.typeDays('min_questions', '4')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /With fewer than 4 scored questions, no level is proposed\./)
    assert.doesNotMatch(textOf(panel(e)), /fewer than 3/)
  })

  it('says "question" for a minimum of one', async () => {
    const e = await open(detailOf(rule(90, 75, 60, 40, 1)))
    assert.match(textOf(panel(e)), /With fewer than 1 scored question, no level is proposed\./)
  })

  it('never works a level out itself: a level the server sent is shown as it was sent', async () => {
    // 95 percent is never Level 2 under any bands here: the fake server says so on purpose, and that is what is read.
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: [{ percent: 95, level: 2 }, { percent: 87.5, level: 3 }] }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A score of 95% is Level 2\./)
    assert.match(text, /A score of 87.5% is Level 3\./)
  })

  it('offers no "Show for": the scale is the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
    assert.match(textOf(panel(e)), /A score of 95% is Level 5\./, 'the examples are there for everyone')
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
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: A score of 85% or more is level 5\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /A score of 95% is Level 5\./)
  })

  it('draws nothing it was not given: an answer without examples or a minimum shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.examples
          delete person.min_questions
          delete person.bands

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A score of 85% or more is level 5\./)
    assert.doesNotMatch(text, /A score of 95%|With fewer than/)
  })
})

describe('capability scale and scoring: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box it is about, as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).bands['4'] === 95) throw refusal({ 'bands.4': 'Level 4 must start below Level 5.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('bands.4', '95')
    await e.quiet(150)

    assert.match(textOf(rowOf(band(e, 4))), /Level 4 must start below Level 5\./)
    assert.equal(band(e, 4).getAttribute('aria-invalid'), 'true')
    const described = band(e, 4).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Level 4 must start below Level 5\./, 'read with the box')
    assert.equal(band(e, 5).getAttribute('aria-invalid'), null, 'and not under the other ones')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('bands.4', '75')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Level 4 must start below Level 5\./)
    assert.equal(e.save().disabled, false)
  })

  it('puts a sentence about the bands as a whole under the first box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ bands: 'Each level must start below the one above it.' }) } } })
    await e.typeDays('bands.3', '58')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(band(e, 5))), /Each level must start below the one above it\./)
    assert.equal(band(e, 5).getAttribute('aria-invalid'), 'true')
    assert.equal(band(e, 3).getAttribute('aria-invalid'), null)
    assert.ok(e.doc().activeElement === band(e, 5), 'focus goes to the first box of the bands')
  })

  it('puts a refused minimum under the minimum box, and lists it above the form', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ min_questions: 'Enter a whole number from 1 to 10.' }) } } })
    await e.typeDays('min_questions', '11')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(minimum(e))), /Enter a whole number from 1 to 10\./)
    assert.equal(minimum(e).getAttribute('aria-invalid'), 'true')
    assert.equal(band(e, 2).getAttribute('aria-invalid'), null)
    assert.ok(e.doc().activeElement === minimum(e), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Enter a whole number from 1 to 10\./)
    assert.equal(minimum(e).value, '11', 'what was typed is kept')
  })

  it('sends a number the server will refuse, so the server says why', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'bands.5': 'Enter a score from 1 to 100.' }) } } })
    await e.typeDays('bands.5', '101')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(101, 70, 55, 35, 3), 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(band(e, 5))), /Enter a score from 1 to 100\./)
  })
})

describe('capability scale and scoring: saving', () => {
  afterEach(disposeAll)

  it('saves the numbers as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('bands.5', '88')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(88, 70, 55, 35, 3), effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(band(e, 5).value, '88', 'the form does not flip back to the old numbers')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('bands.2', '30')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Ratings already given are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('bands.4', '72')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Ratings already given are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation save the starting values as its own rule, which is what lets it keep them', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, Levels 5, 4, 3 and 2 start at 90%, 75%, 60% and 40%, and a level is proposed after 2 scored questions\./)
    assert.deepEqual(LEVELS.map((level) => band(e, level).value), ['90', '75', '60', '40'])
    assert.equal(minimum(e).value, '2')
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
    assert.match(textOf(panel(e)), /A score of 95% is Level 5\./)
    assert.match(textOf(panel(e)), /A score of 80% is Level 4\./)
  })

  it('starts a first rule today, and typing a number is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('bands.5', '92')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(92, 75, 60, 40, 2))
  })

  it('starts from the server’s own numbers when it lists other ones', async () => {
    const own = [setting('bands.5', { default: 95 }), setting('bands.4', { default: 80 }), setting('bands.3', { default: 65 }), setting('bands.2', { default: 45 }), setting('min_questions', { default: 3 })]
    const e = await open(detailOf(null, { settings: own }))
    assert.deepEqual(LEVELS.map((level) => band(e, level).value), ['95', '80', '65', '45'])
    assert.equal(minimum(e).value, '3')
    assert.match(e.text(), /start at 95%, 80%, 65% and 45%, and a level is proposed after 3 scored questions/)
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
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual(LEVELS.map((level) => band(e, level).value), ['90', '75', '60', '40'])
    assert.equal(minimum(e).value, '2')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('capability scale and scoring: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Capability area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'competency', title: 'Capability scale and scoring', purpose: 'How a test score becomes a level from 1 to 5.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Capability'), `chips: ${chips.join(', ')}`)

    await e.press('Capability')
    assert.match(e.text(), /Capability scale and scoring/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Capability scale and scoring')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('capability scale and scoring: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|min_questions|\bbands\b|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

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
    check(await open(detailOf(rule(90, 75, 60, 40, 1))), 'a minimum of one')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'bands.5': 'Enter a score from 1 to 100.' }) } } })
    await refused.typeDays('bands.5', '101')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the four bands, the minimum, the link, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })
})
