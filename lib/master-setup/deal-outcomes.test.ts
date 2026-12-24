import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEAL_OUTCOMES_KEY,
  LOST_PATH,
  STANDARD_LOST,
  STANDARD_WON,
  WON_PATH,
  acceptDefaults,
  anyListed,
  choicesFor,
  cleanDraft,
  labelOf,
  listedSettings,
  readDraft,
  readPreview,
  sameDraft,
  stageChoices,
  withLost,
  withWon,
} from './deal-outcomes'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Won and lost stages" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the server's list of stages is read, which stage a box
 * offers when it holds one the list has dropped, and how the server's preview (the three counts and the sentences) is read. The settings are shaped as the contract lists them (`won_stage` and
 * `lost_stage`, each a choice whose starting value is today's word) and the stages as `pickers.stages` sends them.
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'choice', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting(WON_PATH, { default: 'Closed Won' }), setting(LOST_PATH, { default: 'Closed Lost' })]

const PICKERS = {
  stages: [
    { value: 'Prospecting', label: 'Prospecting' },
    { value: 'Closed Won', label: 'Closed Won' },
    { value: 'Closed Lost', label: 'Closed Lost' },
    { value: 'Deal Won', label: 'Won (signed)' },
    { value: 'Dropped', label: 'Dropped' },
  ],
}

describe('won and lost stages: the paths and the words', () => {
  it('names the area and its two settings the way the server does, and the two standard words', () => {
    assert.equal(DEAL_OUTCOMES_KEY, 'crm.deal_outcomes')
    assert.deepEqual([WON_PATH, LOST_PATH], ['won_stage', 'lost_stage'])
    assert.deepEqual([STANDARD_WON, STANDARD_LOST], ['Closed Won', 'Closed Lost'])
  })
})

describe('won and lost stages: which boxes the server lists', () => {
  it('lists a box for each setting the server names', () => {
    assert.deepEqual(listedSettings(SETTINGS), { won: true, lost: true })
    assert.deepEqual(listedSettings([SETTINGS[0]]), { won: true, lost: false })
    assert.deepEqual(listedSettings([]), { won: false, lost: false })
  })

  it('says whether there is anything to draw', () => {
    assert.equal(anyListed({ won: false, lost: false }), false)
    assert.equal(anyListed({ won: false, lost: true }), true)
  })
})

describe('won and lost stages: the stages the server lists', () => {
  it('reads the list as it came: in order, with the words people read', () => {
    assert.deepEqual(stageChoices(PICKERS).map((choice) => [choice.value, choice.label]), [['Prospecting', 'Prospecting'], ['Closed Won', 'Closed Won'], ['Closed Lost', 'Closed Lost'], ['Deal Won', 'Won (signed)'], ['Dropped', 'Dropped']])
  })

  it('leaves out what is not a stage, keeps a repeated one once and gives a stage with no words its own', () => {
    const list = { stages: [{ value: 'A', label: 'Alpha' }, { value: 'A', label: 'Again' }, { value: '', label: 'Empty' }, { value: 7, label: 'Number' }, 'B', null, { value: 'C' }, { value: 'D', label: '  ' }] } as unknown as typeof PICKERS

    assert.deepEqual(stageChoices(list), [{ value: 'A', label: 'Alpha' }, { value: 'C', label: 'C' }, { value: 'D', label: 'D' }])
  })

  it('has no stages when the server sent none or sent something that is not a list', () => {
    assert.deepEqual(stageChoices(undefined), [])
    assert.deepEqual(stageChoices({} as typeof PICKERS), [])
    assert.deepEqual(stageChoices({ stages: 'Closed Won' } as unknown as typeof PICKERS), [])
  })
})

describe('won and lost stages: reading a rule', () => {
  it('starts from today’s two words when nothing is saved, and says so', () => {
    const draft = readDraft(null, SETTINGS, PICKERS)

    assert.deepEqual([draft.won_stage, draft.lost_stage, draft.fromDefaults], ['Closed Won', 'Closed Lost', true])
    assert.deepEqual(draft.listed, { won: true, lost: true })
    assert.equal(draft.stages.length, 5)
  })

  it('starts from the server’s own starting values, and from today’s words when the server gives none', () => {
    const own = readDraft(null, [setting(WON_PATH, { default: 'Deal Won' }), setting(LOST_PATH, { default: 'Dropped' })], PICKERS)
    assert.deepEqual([own.won_stage, own.lost_stage], ['Deal Won', 'Dropped'])

    const none = readDraft(null, [setting(WON_PATH), setting(LOST_PATH)], PICKERS)
    assert.deepEqual([none.won_stage, none.lost_stage], ['Closed Won', 'Closed Lost'])
  })

  it('reads a saved rule as it is, and says it is saved', () => {
    const draft = readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS)

    assert.deepEqual([draft.won_stage, draft.lost_stage, draft.fromDefaults], ['Deal Won', 'Dropped', false])
  })

  it('takes today’s word for a stage a saved rule does not hold', () => {
    const draft = readDraft({ won_stage: 'Deal Won' }, SETTINGS, PICKERS)
    assert.deepEqual([draft.won_stage, draft.lost_stage], ['Deal Won', 'Closed Lost'])

    const odd = readDraft({ won_stage: 7, lost_stage: '' }, SETTINGS, PICKERS)
    assert.deepEqual([odd.won_stage, odd.lost_stage], ['Closed Won', 'Closed Lost'])
  })

  it('is the same twice', () => {
    assert.deepEqual(readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS), readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS))
  })
})

describe('won and lost stages: what is sent and what is a change', () => {
  it('sends both stages, in the order of the form, and only for the boxes the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS)), { won_stage: 'Deal Won', lost_stage: 'Dropped' })
    assert.deepEqual(cleanDraft(readDraft(null, [SETTINGS[1]], PICKERS)), { lost_stage: 'Closed Lost' })
    assert.deepEqual(cleanDraft(readDraft(null, [], PICKERS)), {})
  })

  it('counts a changed box as a change and the form that has not been touched as no change', () => {
    const base = readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS)

    assert.equal(sameDraft(base, readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS)), true)
    assert.equal(sameDraft(base, withWon(base, 'Closed Won')), false)
    assert.equal(sameDraft(base, withLost(base, 'Closed Lost')), false)
    assert.equal(sameDraft(withWon(base, 'Closed Won'), withWon(base, 'Closed Won')), true)
  })

  it('counts nothing saved as different from the same two words saved, so Save is not offered until the person chooses', () => {
    const nothing = readDraft(null, SETTINGS, PICKERS)
    const saved = readDraft({ won_stage: 'Closed Won', lost_stage: 'Closed Lost' }, SETTINGS, PICKERS)

    assert.equal(sameDraft(nothing, nothing), true)
    assert.equal(sameDraft(nothing, saved), false, 'the starting form is not a saved rule')
    assert.equal(sameDraft(acceptDefaults(nothing), saved), true, '"Use these values" is exactly the saved rule')
  })

  it('stops being the starting form the moment a box changes', () => {
    const nothing = readDraft(null, SETTINGS, PICKERS)

    assert.deepEqual([withWon(nothing, 'Deal Won').fromDefaults, withLost(nothing, 'Dropped').fromDefaults, acceptDefaults(nothing).fromDefaults], [false, false, false])
    assert.equal(withWon(nothing, 'Deal Won').won_stage, 'Deal Won')
    assert.equal(withLost(nothing, 'Dropped').lost_stage, 'Dropped')
    assert.equal(nothing.won_stage, 'Closed Won', 'the draft it came from is not changed')
  })
})

describe('won and lost stages: what a box offers', () => {
  it('offers the server’s list as it is when the box holds one of its stages', () => {
    const draft = readDraft({ won_stage: 'Deal Won', lost_stage: 'Dropped' }, SETTINGS, PICKERS)

    assert.deepEqual(choicesFor(draft, 'Deal Won').map((choice) => choice.value), ['Prospecting', 'Closed Won', 'Closed Lost', 'Deal Won', 'Dropped'])
  })

  it('keeps a stage the list has dropped under its own words after the others, so the box shows what it holds', () => {
    const draft = readDraft({ won_stage: 'Old stage', lost_stage: 'Dropped' }, SETTINGS, PICKERS)

    assert.deepEqual(choicesFor(draft, 'Old stage').slice(-2), [{ value: 'Dropped', label: 'Dropped' }, { value: 'Old stage', label: 'Old stage' }])
    assert.equal(choicesFor(draft, 'Old stage').length, 6)
  })

  it('gives the words people read for a stage, or the stage itself', () => {
    const draft = readDraft(null, SETTINGS, PICKERS)

    assert.equal(labelOf(draft, 'Deal Won'), 'Won (signed)')
    assert.equal(labelOf(draft, 'Old stage'), 'Old stage')
  })
})

describe('won and lost stages: the server’s preview', () => {
  const result = (person: Record<string, unknown>) => ({ payload: {}, sentences: [], person: { as_of: '2027-01-01', typical: true, person: null, ...person } }) as unknown as PreviewResult

  it('reads the three counts and the sentences as the server sent them', () => {
    const read = readPreview(result({ changes: { to_won: 3, to_lost: 4, to_open: 7 }, notes: ['3 deals are in Deal Won now; they will count as won.'] }))

    assert.deepEqual(read.counts, { toWon: 3, toLost: 4, toOpen: 7 })
    assert.deepEqual(read.notes, ['3 deals are in Deal Won now; they will count as won.'])
  })

  it('reads a count that came as a numeric string and shows nothing for a count that is not one', () => {
    assert.deepEqual(readPreview(result({ changes: { to_won: '2', to_lost: ' 0 ', to_open: '1' } })).counts, { toWon: 2, toLost: 0, toOpen: 1 })
    assert.equal(readPreview(result({ changes: { to_won: 2, to_lost: -1, to_open: 1 } })).counts, null)
    assert.equal(readPreview(result({ changes: { to_won: 2, to_lost: 'x', to_open: 1 } })).counts, null)
    assert.equal(readPreview(result({ changes: { to_won: 2.5, to_lost: 0, to_open: 1 } })).counts, null)
    assert.equal(readPreview(result({ changes: 'many' })).counts, null)
  })

  it('shows nothing when the server sent nothing, and leaves out a sentence that is not text or is empty', () => {
    const none = readPreview(result({}))
    assert.deepEqual([none.counts, none.notes], [null, []])

    assert.deepEqual(readPreview(result({ notes: ['One.', '', '  ', 7, null, 'Two.'] })).notes, ['One.', 'Two.'])
    assert.deepEqual(readPreview(result({ notes: 'One.' })).notes, [])
  })
})
