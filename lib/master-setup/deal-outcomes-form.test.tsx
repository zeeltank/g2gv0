import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, textOf, type Opened } from './kit'
import { TODAY, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Won and lost stages", the twelfth area, in a fake browser with a fake server shaped as the area writes it (key `crm.deal_outcomes`, payload `{won_stage, lost_stage}`, two boxes drawn from the
 * stages the server lists, a preview with the two stages, the deals in each and the three counts, and a refusal under the box that is wrong). The screen is the one Leave policy and the other
 * areas use; what is checked here is what is the area's own: the two drop-downs and the stages in them (the server's, never typed), the starting form and "Use these values", what is sent, a stage
 * the list has dropped, what the server lists, the refusal under a box, the three counts and the sentences in "What this does", the line beside Save, and that nothing about leave leaks in. The
 * fake server decides what is refused and how many deals would change: the screen never does.
 */

const KEY = 'crm.deal_outcomes'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'choice', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('won_stage', { label: 'Stage that counts as won', default: 'Closed Won' }),
  setting('lost_stage', { label: 'Stage that counts as lost', default: 'Closed Lost' }),
]

const STAGES = [
  { value: 'Prospecting', label: 'Prospecting' },
  { value: 'Closed Won', label: 'Closed Won' },
  { value: 'Closed Lost', label: 'Closed Lost' },
  { value: 'Deal Won', label: 'Won (signed)' },
  { value: 'Dropped', label: 'Dropped' },
]

interface Rule {
  won_stage: string
  lost_stage: string
}

const SAVED: Rule = { won_stage: 'Deal Won', lost_stage: 'Dropped' }

/** How many deals the fake organisation has in each stage. */
const DEALS: Record<string, number> = { 'Closed Won': 5, 'Closed Lost': 2, 'Deal Won': 3, Dropped: 4, Prospecting: 6 }

const labelOfStage = (stage: string) => STAGES.find((choice) => choice.value === stage)?.label ?? stage

function ruleSentences(value: Rule) {
  const won = `A deal in ${labelOfStage(value.won_stage)} counts as won.`
  const lost = `A deal in ${labelOfStage(value.lost_stage)} counts as lost.`
  const open = 'A deal in any other stage counts as open.'

  return [
    { key: 'won', label: 'Won', sentence: won, short: won },
    { key: 'lost', label: 'Lost', sentence: lost, short: lost },
    { key: 'open', label: 'Open', sentence: open, short: open },
  ]
}

function policyLevel(value: Rule): PolicyLevel {
  const base = levelFixture({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' })

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: { ...value }, sentences: ruleSentences(value) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  const base = detailFixture()

  return detailFixture({
    key: KEY,
    module: 'crm',
    title: 'Won and lost stages',
    purpose: 'Which stage means a deal was won and which means it was lost.',
    scopes: ['organisation'],
    settings: SETTINGS,
    pickers: { ...base.pickers, months: [], leave_types: [], departments: [], categories: [], category_field: false, stages: STAGES },
    presets: [],
    live: null,
    levels: value ? [policyLevel(value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the server says for a payload: the stages on screen with the deals in each, how many would count differently against today's two words, and the sentences. */
function previewOf(request: PreviewRequest): PreviewResult {
  const given = request.payload as { won_stage?: string; lost_stage?: string }
  const won = given.won_stage ?? 'Closed Won'
  const lost = given.lost_stage ?? 'Closed Lost'
  const n = (stage: string) => DEALS[stage] ?? 0
  const stays = (stage: string) => stage === won || stage === lost

  const toWon = won === 'Closed Won' ? 0 : n(won)
  const toLost = lost === 'Closed Lost' ? 0 : n(lost)
  const toOpen = (stays('Closed Won') ? 0 : n('Closed Won')) + (stays('Closed Lost') ? 0 : n('Closed Lost'))
  const notes: string[] = []
  if (toWon > 0) notes.push(`${toWon} deals are in ${labelOfStage(won)} now; they will count as won.`)
  if (toLost > 0) notes.push(`${toLost} deals are in ${labelOfStage(lost)} now; they will count as lost.`)
  if (toOpen > 0) notes.push(`${toOpen} deals that count as won or lost today would count as open.`)

  return {
    payload: request.payload,
    sentences: ruleSentences({ won_stage: won, lost_stage: lost }),
    person: {
      as_of: TODAY, typical: true, person: null,
      won: { stage: won, label: labelOfStage(won), deals: n(won) }, lost: { stage: lost, label: labelOfStage(lost), deals: n(lost) },
      changes: { to_won: toWon, to_lost: toLost, to_open: toOpen }, notes,
    },
  } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the box it is about. */
function problems(payload: unknown): Record<string, string> {
  const given = payload as { won_stage?: string; lost_stage?: string }
  const errors: Record<string, string> = {}
  const known = new Set(STAGES.map((choice) => choice.value))

  if (given.won_stage !== undefined && !known.has(given.won_stage) && given.won_stage !== 'Old stage') errors.won_stage = 'Choose one of the stages in the list.'
  if (given.lost_stage !== undefined && !known.has(given.lost_stage)) errors.lost_stage = 'Choose one of the stages in the list.'
  if (!errors.lost_stage && (given.won_stage ?? 'Closed Won') === (given.lost_stage ?? 'Closed Lost')) errors.lost_stage = 'Choose a different stage from the one that counts as won.'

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

const won = (e: Opened) => e.field('won_stage') as HTMLSelectElement
const lost = (e: Opened) => e.field('lost_stage') as HTMLSelectElement
const optionsOf = (select: HTMLSelectElement) => Array.from(select.options).map((option) => [option.value, textOf(option)])
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const lastPayload = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload
const useValues = (e: Opened) => e.named('Use these values') as HTMLButtonElement | null

const pick = async (e: Opened, select: HTMLSelectElement, value: string) => {
  await choose(e.k, select, value)
  await e.quiet(150)
}

/** The "What this does" panel: the section that has that heading (the form's own group is a section too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')

describe('won and lost stages: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()

    assert.equal(textOf(e.root().querySelector('h2')), 'Won and lost stages')
    assert.match(e.text(), /Which stage means a deal was won and which means it was lost\./)
    assert.deepEqual(groups(e), ['Won and lost stages'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws the two boxes from the stages the server lists, in its order and in its words, each with a name', async () => {
    const e = await open()

    const expected = [['Prospecting', 'Prospecting'], ['Closed Won', 'Closed Won'], ['Closed Lost', 'Closed Lost'], ['Deal Won', 'Won (signed)'], ['Dropped', 'Dropped']]
    assert.deepEqual(optionsOf(won(e)), expected)
    assert.deepEqual(optionsOf(lost(e)), expected)
    assert.equal(won(e).getAttribute('aria-label'), 'Stage that counts as won')
    assert.equal(lost(e).getAttribute('aria-label'), 'Stage that counts as lost')
    assert.deepEqual([won(e).value, lost(e).value], ['Deal Won', 'Dropped'], 'a saved rule is what the boxes hold')
    assert.deepEqual(Array.from(e.root().querySelectorAll('section .grid > div:first-child')).map(textOf).slice(0, 2), ['Counts as won', 'Counts as lost'])
    assert.match(e.text(), /A deal that moves into this stage makes the company a customer\./)
    assert.match(e.text(), /A deal that moves into this stage needs a reason\. It has to be a different stage from the one that counts as won\./)
    assert.match(e.text(), /A deal in any other stage counts as open\. The stages themselves are added and renamed in Field settings\./)
  })

  it('names no stage of its own: every stage in a box is the server’s', async () => {
    const e = await open(detailOf(SAVED, { pickers: { ...detailOf().pickers, stages: [{ value: 'Stage X', label: 'Words of X' }, { value: 'Stage Y', label: 'Words of Y' }] } }))

    assert.deepEqual(optionsOf(won(e)).slice(0, 2), [['Stage X', 'Words of X'], ['Stage Y', 'Words of Y']])
    assert.ok(!optionsOf(won(e)).some(([value]) => value === 'Closed Won'), 'no stage the server did not list, except the one the box holds')
  })

  it('has the screen’s box height on both and a note in the server’s sentences', async () => {
    const e = await open()

    for (const select of [won(e), lost(e)]) assert.match(select.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
    assert.match(textOf(panel(e)), /A deal in Won \(signed\) counts as won\./)
    assert.match(textOf(panel(e)), /A deal in Dropped counts as lost\./)
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('[data-field="won_stage"], [data-field="lost_stage"]').length, 0)
    await disposeAll()

    const onlyLost = await open(detailOf(SAVED, { settings: [SETTINGS[1]] }))
    assert.equal(onlyLost.k.all('[data-field="won_stage"]').length, 0, 'no won box')
    await pick(onlyLost, lost(onlyLost), 'Closed Lost')
    await onlyLost.press('Save')
    assert.deepEqual(sentChange(onlyLost).payload, { lost_stage: 'Closed Lost' }, 'only what is listed is sent')
  })

  it('lets a person who may only look see the stages and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))

    assert.equal(won(e).disabled, true)
    assert.equal(lost(e).disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('won and lost stages: choosing and saving', () => {
  afterEach(disposeAll)

  it('keeps what is chosen, asks the server what it does, and sends both stages', async () => {
    const e = await open()
    await pick(e, won(e), 'Closed Won')
    await pick(e, lost(e), 'Closed Lost')

    assert.deepEqual([won(e).value, lost(e).value], ['Closed Won', 'Closed Lost'])
    assert.deepEqual(lastPayload(e), { won_stage: 'Closed Won', lost_stage: 'Closed Lost' })
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { won_stage: 'Closed Won', lost_stage: 'Closed Lost' })
    assert.equal(saves(e).length, 1)
  })

  it('changes one box and sends both', async () => {
    const e = await open()
    await pick(e, lost(e), 'Closed Lost')

    assert.deepEqual(lastPayload(e), { won_stage: 'Deal Won', lost_stage: 'Closed Lost' })
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { won_stage: 'Deal Won', lost_stage: 'Closed Lost' })
  })

  it('keeps Save off until something is changed', async () => {
    const e = await open()

    assert.equal(e.save().disabled, true)
    await pick(e, lost(e), 'Closed Lost')
    assert.equal(e.save().disabled, false)
    await pick(e, lost(e), 'Dropped')
    assert.equal(e.save().disabled, true, 'back where it was: no change')
  })

  it('says the line beside Save: reports and automations made before keep their own words', async () => {
    const e = await open()
    await pick(e, lost(e), 'Closed Lost')

    assert.match(textOf(bar(e)), /Reports and automations made before this change keep their own words\. Deals already made are not moved\./)
  })
})

describe('won and lost stages: nothing saved yet', () => {
  afterEach(disposeAll)

  it('starts from today’s two words and says what they are until a save', async () => {
    const e = await open(detailOf(null))

    assert.deepEqual([won(e).value, lost(e).value], ['Closed Won', 'Closed Lost'])
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a deal in Closed Won counts as won and a deal in Closed Lost counts as lost\./)
    assert.equal(e.save().disabled, true, 'the starting form is not a change')
  })

  it('saves today’s two words as the organisation’s own choice with “Use these values”, and the button goes', async () => {
    const e = await open(detailOf(null))
    assert.ok(useValues(e), 'the button is there')

    await e.press('Use these values')
    await e.quiet(150)
    assert.equal(e.save().disabled, false)
    assert.ok(useValues(e) === null, 'it did its work')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { won_stage: 'Closed Won', lost_stage: 'Closed Lost' })
  })

  it('offers no way to accept the starting values to a person who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))

    assert.ok(useValues(e) === null)
  })

  it('says the words the server starts the boxes with, not words of its own', async () => {
    const e = await open(detailOf(null, { settings: [setting('won_stage', { default: 'Deal Won' }), setting('lost_stage', { default: 'Dropped' })] }))

    assert.deepEqual([won(e).value, lost(e).value], ['Deal Won', 'Dropped'])
    assert.match(e.text(), /a deal in Won \(signed\) counts as won and a deal in Dropped counts as lost/)
  })
})

describe('won and lost stages: what the server refuses', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the lost box when it is the same stage as the won one, and keeps Save off', async () => {
    const e = await open()
    await pick(e, lost(e), 'Deal Won')

    assert.match(textOf(lost(e).closest('.grid')), /Choose a different stage from the one that counts as won\./)
    assert.equal(lost(e).getAttribute('aria-invalid'), 'true')
    const described = lost(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Choose a different stage from the one that counts as won\./, 'read with the box')
    assert.equal(e.save().disabled, true)

    await pick(e, lost(e), 'Dropped')
    assert.doesNotMatch(e.text(), /Choose a different stage from the one that counts as won\./)
    assert.equal(won(e).getAttribute('aria-invalid'), null)
  })

  it('puts a refusal on save under its own box and sends nothing twice', async () => {
    const e = await open(detailOf(SAVED), {
      handlers: {
        saveChange: async () => {
          throw refusal({ won_stage: 'Choose one of the stages in the list.' })
        },
      },
    })
    await pick(e, lost(e), 'Closed Lost')
    await e.press('Save')

    assert.match(textOf(won(e).closest('.grid')), /Choose one of the stages in the list\./)
    assert.equal(saves(e).length, 1)
  })
})

describe('won and lost stages: a stage the list has dropped', () => {
  afterEach(disposeAll)

  it('shows it under its own words after the others, says it is no longer in the list, and keeps it when the other box is saved', async () => {
    const e = await open(detailOf({ won_stage: 'Old stage', lost_stage: 'Dropped' }))

    assert.equal(won(e).value, 'Old stage', 'the box shows what it holds')
    assert.deepEqual(optionsOf(won(e)).at(-1), ['Old stage', 'Old stage'])
    assert.ok(!optionsOf(lost(e)).some(([value]) => value === 'Old stage'), 'the other box does not hold it')
    assert.match(textOf(won(e).closest('.grid')), /Old stage is not in the list of stages now\./)

    await pick(e, lost(e), 'Closed Lost')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { won_stage: 'Old stage', lost_stage: 'Closed Lost' })
  })
})

describe('won and lost stages: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences about the deals that would count differently and the three counts', async () => {
    const e = await open()
    await e.quiet(200)

    const text = textOf(panel(e))
    assert.match(text, /A deal in Won \(signed\) counts as won\./)
    assert.match(text, /3 deals are in Won \(signed\) now; they will count as won\./)
    assert.match(text, /4 deals are in Dropped now; they will count as lost\./)
    assert.match(text, /7 deals that count as won or lost today would count as open\./)
    assert.match(text, /What changes for your deals/)
    assert.match(text, /3 deals would start to count as won/)
    assert.match(text, /4 deals would start to count as lost/)
    assert.match(text, /7 deals would start to count as open/)

    await pick(e, lost(e), 'Closed Lost')
    assert.match(textOf(panel(e)), /0 deals would start to count as lost/, 'the counts follow the boxes')
    assert.match(textOf(panel(e)), /5 deals would start to count as open/)
  })

  it('says no deal would count differently when none would, and draws no counts', async () => {
    const e = await open(detailOf(null))
    await e.press('Use these values')
    await e.quiet(200)

    const text = textOf(panel(e))
    assert.match(text, /What changes for your deals/)
    assert.match(text, /No deal would count differently\./)
    assert.doesNotMatch(text, /would start to count/)
  })

  it('says one deal as one deal', async () => {
    const e = await open(detailOf(null), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const base = previewOf(body)

          return { ...base, person: { ...base.person, changes: { to_won: 1, to_lost: 0, to_open: 1 }, notes: [] } } as unknown as PreviewResult
        },
      },
    })
    await pick(e, won(e), 'Deal Won')

    assert.match(textOf(panel(e)), /1 deal would start to count as won/)
    assert.match(textOf(panel(e)), /1 deal would start to count as open/)
  })

  it('draws nothing of its own when the server sent no counts and no sentences', async () => {
    const e = await open(detailOf(null), {
      handlers: {
        previewPolicy: async (_key, body) => ({ payload: body.payload, sentences: ruleSentences({ won_stage: 'Closed Won', lost_stage: 'Closed Lost' }), person: { as_of: TODAY, typical: true, person: null } }) as unknown as PreviewResult,
      },
    })
    await pick(e, won(e), 'Deal Won')

    assert.doesNotMatch(textOf(panel(e)), /What changes for your deals/)
  })

  it('names no person and has no "Show for" box, because the stages are the organisation’s', async () => {
    const e = await open()

    assert.doesNotMatch(textOf(panel(e)), /Show for/)
  })
})

describe('won and lost stages: the words on the screen', () => {
  afterEach(disposeAll)

  it('uses none of the maker’s words anywhere on the screen', async () => {
    const e = await open()
    await pick(e, lost(e), 'Deal Won')

    assert.deepEqual(bannedIn(e.text()), [])
  })
})
