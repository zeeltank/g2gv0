import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DOCUMENT_RETENTION_KEY,
  KEEP_DAYS_BOUNDS,
  KEEP_DAYS_PATH,
  KEEP_DAYS_TYPED_MAX,
  acceptDefaults,
  cleanDraft,
  dayBounds,
  daysOf,
  isListed,
  isTyping,
  keepDaysDefault,
  readDraft,
  readPreview,
  sameDraft,
  showDays,
  withKeepDays,
} from './document-retention'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Keeping time of documents" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, what a person may type into the box, and how the
 * server's worked sentence is read. The setting is shaped as the area lists it (`keep_days`, a whole number of days from 30 to 36500, empty for no keeping time).
 */

const setting = (over: Partial<AreaSetting> = {}): AreaSetting => ({ key: 'keep_days', label: 'Keep days', type: 'whole', unit: 'days', min: 30, max: 36500, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting()]

/** A preview as the server sends it: the sentence it wrote for one document. */
const previewWith = (examples: unknown): PreviewResult => ({ payload: {}, sentences: [], person: { as_of: '2026-12-21', typical: true, person: null, leave_types: [], keep_days: 365, examples } as unknown as PreviewResult['person'] })

describe('the area', () => {
  it('is the one the server names, with the path it uses for its sentence', () => {
    assert.equal(DOCUMENT_RETENTION_KEY, 'documents.retention')
    assert.equal(KEEP_DAYS_PATH, 'keep_days')
  })

  it('starts the hint from 30 to 36500 days, which is what the server takes', () => {
    assert.deepEqual({ ...KEEP_DAYS_BOUNDS }, { min: 30, max: 36500 })
  })
})

describe('reading a rule', () => {
  it('starts a new rule with the box empty, marked as not chosen yet: today’s behaviour', () => {
    assert.deepEqual(readDraft(null, SETTINGS), { keep_days: null, fromDefaults: true, listed: true, bounds: { min: 30, max: 36500 } })
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft({ keep_days: 365 }, SETTINGS)
    assert.equal(draft.keep_days, 365)
    assert.equal(draft.fromDefaults, false, 'a saved rule is a choice')
  })

  it('reads a rule that was saved with no number as an empty box that is a choice, whether the server sends it as an empty object or as an empty list', () => {
    for (const saved of [{}, [] as unknown as Record<string, unknown>, { keep_days: null }]) {
      const draft = readDraft(saved, SETTINGS)
      assert.equal(draft.keep_days, null)
      assert.equal(draft.fromDefaults, false)
    }
  })

  it('reads a number the server wrote as text, and nothing that is not a whole number of days', () => {
    assert.equal(readDraft({ keep_days: '730' }, SETTINGS).keep_days, 730)
    assert.equal(readDraft({ keep_days: ' 730 ' }, SETTINGS).keep_days, 730)

    for (const odd of ['abc', '', '36.5', '-30', -30, 36.5, true, [365], { days: 365 }, undefined, NaN]) {
      assert.equal(readDraft({ keep_days: odd }, SETTINGS).keep_days, null, `${JSON.stringify(odd)} is no number of days`)
    }
  })

  it('starts from the number the server lists, when it is a whole number inside what it takes, else from nothing', () => {
    assert.equal(keepDaysDefault([setting({ default: 365 })]), 365)
    assert.equal(keepDaysDefault([setting({ default: '365' })]), 365)
    assert.equal(readDraft(null, [setting({ default: 365 })]).keep_days, 365)
    assert.equal(readDraft(null, [setting({ default: 365 })]).fromDefaults, true, 'a starting number is still not a choice')

    for (const odd of [null, undefined, 10, 99999, 'soon', 365.5, true]) {
      assert.equal(keepDaysDefault([setting({ default: odd })]), null, `${JSON.stringify(odd)} is not a number to start from`)
    }
    assert.equal(keepDaysDefault([]), null)
  })

  it('knows whether the server lists the box at all', () => {
    assert.equal(isListed(SETTINGS), true)
    assert.equal(isListed([]), false)
    assert.equal(isListed([{ ...setting(), key: 'something_else' }]), false)
    assert.equal(readDraft(null, []).listed, false)
  })

  it('takes the range for the hint from the server when it says one that makes sense, else 30 to 36500', () => {
    assert.deepEqual(dayBounds([setting({ min: 60, max: 3650 })]), { min: 60, max: 3650 })
    assert.deepEqual(dayBounds([setting({ min: 1, max: 100 })]), { min: 1, max: 100 })

    for (const odd of [{ min: null, max: null }, { min: 0, max: 100 }, { min: 500, max: 100 }, { min: 30, max: null }, { min: null, max: 36500 }]) {
      assert.deepEqual(dayBounds([setting(odd)]), { min: 30, max: 36500 }, JSON.stringify(odd))
    }
    assert.deepEqual(dayBounds([]), { min: 30, max: 36500 })
  })
})

describe('what is sent', () => {
  it('sends the one key, a number as it is and an empty box as null, so the server stores nothing at all for it', () => {
    assert.deepEqual(cleanDraft(readDraft({ keep_days: 365 }, SETTINGS)), { keep_days: 365 })
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { keep_days: null })
    assert.deepEqual(cleanDraft(withKeepDays(readDraft(null, SETTINGS), null)), { keep_days: null })
  })

  it('sends a number the server will refuse, so that it can say why next to the box', () => {
    assert.deepEqual(cleanDraft(withKeepDays(readDraft(null, SETTINGS), 29)), { keep_days: 29 })
    assert.deepEqual(cleanDraft(withKeepDays(readDraft(null, SETTINGS), 36501)), { keep_days: 36501 })
  })

  it('sends nothing for a box the server does not list', () => {
    assert.deepEqual(cleanDraft(readDraft({ keep_days: 365 }, [])), {})
  })

  it('sends nothing but the listed key, whatever else the saved rule held', () => {
    assert.deepEqual(cleanDraft(readDraft({ keep_days: 365, other: 'x' }, SETTINGS)), { keep_days: 365 })
  })
})

describe('what counts as a change', () => {
  it('is nothing for a form that has not been touched', () => {
    assert.equal(sameDraft(readDraft(null, SETTINGS), readDraft(null, SETTINGS)), true)
    assert.equal(sameDraft(readDraft({ keep_days: 365 }, SETTINGS), readDraft({ keep_days: 365 }, SETTINGS)), true)
  })

  it('is another number, a number cleared, or a number typed into an empty box', () => {
    const saved = readDraft({ keep_days: 365 }, SETTINGS)
    assert.equal(sameDraft(saved, withKeepDays(saved, 366)), false)
    assert.equal(sameDraft(saved, withKeepDays(saved, null)), false)

    const empty = readDraft({}, SETTINGS)
    assert.equal(sameDraft(empty, withKeepDays(empty, 365)), false)
  })

  it('is typing the same number again as no change', () => {
    const saved = readDraft({ keep_days: 365 }, SETTINGS)
    assert.equal(sameDraft(saved, withKeepDays(saved, 365)), true)
  })

  it('counts "Use this value" as a change, so an organisation can keep the empty box as its own choice', () => {
    const start = readDraft(null, SETTINGS)
    const chosen = acceptDefaults(start)
    assert.equal(chosen.fromDefaults, false)
    assert.equal(chosen.keep_days, null)
    assert.equal(sameDraft(start, chosen), false)
    assert.deepEqual(cleanDraft(chosen), { keep_days: null })
  })

  it('counts typing as a choice: the draft is no longer where the form started', () => {
    const typed = withKeepDays(readDraft(null, SETTINGS), 365)
    assert.equal(typed.fromDefaults, false)
    assert.equal(withKeepDays(readDraft(null, SETTINGS), null).fromDefaults, false, 'clearing an untouched box is a choice too')
  })

  it('does not change the draft it is given', () => {
    const start = readDraft(null, SETTINGS)
    withKeepDays(start, 365)
    acceptDefaults(start)
    assert.equal(start.keep_days, null)
    assert.equal(start.fromDefaults, true)
  })
})

describe('what the box takes', () => {
  it('takes digits and nothing else, and an empty box', () => {
    for (const ok of ['', '3', '30', '365', '36500', '007']) assert.equal(isTyping(ok), true, ok)
    for (const no of ['abc', '36.5', '3 0', '-30', '+30', '1e3', '٣٠', '3,650']) assert.equal(isTyping(no), false, no)
  })

  it('takes no more digits than the most days ever need, and a number that long is still sent and refused in the server’s words', () => {
    assert.equal(KEEP_DAYS_TYPED_MAX, 6)
    assert.equal(isTyping('999999'), true)
    assert.equal(isTyping('9999999'), false)
    assert.equal(daysOf('999999'), 999999)
  })

  it('reads what is typed as a number, and nothing typed as no keeping time', () => {
    assert.equal(daysOf(''), null)
    assert.equal(daysOf('   '), null)
    assert.equal(daysOf('365'), 365)
    assert.equal(daysOf('007'), 7)
    assert.equal(daysOf('0'), 0, 'a 0 is a number the server will refuse, not an empty box')
  })

  it('shows a number as digits and no keeping time as an empty box', () => {
    assert.equal(showDays(365), '365')
    assert.equal(showDays(null), '')
    assert.equal(showDays(0), '0')
  })
})

describe('what the server’s preview says', () => {
  const SENTENCE = 'A document added on 21 Dec 2026 is kept until 21 Dec 2027 and marked from 22 Dec 2027.'

  it('reads the sentence the server wrote, as it wrote it', () => {
    assert.deepEqual(readPreview(previewWith([{ added: '2026-12-21', keep_until: '2027-12-21', marked_from: '2027-12-22', sentence: SENTENCE }])), { sentences: [SENTENCE] })
  })

  it('reads every sentence, in the server’s order, and trims the spaces round it', () => {
    assert.deepEqual(readPreview(previewWith([{ sentence: ' one. ' }, { sentence: 'two.' }])).sentences, ['one.', 'two.'])
  })

  it('has no example for an empty box: the server sends an empty list', () => {
    assert.deepEqual(readPreview(previewWith([])), { sentences: [] })
  })

  it('draws nothing it was not given: a missing list, something that is not a list, and a member with no sentence are not examples', () => {
    assert.deepEqual(readPreview(previewWith(undefined)), { sentences: [] })

    for (const odd of [null, 'a sentence', 42, {}, { sentence: 'one.' }]) {
      assert.deepEqual(readPreview(previewWith(odd)), { sentences: [] }, JSON.stringify(odd))
    }

    assert.deepEqual(readPreview(previewWith([null, 7, 'x', [], {}, { sentence: '' }, { sentence: '   ' }, { sentence: 5 }, { added: '2026-12-21' }])), { sentences: [] })
    assert.deepEqual(readPreview(previewWith([{ sentence: 5 }, { sentence: 'kept.' }, null])), { sentences: ['kept.'] })
  })

  it('never builds a sentence out of dates: the days alone are no example', () => {
    assert.deepEqual(readPreview(previewWith([{ added: '2026-12-21', keep_until: '2027-12-21', marked_from: '2027-12-22' }])), { sentences: [] })
  })

  it('reads an answer with no person bag at all as no example', () => {
    assert.deepEqual(readPreview({ payload: {}, sentences: [] } as unknown as PreviewResult), { sentences: [] })
  })
})
