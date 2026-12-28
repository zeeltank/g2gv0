import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  FIELDS,
  INTERVIEW_RULES_KEY,
  NUMBER_KEYS,
  OPEN_CHOICE,
  TIME_KEYS,
  VISIBILITY_PATH,
  acceptDefaults,
  anyListed,
  cleanDraft,
  isOpenChoice,
  listedSettings,
  numberBounds,
  readDraft,
  readPreview,
  sameDraft,
  withNumber,
  withTime,
  withVisibility,
} from './interview-rules'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Interview rules" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how a choice that the server did not offer is refused, and how the
 * server's worked sentences are read. The settings are shaped as the area lists them (ten of them, the numbers with their bounds and defaults, the two times of day, and the three words for who
 * may read the others' scorecards).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const WORDS = [
  { value: 'after_own', label: 'After they have submitted their own' },
  { value: 'never', label: 'Never: each person writes alone and only HR reads them all' },
  { value: 'always', label: 'Always' },
]

const SETTINGS: AreaSetting[] = [
  setting('scorecard_visibility', { type: 'choice', default: 'after_own', options: WORDS }),
  setting('edit_window_hours', { unit: 'hours', min: 1, max: 168, default: 24 }),
  setting('overdue_after_hours', { unit: 'hours', min: 1, max: 720, default: 24 }),
  setting('first_after_minutes', { unit: 'minutes', min: 0, max: 1440, default: 60 }),
  setting('repeat_every_hours', { unit: 'hours', min: 1, max: 168, default: 24 }),
  setting('max', { unit: 'reminders', min: 0, max: 30, default: 7 }),
  setting('window_start', { type: 'time', default: '08:00' }),
  setting('window_end', { type: 'time', default: '20:00' }),
  setting('manual_nudge_hours', { unit: 'hours', min: 1, max: 168, default: 6 }),
  setting('guest_access_days', { unit: 'days', min: 1, max: 30, default: 3 }),
]

const TODAYS = {
  scorecard_visibility: 'after_own',
  edit_window_hours: 24,
  overdue_after_hours: 24,
  first_after_minutes: 60,
  repeat_every_hours: 24,
  max: 7,
  window_start: '08:00',
  window_end: '20:00',
  manual_nudge_hours: 6,
  guest_access_days: 3,
}

describe('the area', () => {
  it('is the one the server names, with its ten settings in the order the form fills them in', () => {
    assert.equal(INTERVIEW_RULES_KEY, 'talent.interview_rules')
    assert.equal(VISIBILITY_PATH, 'scorecard_visibility')
    assert.deepEqual([...FIELDS], Object.keys(TODAYS), 'the order the server stores and sends them')
    assert.deepEqual([...NUMBER_KEYS, ...TIME_KEYS, VISIBILITY_PATH].sort(), [...FIELDS].sort(), 'every setting is a number, a time of day or the choice')
    assert.equal(OPEN_CHOICE, 'always')
  })
})

describe('reading a rule', () => {
  it('starts from the server’s own defaults when nothing is saved, and says so', () => {
    const draft = readDraft(null, SETTINGS)

    assert.equal(draft.fromDefaults, true)
    assert.deepEqual(cleanDraft(draft), TODAYS)
    assert.deepEqual(draft.choices, WORDS)
  })

  it('starts from what everybody already works with when the server lists a box without saying what it starts from', () => {
    const bare = FIELDS.map((key) => setting(key, key === VISIBILITY_PATH ? { options: WORDS } : {}))

    assert.deepEqual(cleanDraft(readDraft(null, bare)), TODAYS)
  })

  it('reads a saved rule as it was saved', () => {
    const saved = { ...TODAYS, scorecard_visibility: 'never', edit_window_hours: 72, first_after_minutes: 0, max: 0, window_start: '09:30', window_end: '17:00', guest_access_days: 10 }
    const draft = readDraft(saved, SETTINGS)

    assert.equal(draft.fromDefaults, false)
    assert.deepEqual(cleanDraft(draft), saved)
  })

  it('reads numbers written as text, and times written with seconds', () => {
    const draft = readDraft({ ...TODAYS, edit_window_hours: ' 48 ', max: '3', window_start: '09:30:00' }, SETTINGS)

    assert.deepEqual([draft.edit_window_hours, draft.max, draft.window_start], [48, 3, '09:30'])
  })

  it('starts a box that cannot be read from where the form starts for it, and leaves the others as they were saved', () => {
    const draft = readDraft({ ...TODAYS, edit_window_hours: 'long', overdue_after_hours: -3, first_after_minutes: 2.5, max: null, window_start: 'dawn', window_end: '25:00', scorecard_visibility: 'sometimes', guest_access_days: 9 }, SETTINGS)

    assert.deepEqual(cleanDraft(draft), { ...TODAYS, guest_access_days: 9 })
  })

  it('starts the choice from the first word the server offers when its own default is not one of them', () => {
    const odd = SETTINGS.map((one) => (one.key === VISIBILITY_PATH ? { ...one, default: 'whenever' } : one))

    assert.equal(readDraft(null, odd).scorecard_visibility, 'after_own')
  })

  it('says what the server says each number takes, and what it has always taken when the server does not say', () => {
    assert.deepEqual(numberBounds(SETTINGS).first_after_minutes, { min: 0, max: 1440 })
    assert.deepEqual(numberBounds(SETTINGS.map((one) => (one.key === 'edit_window_hours' ? { ...one, min: 2, max: 100 } : one))).edit_window_hours, { min: 2, max: 100 })
    assert.deepEqual(numberBounds([]).guest_access_days, { min: 1, max: 30 })
    assert.deepEqual(numberBounds([setting('max', { min: 9, max: 3 })]).max, { min: 0, max: 30 }, 'a pair that makes no sense is not used')
  })
})

describe('what the server lists', () => {
  it('lists every box the server names, and the choice only when the server also sends its words', () => {
    assert.ok(FIELDS.every((key) => listedSettings(SETTINGS)[key]))
    assert.equal(anyListed(listedSettings(SETTINGS)), true)

    const noWords = SETTINGS.map((one) => (one.key === VISIBILITY_PATH ? { ...one, options: [] } : one))
    assert.equal(listedSettings(noWords).scorecard_visibility, false, 'a choice with nothing to choose is not drawn')
    assert.equal(listedSettings(noWords).edit_window_hours, true)
  })

  it('draws and sends nothing for an empty list', () => {
    const listed = listedSettings([])

    assert.equal(anyListed(listed), false)
    assert.deepEqual(cleanDraft(readDraft(TODAYS, [])), {})
  })

  it('sends only what the server lists, in the order of the form', () => {
    const some = [setting('guest_access_days', { min: 1, max: 30, default: 3 }), setting('edit_window_hours', { min: 1, max: 168, default: 24 })]
    const clean = cleanDraft(readDraft({ ...TODAYS, guest_access_days: 5 }, some))

    assert.deepEqual(clean, { edit_window_hours: 24, guest_access_days: 5 })
    assert.deepEqual(Object.keys(clean), ['edit_window_hours', 'guest_access_days'])
  })

  it('ignores a word of the choice or a label that is not text', () => {
    const odd = SETTINGS.map((one) => (one.key === VISIBILITY_PATH ? { ...one, options: [...WORDS, { value: '', label: 'Nothing' }, { value: 'x', label: '' }, null, 7] as never } : one))

    assert.deepEqual(readDraft(null, odd).choices, WORDS)
  })
})

describe('what counts as a change', () => {
  it('counts a starting form as different from the same values saved, so they can be saved as the organisation’s own', () => {
    const starting = readDraft(null, SETTINGS)
    const saved = readDraft(TODAYS, SETTINGS)

    assert.equal(sameDraft(starting, saved), false)
    assert.equal(sameDraft(acceptDefaults(starting), saved), true, '"Use these values" makes them the rule')
    assert.equal(acceptDefaults(starting).fromDefaults, false)
  })

  it('counts any changed box, and a box put back as no change', () => {
    const saved = readDraft(TODAYS, SETTINGS)

    for (const key of NUMBER_KEYS) {
      const changed = withNumber(saved, key, saved[key] + 1)
      assert.equal(sameDraft(changed, saved), false, key)
      assert.equal(sameDraft(withNumber(changed, key, saved[key]), saved), true, `${key} put back`)
    }
    for (const key of TIME_KEYS) {
      assert.equal(sameDraft(withTime(saved, key, '10:15'), saved), false, key)
    }
    assert.equal(sameDraft(withVisibility(saved, 'never'), saved), false)
  })

  it('takes a change out of the starting state', () => {
    const starting = readDraft(null, SETTINGS)

    assert.equal(withNumber(starting, 'max', 7).fromDefaults, false)
    assert.equal(withTime(starting, 'window_end', '20:00').fromDefaults, false)
    assert.equal(withVisibility(starting, 'after_own').fromDefaults, false)
  })

  it('does not change the draft it was given', () => {
    const saved = readDraft(TODAYS, SETTINGS)
    const before = JSON.stringify(saved)

    withNumber(saved, 'max', 3)
    withTime(saved, 'window_start', '06:00')
    withVisibility(saved, 'always')

    assert.equal(JSON.stringify(saved), before)
  })

  it('refuses a word the server did not offer: the choice stays where it was', () => {
    const saved = readDraft(TODAYS, SETTINGS)

    assert.equal(withVisibility(saved, 'sometimes'), saved)
    assert.equal(withVisibility(saved, ''), saved)
    assert.equal(withVisibility(saved, 'never').scorecard_visibility, 'never')
  })
})

describe('the open choice', () => {
  it('is the one that lets people read each other’s scorecards before their own, and only while it is the chosen one', () => {
    const saved = readDraft(TODAYS, SETTINGS)

    assert.equal(isOpenChoice(saved), false)
    assert.equal(isOpenChoice(withVisibility(saved, 'never')), false)
    assert.equal(isOpenChoice(withVisibility(saved, 'always')), true)
    assert.equal(isOpenChoice(withVisibility(withVisibility(saved, 'always'), 'after_own')), false, 'chosen again, it goes')
  })

  it('is never open for a form that does not draw the choice', () => {
    const noWords = SETTINGS.map((one) => (one.key === VISIBILITY_PATH ? { ...one, options: [] } : one))

    assert.equal(isOpenChoice(readDraft({ ...TODAYS, scorecard_visibility: 'always' }, noWords)), false)
  })
})

describe('what the server’s preview says', () => {
  const result = (examples: unknown): PreviewResult => ({ payload: {}, sentences: [], person: { as_of: '2027-03-10', typical: true, person: null, leave_types: [], examples } }) as unknown as PreviewResult

  it('reads the sentences the server wrote, in its order', () => {
    const { examples } = readPreview(
      result([
        { key: 'amend', at: '2027-03-11 11:30', sentence: 'A scorecard handed in on Wed 10 Mar at 11:30 AM can be changed until Thu 11 Mar at 11:30 AM.' },
        { key: 'reminders', at: null, times: ['2027-03-10 12:00'], sentence: 'Reminders are sent on Wed 10 Mar at 12:00 PM.' },
      ]),
    )

    assert.deepEqual(examples, [
      { key: 'amend', sentence: 'A scorecard handed in on Wed 10 Mar at 11:30 AM can be changed until Thu 11 Mar at 11:30 AM.' },
      { key: 'reminders', sentence: 'Reminders are sent on Wed 10 Mar at 12:00 PM.' },
    ])
  })

  it('leaves out an entry that is not a sentence, and shows the others as they were sent', () => {
    const { examples } = readPreview(result([null, 7, 'text', { key: 'x' }, { key: 'y', sentence: '   ' }, { key: 'z', sentence: 42 }, { sentence: '  A sentence with no key.  ' }]))

    assert.deepEqual(examples, [{ key: '', sentence: 'A sentence with no key.' }])
  })

  it('has no examples when the server sent none, or something that is not a list', () => {
    assert.deepEqual(readPreview(result(undefined)).examples, [])
    assert.deepEqual(readPreview(result('many')).examples, [])
    assert.deepEqual(readPreview(result({ sentence: 'not a list' })).examples, [])
  })

  it('never works a time out: a sentence that says 1 June at 3:15 PM is shown as it says it', () => {
    const odd = 'Reminders are sent on Mon 1 Jun at 3:15 PM, whatever the numbers say.'

    assert.deepEqual(readPreview(result([{ key: 'reminders', sentence: odd }])).examples, [{ key: 'reminders', sentence: odd }])
  })
})
