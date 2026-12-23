import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  LABEL_MAX,
  LOSS_REASONS_KEY,
  REASONS_MAX,
  REASONS_PATH,
  REQUIRED_PATH,
  acceptDefaults,
  addRow,
  anyListed,
  applyPreset,
  canAdd,
  cleanDraft,
  labelMax,
  labelPath,
  listedSettings,
  moveRow,
  nameOf,
  readDraft,
  readPreview,
  reasonPath,
  removeRow,
  rowMessages,
  sameDraft,
  standardWords,
  withLabel,
  withRequired,
  type LossReasonsDraft,
} from './loss-reasons'
import type { AreaSetting, PolicyPreset, PreviewResult } from '@/types/master-setup'

/**
 * "Loss reasons" as its form edits it, without a browser: what a rule is read as, what is sent (a code goes back as it came, a new row has none), what counts as a change, how rows are
 * added, moved and taken out, what the server's example does, which sentence belongs under which row, and how the server's preview is read. The settings are shaped as the contract lists
 * them (`reasons`, a `label_list` of one to 60 characters with the standard reasons as its starting value, and `required`, a flag).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const STANDARD = [
  { code: 'price', label: 'Price too high' },
  { code: 'no_budget', label: 'No budget' },
  { code: 'other', label: 'Other' },
]

const SETTINGS: AreaSetting[] = [
  setting('reasons', { type: 'label_list', unit: 'characters', min: 1, max: 60, default: STANDARD }),
  setting('required', { type: 'flag', default: false }),
]

const SAVED = { reasons: [{ code: 'price_too_high', label: 'Price too high' }, { code: 'went_cold', label: 'The buyer went cold' }], required: true }

const PRESET: PolicyPreset = { key: 'standard', label: 'Standard reasons', hint: 'Example', rules: { reasons: STANDARD, required: false } }

const draftOf = (raw: unknown = SAVED, settings: readonly AreaSetting[] = SETTINGS): LossReasonsDraft => readDraft(raw as Record<string, unknown> | null, settings)
const words = (draft: LossReasonsDraft): string[] => draft.rows.map((row) => row.label)

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences', () => {
    assert.equal(LOSS_REASONS_KEY, 'crm.loss_reasons')
    assert.equal(REASONS_PATH, 'reasons')
    assert.equal(REQUIRED_PATH, 'required')
    assert.equal(reasonPath(3), 'reasons.3')
    assert.equal(labelPath(3), 'reasons.3.label')
  })

  it('has at most 20 reasons of at most 60 characters', () => {
    assert.equal(REASONS_MAX, 20)
    assert.equal(LABEL_MAX, 60)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from no rows and the switch the server starts with, marked as not chosen yet', () => {
    const draft = draftOf(null)

    assert.deepEqual(draft.rows, [])
    assert.equal(draft.required, false)
    assert.equal(draft.fromDefaults, true)
    assert.deepEqual(draft.listed, { reasons: true, required: true })
    assert.equal(draft.labelMax, 60)
    assert.deepEqual(draft.standard, ['Price too high', 'No budget', 'Other'], 'the standard reasons, in the server\'s words, to say what applies before the first save')
  })

  it('starts the switch on only when the server says it starts on', () => {
    assert.equal(draftOf(null, [SETTINGS[0], setting('required', { type: 'flag', default: true })]).required, true)
    assert.equal(draftOf(null, [SETTINGS[0], setting('required', { type: 'flag', default: 'yes' })]).required, false)
    assert.equal(draftOf(null, [SETTINGS[0]]).required, false)
  })

  it('reads a saved rule: each row with its code, in order, and the switch', () => {
    const draft = draftOf()

    assert.deepEqual(draft.rows.map(({ code, label }) => ({ code, label })), SAVED.reasons)
    assert.equal(draft.required, true)
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a saved rule with an empty list as no rows, and keeps the switch', () => {
    const draft = draftOf({ reasons: [], required: true })

    assert.deepEqual(draft.rows, [])
    assert.equal(draft.required, true)
    assert.equal(draft.fromDefaults, false, 'saved with no rows: that is a rule, the standard reasons')
  })

  it('reads a rule with nothing in it as no rows and no switch', () => {
    assert.deepEqual(draftOf({}).rows, [])
    assert.equal(draftOf({}).required, false)
    assert.equal(draftOf({ reasons: 'price', required: 'yes' }).required, false, 'only a yes the server sent as a yes is a yes')
    assert.deepEqual(draftOf({ reasons: 'price' }).rows, [])
  })

  it('leaves out a member that is not a reason, and reads the rest', () => {
    const draft = draftOf({ reasons: [{ code: 'a', label: 'Fine' }, 'text', null, { code: 'b' }, { code: 'c', label: '   ' }, { code: 'd', label: 7 }, { code: 'e', label: 'Also fine' }], required: false })

    assert.deepEqual(words(draft), ['Fine', 'Also fine'])
  })

  it('gives a row a name for this screen alone, the same each time the same rule is read, and never the same to two rows', () => {
    const a = draftOf()
    const b = draftOf()

    assert.deepEqual(a.rows.map((row) => row.key), b.rows.map((row) => row.key))
    assert.equal(new Set(a.rows.map((row) => row.key)).size, 2)

    const twice = draftOf({ reasons: [{ code: 'a', label: 'One' }, { code: 'a', label: 'Two' }], required: false })
    assert.equal(new Set(twice.rows.map((row) => row.key)).size, 2, 'even a code that came twice')
  })

  it('knows which of the two settings the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { reasons: true, required: true })
    assert.deepEqual(listedSettings([SETTINGS[1]]), { reasons: false, required: true })
    assert.deepEqual(listedSettings([SETTINGS[0]]), { reasons: true, required: false })
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(anyListed(listedSettings([SETTINGS[1]])), true)
  })

  it('takes the longest reason from what the server lists, else 60', () => {
    assert.equal(labelMax(SETTINGS), 60)
    assert.equal(labelMax([setting('reasons', { max: 40 })]), 40)
    assert.equal(labelMax([setting('reasons', { max: '45' as unknown as number })]), 45)
    assert.equal(labelMax([setting('reasons', { max: 0 })]), 60)
    assert.equal(labelMax([setting('reasons', { max: null })]), 60)
    assert.equal(labelMax([]), 60)
  })

  it('reads the standard reasons the server gives as the starting value, in the words only', () => {
    assert.deepEqual(standardWords(SETTINGS), ['Price too high', 'No budget', 'Other'])
    assert.deepEqual(standardWords([setting('reasons', { default: null })]), [])
    assert.deepEqual(standardWords([]), [])
  })
})

describe('what is sent', () => {
  it('sends every listed setting: each row as it stands, the code back as it came, then the switch', () => {
    assert.deepEqual(cleanDraft(draftOf()), { reasons: SAVED.reasons, required: true })
  })

  it('sends a row that was just added with its words only, so the server makes the code', () => {
    const next = withLabel(addRow(draftOf()), 2, 'A new reason')

    assert.deepEqual(cleanDraft(next).reasons, [...SAVED.reasons, { label: 'A new reason' }])
  })

  it('sends a row with an empty box as it is, so the server\'s sentence is the one a person reads', () => {
    assert.deepEqual(cleanDraft(addRow(draftOf({ reasons: [], required: false }))), { reasons: [{ label: '' }], required: false })
  })

  it('trims the words and keeps the code of a reworded row', () => {
    const next = withLabel(draftOf(), 0, '   Too expensive for us  ')

    assert.deepEqual((cleanDraft(next).reasons as unknown[])[0], { code: 'price_too_high', label: 'Too expensive for us' })
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(draftOf(SAVED, [SETTINGS[0]])), { reasons: SAVED.reasons })
    assert.deepEqual(cleanDraft(draftOf(SAVED, [SETTINGS[1]])), { required: true })
    assert.deepEqual(cleanDraft(draftOf(SAVED, [])), {})
  })

  it('sends an empty list as an empty list, which is the standard reasons', () => {
    assert.deepEqual(cleanDraft(draftOf(null)), { reasons: [], required: false })
  })
})

describe('what counts as a change', () => {
  it('is nothing when nothing was touched, and a starting form is not the same as the saved standard', () => {
    assert.equal(sameDraft(draftOf(), draftOf()), true)
    assert.equal(sameDraft(draftOf(null), draftOf({ reasons: [], required: false })), false, 'nothing saved yet versus the standard saved on purpose')
    assert.equal(sameDraft(draftOf(null), draftOf(null)), true)
  })

  it('is a word, a row, an order, or the switch', () => {
    const base = draftOf()

    assert.equal(sameDraft(base, withLabel(base, 0, 'Too expensive')), false)
    assert.equal(sameDraft(base, withLabel(base, 0, 'Price too high   ')), true, 'a space at the end is not a word')
    assert.equal(sameDraft(base, removeRow(base, 1)), false)
    assert.equal(sameDraft(base, moveRow(base, 0, 1)), false)
    assert.equal(sameDraft(base, withRequired(base, false)), false)
    assert.equal(sameDraft(base, withRequired(base, true)), true)
  })

  it('does not see the names a row has on screen', () => {
    const a = draftOf()
    const b = { ...a, rows: a.rows.map((row, index) => ({ ...row, key: `other:${index}` })) }

    assert.equal(sameDraft(a, b), true)
  })

  it('is not a change to add a row nobody typed in, until it has words (it is sent, and the server says what is wrong)', () => {
    const base = draftOf()
    const added = addRow(base)

    assert.equal(sameDraft(base, added), false, 'the empty row is sent')
    assert.equal((cleanDraft(added).reasons as unknown[]).length, 3)
  })
})

describe('changing the rows', () => {
  it('adds a row with no code at the end, and every added row has a name of its own', () => {
    const one = addRow(draftOf())
    const two = addRow(one)

    assert.equal(one.rows.length, 3)
    assert.deepEqual(one.rows[2], { key: one.rows[2].key, code: null, label: '' })
    assert.equal(new Set(two.rows.map((row) => row.key)).size, 4)
    assert.equal(one.fromDefaults, false)
  })

  it('does not add a twenty-first row', () => {
    let draft = draftOf({ reasons: [], required: false })
    for (let n = 0; n < REASONS_MAX; n += 1) draft = addRow(draft)

    assert.equal(draft.rows.length, 20)
    assert.equal(canAdd(draft), false)
    assert.ok(addRow(draft) === draft, 'the same draft comes back')
    assert.equal(canAdd(draftOf()), true)
  })

  it('changes the words of one row and keeps its code', () => {
    const next = withLabel(draftOf(), 1, 'Went quiet')

    assert.deepEqual(words(next), ['Price too high', 'Went quiet'])
    assert.equal(next.rows[1].code, 'went_cold', 'renaming is not making a new reason')
    assert.equal(next.rows[1].key, draftOf().rows[1].key, 'and the row keeps its name on screen, so its box keeps focus')
  })

  it('does not change a row that is not there', () => {
    const base = draftOf()

    assert.ok(withLabel(base, 7, 'x') === base)
    assert.ok(withLabel(base, -1, 'x') === base)
    assert.ok(removeRow(base, 7) === base)
    assert.ok(removeRow(base, -1) === base)
  })

  it('takes a row out and leaves the others in their order', () => {
    const base = draftOf({ reasons: [{ code: 'a', label: 'A' }, { code: 'b', label: 'B' }, { code: 'c', label: 'C' }], required: false })

    assert.deepEqual(words(removeRow(base, 0)), ['B', 'C'])
    assert.deepEqual(words(removeRow(base, 1)), ['A', 'C'])
    assert.deepEqual(words(removeRow(base, 2)), ['A', 'B'])
    assert.deepEqual(words(removeRow(removeRow(removeRow(base, 0), 0), 0)), [], 'the last one too')
  })

  it('moves a row one place and keeps every row\'s code and name', () => {
    const base = draftOf({ reasons: [{ code: 'a', label: 'A' }, { code: 'b', label: 'B' }, { code: 'c', label: 'C' }], required: false })

    assert.deepEqual(words(moveRow(base, 2, -1)), ['A', 'C', 'B'])
    assert.deepEqual(words(moveRow(base, 0, 1)), ['B', 'A', 'C'])
    assert.deepEqual(moveRow(base, 1, 1).rows.map((row) => row.code), ['a', 'c', 'b'])
    assert.deepEqual(moveRow(base, 1, 1).rows.map((row) => row.key), [base.rows[0].key, base.rows[2].key, base.rows[1].key])
  })

  it('does not move the first row up, the last row down, or a row that is not there', () => {
    const base = draftOf()

    assert.ok(moveRow(base, 0, -1) === base)
    assert.ok(moveRow(base, 1, 1) === base)
    assert.ok(moveRow(base, 5, -1) === base)
    assert.ok(moveRow(base, -1, 1) === base)
  })

  it('changes the switch, and every change leaves the starting form behind', () => {
    const start = draftOf(null)

    for (const next of [withLabel(addRow(start), 0, 'x'), removeRow(addRow(start), 0), moveRow(addRow(addRow(start)), 0, 1), withRequired(start, true), addRow(start), acceptDefaults(start)]) {
      assert.equal(next.fromDefaults, false)
    }
    assert.equal(withRequired(draftOf(), false).required, false)
  })

  it('accepts the starting form as the rule: the standard reasons, as they are', () => {
    const accepted = acceptDefaults(draftOf(null))

    assert.equal(accepted.fromDefaults, false)
    assert.equal(sameDraft(draftOf(null), accepted), false, 'a difference: Save is on')
    assert.deepEqual(cleanDraft(accepted), { reasons: [], required: false })
  })
})

describe('naming a row', () => {
  it('is its words, or "reason N" while the box is empty', () => {
    const fallback = (position: number) => `reason ${position}`
    const draft = addRow(draftOf())

    assert.equal(nameOf(draft.rows[0], 0, fallback), 'Price too high')
    assert.equal(nameOf(draft.rows[2], 2, fallback), 'reason 3')
    assert.equal(nameOf({ key: 'k', code: null, label: '   ' }, 4, fallback), 'reason 5')
    assert.equal(nameOf({ key: 'k', code: 'x', label: '  Spaced  ' }, 0, fallback), 'Spaced')
  })
})

describe('the example', () => {
  it('fills the rows with the example\'s reasons, each with its own code, and leaves the switch as it is', () => {
    const base = withRequired(draftOf(null), true)
    const next = applyPreset(base, PRESET)

    assert.deepEqual(next.rows.map(({ code, label }) => ({ code, label })), STANDARD)
    assert.equal(next.required, true, 'the example is a list of reasons, not a decision about whether one is needed')
    assert.equal(next.fromDefaults, false)
    assert.deepEqual(cleanDraft(next), { reasons: STANDARD, required: true })
  })

  it('replaces the rows that are there, because it is the whole list', () => {
    const next = applyPreset(draftOf(), PRESET)

    assert.deepEqual(words(next), ['Price too high', 'No budget', 'Other'])
  })

  it('changes nothing when the rows are already the example\'s', () => {
    const once = applyPreset(draftOf({ reasons: [], required: false }), PRESET)

    assert.ok(applyPreset(once, PRESET) === once)
  })

  it('still moves a form that has not been touched off its starting point, because the person chose', () => {
    const start = draftOf(null)
    const next = applyPreset(start, { ...PRESET, rules: { reasons: [], required: false } })

    assert.equal(next.fromDefaults, false)
  })

  it('does nothing when the server does not list the reasons, and reads a bad example as no rows', () => {
    const none = draftOf(SAVED, [SETTINGS[1]])
    assert.ok(applyPreset(none, PRESET) === none)

    const bad = applyPreset(draftOf(), { ...PRESET, rules: { reasons: 'price' } })
    assert.deepEqual(bad.rows, [])
  })
})

describe('what the server said about a row', () => {
  it('is the sentence for its words, then the one for the row as a whole', () => {
    assert.deepEqual(rowMessages({ 'reasons.1.label': 'Use at most 60 characters.', 'reasons.1': 'This row is wrong.' }, 1), ['Use at most 60 characters.', 'This row is wrong.'])
  })

  it('is nothing for a row the server had nothing to say about, and never another row\'s', () => {
    const errors = { 'reasons.0.label': 'Write the reason, or remove this row.', 'reasons.10.label': 'Two reasons cannot have the same words.' }

    assert.deepEqual(rowMessages(errors, 1), [])
    assert.deepEqual(rowMessages(errors, 0), ['Write the reason, or remove this row.'])
    assert.deepEqual(rowMessages(errors, 10), ['Two reasons cannot have the same words.'])
    assert.deepEqual(rowMessages({}, 0), [])
  })
})

describe('what the server\'s preview says', () => {
  const result = (person: Record<string, unknown>) => ({ payload: {}, sentences: [], person: { as_of: '2026-12-23', typical: true, person: null, leave_types: [], ...person } }) as unknown as PreviewResult

  it('is the reasons a lost deal will offer, in order, as words only, and the switch', () => {
    const read = readPreview(result({ reasons: [{ code: 'price_too_high', label: 'Price too high' }, { code: 'no_budget', label: 'No budget' }], required: true }))

    assert.deepEqual(read, { reasons: ['Price too high', 'No budget'], required: true })
    assert.doesNotMatch(JSON.stringify(read), /price_too_high|no_budget/, 'a code is never drawn')
  })

  it('is an empty list and no switch for what the server did not send', () => {
    assert.deepEqual(readPreview(result({})), { reasons: [], required: null })
    assert.deepEqual(readPreview(result({ reasons: 'price', required: 'yes' })), { reasons: [], required: null })
  })

  it('leaves out a member that is not a reason', () => {
    assert.deepEqual(readPreview(result({ reasons: [{ code: 'a', label: 'Fine' }, null, 'text', { code: 'b' }, { code: 'c', label: '' }], required: false })).reasons, ['Fine'])
  })
})
