import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CHOICE_FALLBACK,
  CHOICE_KEYS,
  DAY_OF_PAY_PATH,
  FIELDS,
  GRACE_DAYS_BOUNDS,
  GRACE_DAYS_DEFAULT,
  GRACE_DAYS_PATH,
  LEAVING_RULES_KEY,
  NOTICE_PATH,
  acceptDefaults,
  anyListed,
  choiceDefault,
  choicesOf,
  cleanDraft,
  dayBounds,
  daysFromText,
  graceDaysDefault,
  isListed,
  isTyping,
  listedSettings,
  readDraft,
  readPreview,
  sameDraft,
  serverWords,
  withChoice,
  withGraceDays,
} from './leaving-rules'
import type { AreaSetting, PreviewResult, SettingOption } from '@/types/master-setup'

/**
 * "Leaving the company" as its form edits it, without a browser: what a rule is read as, what is sent (all three settings, every time), what counts as a change, which words a choice offers, what
 * a person may type into the box, and how the server's worked sentences are read. The settings are shaped as the area lists them (the contract: Docs/week-2026-12-28/evidence-s2/e-contract.md, section 4).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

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

const SETTINGS: AreaSetting[] = [
  setting('access_grace_days', { unit: 'days', min: 0, max: 365, default: 30 }),
  setting('day_of_pay_basis', { type: 'choice', default: 'calendar_days', options: DAY_OPTIONS }),
  setting('recover_unserved_notice', { type: 'choice', default: 'not_decided', options: NOTICE_OPTIONS }),
]

const SAVED = { access_grace_days: 45, day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'basic' }

const previewWith = (examples: unknown): PreviewResult => ({ payload: {}, sentences: [], person: { as_of: '2026-12-30', typical: true, person: null, leave_types: [], examples } as unknown as PreviewResult['person'] })

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences, in the order they are filled in', () => {
    assert.equal(LEAVING_RULES_KEY, 'people.leaving_rules')
    assert.deepEqual([...FIELDS], ['access_grace_days', 'day_of_pay_basis', 'recover_unserved_notice'])
    assert.deepEqual([GRACE_DAYS_PATH, DAY_OF_PAY_PATH, NOTICE_PATH], [...FIELDS])
    assert.deepEqual([...CHOICE_KEYS], ['day_of_pay_basis', 'recover_unserved_notice'])
  })

  it('starts from 30 days and a range of 0 to 365, which is what the server takes', () => {
    assert.equal(GRACE_DAYS_DEFAULT, 30)
    assert.deepEqual({ ...GRACE_DAYS_BOUNDS }, { min: 0, max: 365 })
  })

  it('has the words of the contract for each choice, in its order, as a stand-in', () => {
    assert.deepEqual(CHOICE_FALLBACK.day_of_pay_basis.options.map((option) => option.value), ['calendar_days', 'fixed_30', 'shift_working_days'])
    assert.deepEqual(CHOICE_FALLBACK.recover_unserved_notice.options.map((option) => option.value), ['not_decided', 'none', 'basic'])
    assert.deepEqual([...CHOICE_FALLBACK.day_of_pay_basis.options], DAY_OPTIONS)
    assert.deepEqual([...CHOICE_FALLBACK.recover_unserved_notice.options], NOTICE_OPTIONS)
    assert.equal(CHOICE_FALLBACK.day_of_pay_basis.start, 'calendar_days')
    assert.equal(CHOICE_FALLBACK.recover_unserved_notice.start, 'not_decided')
  })
})

describe('reading a rule', () => {
  it('starts a new rule from the values everybody already gets, marked as not chosen yet', () => {
    const draft = readDraft(null, SETTINGS)

    assert.equal(draft.access_grace_days, 30)
    assert.equal(draft.day_of_pay_basis, 'calendar_days')
    assert.equal(draft.recover_unserved_notice, 'not_decided')
    assert.equal(draft.fromDefaults, true)
    assert.deepEqual(draft.listed, { access_grace_days: true, day_of_pay_basis: true, recover_unserved_notice: true })
    assert.deepEqual(draft.bounds, { min: 0, max: 365 })
    assert.deepEqual(draft.kept, {})
  })

  it('reads a saved rule as it is, and as a choice', () => {
    const draft = readDraft(SAVED, SETTINGS)

    assert.equal(draft.access_grace_days, 45)
    assert.equal(draft.day_of_pay_basis, 'fixed_30')
    assert.equal(draft.recover_unserved_notice, 'basic')
    assert.equal(draft.fromDefaults, false)
  })

  it('reads 0 as a real answer: the login goes the day after the last working day', () => {
    assert.equal(readDraft({ ...SAVED, access_grace_days: 0 }, SETTINGS).access_grace_days, 0)
    assert.equal(readDraft({ ...SAVED, access_grace_days: '0' }, SETTINGS).access_grace_days, 0)
  })

  it('reads a number the server wrote as text, and falls back to the starting number for anything that is not a whole number of days', () => {
    assert.equal(readDraft({ access_grace_days: ' 60 ' }, SETTINGS).access_grace_days, 60)

    for (const odd of ['abc', '', '6.5', '-3', -3, 6.5, true, null, [30], { days: 30 }, undefined, NaN]) {
      assert.equal(readDraft({ access_grace_days: odd }, SETTINGS).access_grace_days, 30, `${JSON.stringify(odd)} is no number of days`)
    }
  })

  it('starts a box the saved rule does not hold from its own starting value (a rule saved before the other two existed)', () => {
    const draft = readDraft({ access_grace_days: 45 }, SETTINGS)

    assert.equal(draft.access_grace_days, 45)
    assert.equal(draft.day_of_pay_basis, 'calendar_days')
    assert.equal(draft.recover_unserved_notice, 'not_decided')
    assert.equal(draft.fromDefaults, false, 'it is a saved rule all the same')
  })

  it('starts a choice from its own starting value when the saved word is not one the server offers', () => {
    for (const odd of ['weekly', '', null, 7, ['fixed_30'], undefined, 'FIXED_30']) {
      const draft = readDraft({ ...SAVED, day_of_pay_basis: odd, recover_unserved_notice: odd }, SETTINGS)

      assert.equal(draft.day_of_pay_basis, 'calendar_days', JSON.stringify(odd))
      assert.equal(draft.recover_unserved_notice, 'not_decided', JSON.stringify(odd))
    }
  })

  it('reads a rule that came as an empty list (how PHP writes an empty array) as a rule that starts every box from its own value', () => {
    const draft = readDraft([] as unknown as Record<string, unknown>, SETTINGS)

    assert.deepEqual([draft.access_grace_days, draft.day_of_pay_basis, draft.recover_unserved_notice], [30, 'calendar_days', 'not_decided'])
    assert.equal(draft.fromDefaults, false)
    assert.deepEqual(draft.kept, {})
  })

  it('starts from the number the server lists, when it is a whole number inside what it takes, else from 30', () => {
    const days = (over: Partial<AreaSetting>) => [setting('access_grace_days', { min: 0, max: 365, ...over })]

    assert.equal(graceDaysDefault(days({ default: 14 })), 14)
    assert.equal(graceDaysDefault(days({ default: '14' })), 14)
    assert.equal(readDraft(null, days({ default: 14 })).access_grace_days, 14)
    assert.equal(readDraft(null, days({ default: 14 })).fromDefaults, true, 'a starting number is still not a choice')

    for (const odd of [null, undefined, 400, -1, 'soon', 14.5, true]) assert.equal(graceDaysDefault(days({ default: odd })), 30, `${JSON.stringify(odd)} is not a number to start from`)
    assert.equal(graceDaysDefault([]), 30)
  })

  it('takes the range for the hint from the server when it says one that makes sense, else 0 to 365', () => {
    assert.deepEqual(dayBounds([setting('access_grace_days', { min: 0, max: 90 })]), { min: 0, max: 90 })
    assert.deepEqual(dayBounds([setting('access_grace_days', { min: 7, max: 30 })]), { min: 7, max: 30 })

    for (const odd of [{ min: null, max: null }, { min: 500, max: 100 }, { min: 0, max: null }, { min: null, max: 365 }]) {
      assert.deepEqual(dayBounds([setting('access_grace_days', odd)]), { min: 0, max: 365 }, JSON.stringify(odd))
    }
    assert.deepEqual(dayBounds([]), { min: 0, max: 365 })
  })
})

describe('which boxes the server lists', () => {
  it('knows each one on its own', () => {
    assert.deepEqual(listedSettings(SETTINGS), { access_grace_days: true, day_of_pay_basis: true, recover_unserved_notice: true })
    assert.deepEqual(listedSettings([SETTINGS[1]]), { access_grace_days: false, day_of_pay_basis: true, recover_unserved_notice: false })
    assert.deepEqual(listedSettings([]), { access_grace_days: false, day_of_pay_basis: false, recover_unserved_notice: false })
    assert.deepEqual(listedSettings([setting('something_else')]), { access_grace_days: false, day_of_pay_basis: false, recover_unserved_notice: false })
  })

  it('knows whether there is anything to draw', () => {
    assert.equal(anyListed(listedSettings(SETTINGS)), true)
    assert.equal(anyListed(listedSettings([SETTINGS[2]])), true)
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(isListed(SETTINGS), true)
    assert.equal(isListed([SETTINGS[1]]), false)
  })
})

describe('the words of a choice', () => {
  it('are the server’s own, in its order, as it labelled them', () => {
    assert.deepEqual(choicesOf(SETTINGS, 'day_of_pay_basis'), DAY_OPTIONS)
    const odd: SettingOption[] = [{ value: 'a', label: 'First word' }, { value: 'b', label: 'Second word' }]

    assert.deepEqual(choicesOf([setting('day_of_pay_basis', { options: odd })], 'day_of_pay_basis'), odd)
  })

  it('keep only what is a value and a label', () => {
    const sent = [{ value: 'a', label: 'First word' }, { value: '', label: 'No value' }, { value: 'b', label: '' }, { value: 3, label: 'Not text' }, null, 'text', { label: 'No value either' }] as unknown as SettingOption[]

    assert.deepEqual(choicesOf([setting('day_of_pay_basis', { options: sent })], 'day_of_pay_basis'), [{ value: 'a', label: 'First word' }])
  })

  it('are the contract’s words when the server lists the choice and sends none, so the box is never drawn empty', () => {
    assert.deepEqual(choicesOf([setting('day_of_pay_basis', { options: [] })], 'day_of_pay_basis'), DAY_OPTIONS)
    assert.deepEqual(choicesOf([setting('recover_unserved_notice', { options: undefined as never })], 'recover_unserved_notice'), NOTICE_OPTIONS)
    assert.deepEqual(choicesOf([], 'recover_unserved_notice'), NOTICE_OPTIONS)
  })

  it('start from the server’s own default when it is one of the words offered, else from the contract’s starting word, else from the first', () => {
    assert.equal(choiceDefault([setting('day_of_pay_basis', { options: DAY_OPTIONS, default: 'fixed_30' })], 'day_of_pay_basis'), 'fixed_30')
    assert.equal(choiceDefault([setting('day_of_pay_basis', { options: DAY_OPTIONS, default: 'weekly' })], 'day_of_pay_basis'), 'calendar_days')
    assert.equal(choiceDefault([setting('day_of_pay_basis', { options: DAY_OPTIONS, default: null })], 'day_of_pay_basis'), 'calendar_days')
    assert.equal(choiceDefault([setting('day_of_pay_basis', { options: [{ value: 'x', label: 'Only word' }], default: null })], 'day_of_pay_basis'), 'x')
  })

  it('change nothing when a word the server did not offer is chosen', () => {
    const draft = readDraft(SAVED, SETTINGS)

    assert.equal(withChoice(draft, 'day_of_pay_basis', 'weekly'), draft)
    assert.equal(withChoice(draft, 'recover_unserved_notice', 'gross'), draft)
    assert.equal(withChoice(draft, 'day_of_pay_basis', 'calendar_days').day_of_pay_basis, 'calendar_days')
    assert.equal(withChoice(draft, 'recover_unserved_notice', 'none').recover_unserved_notice, 'none')
  })
})

describe('what is sent', () => {
  it('sends all three, in the order they are filled in: the server refuses a save that misses one', () => {
    const sent = cleanDraft(readDraft(SAVED, SETTINGS))

    assert.deepEqual(sent, SAVED)
    assert.deepEqual(Object.keys(sent), ['access_grace_days', 'day_of_pay_basis', 'recover_unserved_notice'])
  })

  it('sends the starting values of a form that was never saved, once it is saved', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { access_grace_days: 30, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' })
  })

  it('sends all three even for a rule that was saved with only the days', () => {
    assert.deepEqual(cleanDraft(readDraft({ access_grace_days: 45 }, SETTINGS)), { access_grace_days: 45, day_of_pay_basis: 'calendar_days', recover_unserved_notice: 'not_decided' })
  })

  it('sends 0 days as a number, and a number the server will refuse, so that it can say why next to the box', () => {
    assert.equal(cleanDraft(withGraceDays(readDraft(null, SETTINGS), 0)).access_grace_days, 0)
    assert.equal(cleanDraft(withGraceDays(readDraft(null, SETTINGS), 400)).access_grace_days, 400)
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[0]])), { access_grace_days: 45 })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[1], SETTINGS[2]])), { day_of_pay_basis: 'fixed_30', recover_unserved_notice: 'basic' })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [])), {})
  })

  it('sends back whatever else the saved rule held, so that saving never wipes a setting this form does not know', () => {
    const draft = readDraft({ ...SAVED, something_new: 'keep me' }, SETTINGS)

    assert.deepEqual(draft.kept, { something_new: 'keep me' })
    assert.deepEqual(cleanDraft(draft), { something_new: 'keep me', ...SAVED })
    assert.deepEqual(cleanDraft(withGraceDays(draft, 10)), { something_new: 'keep me', ...SAVED, access_grace_days: 10 })
  })

  it('never lets what was kept stand in for one of the three', () => {
    const draft = readDraft(SAVED, SETTINGS)

    assert.deepEqual(draft.kept, {})
    assert.equal(cleanDraft({ ...draft, kept: { access_grace_days: 999, day_of_pay_basis: 'x' } }).access_grace_days, 45)
    assert.equal(cleanDraft({ ...draft, kept: { access_grace_days: 999, day_of_pay_basis: 'x' } }).day_of_pay_basis, 'fixed_30')
  })
})

describe('what counts as a change', () => {
  it('is the same when nothing was changed, and different when a number or a word was', () => {
    const saved = readDraft(SAVED, SETTINGS)

    assert.equal(sameDraft(saved, readDraft(SAVED, SETTINGS)), true)
    assert.equal(sameDraft(saved, withGraceDays(saved, 46)), false)
    assert.equal(sameDraft(saved, withGraceDays(saved, 45)), true, 'typing the number that is already saved is no change')
    assert.equal(sameDraft(saved, withChoice(saved, 'day_of_pay_basis', 'calendar_days')), false)
    assert.equal(sameDraft(saved, withChoice(saved, 'recover_unserved_notice', 'none')), false)
    assert.equal(sameDraft(saved, withChoice(saved, 'recover_unserved_notice', 'basic')), true, 'choosing the word that is already saved is no change')
  })

  it('counts "Use these values" on a form that was never saved as a change, so the starting values can be saved as the organisation’s own choice', () => {
    const start = readDraft(null, SETTINGS)

    assert.equal(sameDraft(start, readDraft(null, SETTINGS)), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, 'accepted')
    assert.equal(sameDraft(start, withGraceDays(start, 30)), false, 'typing 30 is a choice too')
    assert.equal(sameDraft(start, withChoice(start, 'day_of_pay_basis', 'calendar_days')), false, 'choosing the word it already shows is a choice too')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.equal(withGraceDays(start, 30).fromDefaults, false)
  })
})

describe('the server’s words for a box', () => {
  it('are used as they came, trimmed', () => {
    assert.equal(serverWords('  Days a person can still open their documents  '), 'Days a person can still open their documents')
  })

  it('are nothing when the server sent none, or only the setting’s key standing in for a name', () => {
    for (const none of [undefined, null, '', '   ', 'access_grace_days', ' recover_unserved_notice ']) assert.equal(serverWords(none), '', JSON.stringify(none))
  })

  it('keep a sentence that happens to hold an underscore somewhere else', () => {
    assert.equal(serverWords('Use the days_after rule'), 'Use the days_after rule')
  })
})

describe('what is typed into the box', () => {
  it('takes digits only, at most three of them, and the empty text', () => {
    for (const yes of ['', '0', '7', '45', '365', '007', '999']) assert.equal(isTyping(yes), true, yes)
    for (const no of ['1000', '4 5', '-5', '4.5', 'abc', '1e2', '٣']) assert.equal(isTyping(no), false, no)
  })

  it('reads a text as days only when it is a whole number, and nothing when it is not yet one', () => {
    assert.equal(daysFromText('45'), 45)
    assert.equal(daysFromText('0'), 0)
    assert.equal(daysFromText('007'), 7)
    assert.equal(daysFromText(' 45 '), 45)
    for (const none of ['', ' ', 'abc', '4.5', '-4', '1000']) assert.equal(daysFromText(none), null, JSON.stringify(none))
  })
})

describe('the server’s worked sentences', () => {
  it('are read in the server’s order, as sentences or as objects that hold one ({key, at, sentence}), and shown as they came', () => {
    const { sentences } = readPreview(previewWith([
      { key: 'work', at: '2027-01-19', sentence: ' Work access closes on 19 Jan 2027. ' },
      { key: 'login', at: '2027-02-18', sentence: 'Their login switches off on 18 Feb 2027.' },
      { key: 'day_of_pay', at: null, sentence: 'One day of pay is 1/31 of the month.' },
      'A sentence on its own.',
      { sentence: '' },
      { other: 'x' },
      7,
      null,
    ]))

    assert.deepEqual(sentences, ['Work access closes on 19 Jan 2027.', 'Their login switches off on 18 Feb 2027.', 'One day of pay is 1/31 of the month.', 'A sentence on its own.'])
  })

  it('are none when the server sent none, or sent them in a shape that holds no sentence', () => {
    for (const odd of [undefined, null, 'x', 5, {}, []]) assert.deepEqual(readPreview(previewWith(odd)).sentences, [], JSON.stringify(odd))
    assert.deepEqual(readPreview({ payload: {}, sentences: [], person: undefined } as unknown as PreviewResult).sentences, [])
  })
})
