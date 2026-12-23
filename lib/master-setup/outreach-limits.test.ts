import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DAILY_BOUNDS,
  DAILY_PATH,
  OUTREACH_LIMITS_KEY,
  PER_CONTACT_BOUNDS,
  PER_CONTACT_PATH,
  QUIET_CODE,
  QUIET_FROM_PATH,
  QUIET_TO_PATH,
  anyListed,
  applyPreset,
  cleanDraft,
  clearQuiet,
  hasQuiet,
  heldUntil,
  listedSettings,
  numberBounds,
  readDraft,
  readPreview,
  sameDraft,
  showsExamples,
  withDaily,
  withPerContact,
  withQuietFrom,
  withQuietTo,
} from './outreach-limits'
import type { AreaSetting, PolicyPreset, PreviewResult } from '@/types/master-setup'

/**
 * "Outreach limits" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the quiet hours are cleared, how the server's example
 * is applied, and how the server's worked times are read. The settings are shaped as the area lists them (`daily_cap`, a whole number from 1 to 10000; `weekly_per_contact`, a whole
 * number from 1 to 50; `quiet_from` and `quiet_to`, two times of day).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('daily_cap', { unit: 'messages', min: 1, max: 10000 }),
  setting('weekly_per_contact', { unit: 'messages', min: 1, max: 50 }),
  setting('quiet_from', { type: 'time' }),
  setting('quiet_to', { type: 'time' }),
]

const NOTHING = { daily_cap: null, weekly_per_contact: null, quiet_from: null, quiet_to: null }
const RECOMMENDED = { daily_cap: null, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' }

/** The server's own example, as the area sends it. */
const PRESET: PolicyPreset = {
  key: 'recommended',
  label: 'Recommended',
  hint: 'Example: each contact gets at most 2 messages in 7 days, and no messages are sent between 9:00 PM and 8:00 AM. The daily limit stays as it is.',
  rules: RECOMMENDED,
}

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences', () => {
    assert.equal(OUTREACH_LIMITS_KEY, 'crm.outreach_limits')
    assert.deepEqual([DAILY_PATH, PER_CONTACT_PATH, QUIET_FROM_PATH, QUIET_TO_PATH], ['daily_cap', 'weekly_per_contact', 'quiet_from', 'quiet_to'])
    assert.equal(QUIET_CODE, 'quiet_hours')
  })

  it('starts the hints from 1 to 10000 messages a day and 1 to 50 per contact, which is what the server takes', () => {
    assert.deepEqual({ ...DAILY_BOUNDS }, { min: 1, max: 10000 })
    assert.deepEqual({ ...PER_CONTACT_BOUNDS }, { min: 1, max: 50 })
  })
})

describe('reading a rule', () => {
  it('starts a new rule with every box empty, marked as not chosen yet: today’s behaviour, not the owner’s example', () => {
    assert.deepEqual(readDraft(null, SETTINGS), {
      ...NOTHING,
      fromDefaults: true,
      listed: { daily: true, contact: true, quiet: true },
      bounds: { daily: { min: 1, max: 10000 }, contact: { min: 1, max: 50 } },
    })
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft({ daily_cap: 80, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' }, SETTINGS)
    assert.equal(draft.daily_cap, 80)
    assert.equal(draft.weekly_per_contact, 2)
    assert.equal(draft.quiet_from, '21:00')
    assert.equal(draft.quiet_to, '08:00')
    assert.equal(draft.fromDefaults, false, 'a saved rule is a choice')
  })

  it('reads a rule that was saved with nothing set as empty boxes that are a choice', () => {
    const draft = readDraft({ ...NOTHING }, SETTINGS)
    assert.deepEqual([draft.daily_cap, draft.weekly_per_contact, draft.quiet_from, draft.quiet_to], [null, null, null, null])
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a rule with keys missing as empty boxes', () => {
    const draft = readDraft({ weekly_per_contact: 3 }, SETTINGS)
    assert.deepEqual([draft.daily_cap, draft.weekly_per_contact, draft.quiet_from, draft.quiet_to], [null, 3, null, null])
    assert.deepEqual(readDraft({}, SETTINGS).daily_cap, null)
  })

  it('reads numbers sent as text, and takes what is not a whole number as an empty box', () => {
    assert.equal(readDraft({ daily_cap: '80', weekly_per_contact: ' 2 ' }, SETTINGS).daily_cap, 80)
    assert.equal(readDraft({ daily_cap: '80', weekly_per_contact: ' 2 ' }, SETTINGS).weekly_per_contact, 2)

    for (const bad of [2.5, -3, 'many', '', '2.5', true, false, [2], { n: 2 }, Number.NaN, undefined]) {
      const draft = readDraft({ daily_cap: bad, weekly_per_contact: bad }, SETTINGS)
      assert.equal(draft.daily_cap, null, `daily ${JSON.stringify(bad)}`)
      assert.equal(draft.weekly_per_contact, null, `per contact ${JSON.stringify(bad)}`)
    }
  })

  it('shows a stored 0 as 0, so the server’s sentence about it can be read when it is saved again', () => {
    assert.equal(readDraft({ daily_cap: 0 }, SETTINGS).daily_cap, 0)
  })

  it('reads times as HH:MM, with or without seconds, and takes what is not a time of day as an empty box', () => {
    assert.deepEqual([readDraft({ quiet_from: '21:00:00', quiet_to: ' 08:30 ' }, SETTINGS).quiet_from, readDraft({ quiet_from: '21:00:00', quiet_to: ' 08:30 ' }, SETTINGS).quiet_to], ['21:00', '08:30'])

    for (const bad of ['24:00', '12:60', '9pm', 'night', '', 2100, true, ['21:00'], null]) {
      const draft = readDraft({ quiet_from: bad, quiet_to: bad }, SETTINGS)
      assert.equal(draft.quiet_from, null, `from ${JSON.stringify(bad)}`)
      assert.equal(draft.quiet_to, null, `to ${JSON.stringify(bad)}`)
    }
  })

  it('keeps a start with no end as it was saved, so the server can say what is wrong', () => {
    const draft = readDraft({ quiet_from: '21:00', quiet_to: null }, SETTINGS)
    assert.deepEqual([draft.quiet_from, draft.quiet_to], ['21:00', null])
  })

  it('knows which of the boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { daily: true, contact: true, quiet: true })
    assert.deepEqual(listedSettings([setting('daily_cap')]), { daily: true, contact: false, quiet: false })
    assert.deepEqual(listedSettings([setting('weekly_per_contact')]), { daily: false, contact: true, quiet: false })
    assert.deepEqual(listedSettings([setting('quiet_from'), setting('quiet_to')]), { daily: false, contact: false, quiet: true })
    assert.deepEqual(listedSettings([]), { daily: false, contact: false, quiet: false })
    assert.deepEqual(listedSettings([setting('something_else')]), { daily: false, contact: false, quiet: false })
  })

  it('draws the quiet hours only when the server lists both times, because they are one window', () => {
    assert.equal(listedSettings([setting('quiet_from')]).quiet, false)
    assert.equal(listedSettings([setting('quiet_to')]).quiet, false)
    assert.equal(listedSettings([setting('daily_cap'), setting('quiet_from')]).quiet, false)
  })

  it('knows when there is nothing to draw', () => {
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(anyListed(listedSettings([setting('quiet_from')])), false, 'half a window is nothing')
    assert.equal(anyListed(listedSettings([setting('daily_cap')])), true)
    assert.equal(anyListed(listedSettings([setting('weekly_per_contact')])), true)
    assert.equal(anyListed(listedSettings([setting('quiet_from'), setting('quiet_to')])), true)
  })

  it('takes the fewest and most from the server when it says them, and 1 to 10000 and 1 to 50 when it does not', () => {
    assert.deepEqual(numberBounds(SETTINGS), { daily: { min: 1, max: 10000 }, contact: { min: 1, max: 50 } })
    assert.deepEqual(numberBounds([setting('daily_cap', { min: 5, max: 500 }), setting('weekly_per_contact', { min: 2, max: 10 })]), { daily: { min: 5, max: 500 }, contact: { min: 2, max: 10 } })
    assert.deepEqual(numberBounds([setting('daily_cap'), setting('weekly_per_contact')]), { daily: { min: 1, max: 10000 }, contact: { min: 1, max: 50 } })
    assert.deepEqual(numberBounds([setting('daily_cap', { min: 500, max: 5 })]).daily, { min: 1, max: 10000 }, 'a range that makes no sense is not taken')
    assert.deepEqual(numberBounds([setting('weekly_per_contact', { min: 0, max: 9 })]).contact, { min: 1, max: 50 }, 'a lowest of 0 is not a limit')
    assert.deepEqual(numberBounds([]), { daily: { min: 1, max: 10000 }, contact: { min: 1, max: 50 } })
  })
})

describe('what is sent', () => {
  it('is all four settings, an empty box as null, in the order of the form', () => {
    const sent = cleanDraft(readDraft({ ...RECOMMENDED }, SETTINGS))
    assert.deepEqual(sent, RECOMMENDED)
    assert.deepEqual(Object.keys(sent), ['daily_cap', 'weekly_per_contact', 'quiet_from', 'quiet_to'])
  })

  it('sends the starting form as nothing set, which is what every organisation already gets', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), NOTHING)
  })

  it('sends only what the server lists', () => {
    const saved = { daily_cap: 80, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' }
    assert.deepEqual(cleanDraft(readDraft(saved, [])), {})
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('daily_cap')])), { daily_cap: 80 })
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('weekly_per_contact')])), { weekly_per_contact: 2 })
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('quiet_from'), setting('quiet_to')])), { quiet_from: '21:00', quiet_to: '08:00' })
    assert.deepEqual(cleanDraft(readDraft(saved, [setting('quiet_from')])), {}, 'half a window is not sent')
  })

  it('does not decide what is allowed: numbers and times the server will refuse are sent so it can say why', () => {
    const start = readDraft(null, SETTINGS)
    assert.deepEqual(cleanDraft(withDaily(start, 0)).daily_cap, 0)
    assert.deepEqual(cleanDraft(withDaily(start, 10001)).daily_cap, 10001)
    assert.deepEqual(cleanDraft(withPerContact(start, 51)).weekly_per_contact, 51)
    assert.deepEqual(cleanDraft(withQuietFrom(start, '21:00')), { ...NOTHING, quiet_from: '21:00' }, 'a start with no end')
    assert.deepEqual(cleanDraft(withQuietTo(withQuietFrom(start, '08:00'), '08:00')), { ...NOTHING, quiet_from: '08:00', quiet_to: '08:00' }, 'the same time twice')
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ ...RECOMMENDED }, SETTINGS)

  it('is a different number or time, and not the same thing typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withPerContact(saved, 2)), true)
    assert.equal(sameDraft(saved, withQuietFrom(saved, '21:00')), true)
    assert.equal(sameDraft(saved, withDaily(saved, null)), true, 'empty is where it was')
    assert.equal(sameDraft(saved, withPerContact(saved, 3)), false)
    assert.equal(sameDraft(saved, withDaily(saved, 80)), false)
    assert.equal(sameDraft(saved, withQuietFrom(saved, '22:00')), false)
    assert.equal(sameDraft(saved, withQuietTo(saved, '07:00')), false)
    assert.equal(sameDraft(saved, withPerContact(saved, null)), false, 'taking the limit away is a change')
    assert.equal(sameDraft(saved, clearQuiet(saved)), false, 'so is taking the quiet hours away')
  })

  it('is also the first choice of an organisation that has saved nothing, which is how it can keep what it types', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, withDaily(start, null)), false, 'typing in a box is a choice, even when it ends where it started')
    assert.equal(withDaily(start, null).fromDefaults, false)
    assert.equal(sameDraft(start, withPerContact(start, 2)), false)
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft({ ...RECOMMENDED }, SETTINGS), saved), true)
    assert.equal(sameDraft(readDraft({ daily_cap: '80' }, SETTINGS), readDraft({ daily_cap: 80 }, SETTINGS)), true, 'a number sent as text is the same number')
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withQuietTo(withQuietFrom(withPerContact(withDaily(saved, 90), 4), '20:00'), '06:00')
    assert.deepEqual([changed.daily_cap, changed.weekly_per_contact, changed.quiet_from, changed.quiet_to], [90, 4, '20:00', '06:00'])
    assert.deepEqual([saved.daily_cap, saved.weekly_per_contact, saved.quiet_from, saved.quiet_to], [null, 2, '21:00', '08:00'])
  })
})

describe('changing a box', () => {
  const start = readDraft(null, SETTINGS)

  it('changes one box and leaves the others, and that is a choice', () => {
    assert.deepEqual(cleanDraft(withDaily(start, 80)), { ...NOTHING, daily_cap: 80 })
    assert.deepEqual(cleanDraft(withPerContact(start, 3)), { ...NOTHING, weekly_per_contact: 3 })
    assert.deepEqual(cleanDraft(withQuietFrom(start, '20:00')), { ...NOTHING, quiet_from: '20:00' })
    assert.deepEqual(cleanDraft(withQuietTo(start, '07:00')), { ...NOTHING, quiet_to: '07:00' })

    for (const next of [withDaily(start, 80), withPerContact(start, 3), withQuietFrom(start, '20:00'), withQuietTo(start, '07:00')]) assert.equal(next.fromDefaults, false)
  })

  it('empties a box with null', () => {
    const full = readDraft({ ...RECOMMENDED, daily_cap: 80 }, SETTINGS)
    assert.equal(withDaily(full, null).daily_cap, null)
    assert.equal(withPerContact(full, null).weekly_per_contact, null)
    assert.equal(withQuietFrom(full, null).quiet_from, null)
    assert.equal(withQuietTo(full, null).quiet_to, null)
  })

  it('knows when there is something to clear, and clears both times together and nothing else', () => {
    const full = readDraft({ daily_cap: 80, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' }, SETTINGS)
    assert.equal(hasQuiet(full), true)
    assert.equal(hasQuiet(withQuietTo(full, null)), true, 'one time is enough to be cleared')
    assert.equal(hasQuiet(withQuietFrom(withQuietTo(full, null), null)), false)
    assert.equal(hasQuiet(start), false)

    const cleared = clearQuiet(full)
    assert.deepEqual(cleanDraft(cleared), { daily_cap: 80, weekly_per_contact: 2, quiet_from: null, quiet_to: null })
    assert.equal(hasQuiet(cleared), false)
    assert.equal(cleared.fromDefaults, false)
    assert.equal(full.quiet_from, '21:00', 'the draft it came from is untouched')
  })
})

describe('starting from an example', () => {
  const start = readDraft(null, SETTINGS)

  it('fills the boxes with what the example sets and leaves the daily number empty, which is "the system’s number"', () => {
    const next = applyPreset(start, PRESET)
    assert.deepEqual(cleanDraft(next), RECOMMENDED)
    assert.equal(next.fromDefaults, false, 'choosing an example is a choice')
    assert.equal(sameDraft(start, next), false, 'so there is something to save')
  })

  it('leaves a daily number the person already typed alone, because the example says the daily limit stays as it is', () => {
    const next = applyPreset(withDaily(start, 80), PRESET)
    assert.deepEqual(cleanDraft(next), { daily_cap: 80, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' })
  })

  it('replaces the numbers and times the example does set', () => {
    const next = applyPreset(readDraft({ daily_cap: 80, weekly_per_contact: 9, quiet_from: '13:00', quiet_to: '15:00' }, SETTINGS), PRESET)
    assert.deepEqual(cleanDraft(next), { daily_cap: 80, weekly_per_contact: 2, quiet_from: '21:00', quiet_to: '08:00' })
  })

  it('does not touch a box the server does not list', () => {
    const onlyDaily = applyPreset(readDraft(null, [setting('daily_cap')]), PRESET)
    assert.deepEqual(cleanDraft(onlyDaily), { daily_cap: null }, 'the example has no daily number and nothing else is drawn')
    const noQuiet = applyPreset(readDraft(null, [setting('daily_cap'), setting('weekly_per_contact')]), PRESET)
    assert.deepEqual([noQuiet.quiet_from, noQuiet.quiet_to], [null, null])
    assert.equal(noQuiet.weekly_per_contact, 2)
  })

  it('takes the two times together or not at all', () => {
    const half = applyPreset(start, { ...PRESET, rules: { weekly_per_contact: 2, quiet_from: '21:00', quiet_to: null } })
    assert.deepEqual([half.weekly_per_contact, half.quiet_from, half.quiet_to], [2, null, null])
    const bad = applyPreset(readDraft({ quiet_from: '13:00', quiet_to: '15:00' }, SETTINGS), { ...PRESET, rules: { weekly_per_contact: 2, quiet_from: 'late', quiet_to: '08:00' } })
    assert.deepEqual([bad.quiet_from, bad.quiet_to], ['13:00', '15:00'], 'an example with a time that is not a time leaves the quiet hours as they were')
  })

  it('changes nothing, and does not make the starting form a choice, when the example sets nothing', () => {
    for (const rules of [{}, [], null, 'recommended', { daily_cap: null, weekly_per_contact: null, quiet_from: null, quiet_to: null }, { weekly_per_contact: 'two' }]) {
      const next = applyPreset(start, { ...PRESET, rules } as unknown as PolicyPreset)
      assert.equal(next, start, `the same draft comes back for ${JSON.stringify(rules)}`)
      assert.equal(next.fromDefaults, true)
    }
  })

  it('changes nothing when the boxes already say what the example says', () => {
    const same = readDraft({ ...RECOMMENDED }, SETTINGS)
    assert.equal(applyPreset(same, PRESET), same)
  })

  it('leaves the draft it came from untouched', () => {
    applyPreset(start, PRESET)
    assert.deepEqual(cleanDraft(start), NOTHING)
    assert.equal(start.fromDefaults, true)
  })
})

/** What the server sends, shaped as the area writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2026-12-23', typical: true, person: null, ...person } } as unknown as PreviewResult
}

/** The five worked times of the area, on Thursday 24 December, for the owner's quiet hours. */
const FIVE = [
  { at: '2026-12-24 07:30', allowed: false, code: 'quiet_hours' },
  { at: '2026-12-24 10:00', allowed: true, code: null },
  { at: '2026-12-24 20:59', allowed: true, code: null },
  { at: '2026-12-24 21:00', allowed: false, code: 'quiet_hours' },
  { at: '2026-12-24 23:30', allowed: false, code: 'quiet_hours' },
]

const RECOMMENDED_PREVIEW = { daily_cap: 50, weekly_per_contact: 2, quiet: { from: '21:00', to: '08:00' }, examples: FIVE }

describe('reading the worked times', () => {
  it('reads the five times in the server’s order, each with whether it is held back and why', () => {
    const read = readPreview(result(RECOMMENDED_PREVIEW))
    assert.deepEqual(read.quiet, { from: '21:00', to: '08:00' })
    assert.deepEqual(read.examples, [
      { time: '07:30', held: true, code: 'quiet_hours' },
      { time: '10:00', held: false, code: null },
      { time: '20:59', held: false, code: null },
      { time: '21:00', held: true, code: 'quiet_hours' },
      { time: '23:30', held: true, code: 'quiet_hours' },
    ])
  })

  it('reads a time with seconds, a time the server wrote with a T, and a code with spaces around it', () => {
    const read = readPreview(result({ examples: [{ at: '2026-12-24T21:00:00', allowed: false, code: ' quiet_hours ' }] }))
    assert.deepEqual(read.examples, [{ time: '21:00', held: true, code: 'quiet_hours' }])
  })

  it('reads a missing or empty code as no code', () => {
    const read = readPreview(result({ examples: [{ at: '2026-12-24 10:00', allowed: true }, { at: '2026-12-24 11:00', allowed: true, code: '' }, { at: '2026-12-24 12:00', allowed: true, code: 7 }] }))
    assert.deepEqual(read.examples.map((example) => example.code), [null, null, null])
  })

  it('leaves out a time sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})).examples, [])
    assert.deepEqual(readPreview(result({ examples: 'soon' })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [null, 'x', 4, ['2026-12-24 10:00']] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ at: 'morning', allowed: true }] })).examples, [], 'not a day and a time')
    assert.deepEqual(readPreview(result({ examples: [{ at: '2026-12-24 25:00', allowed: true }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ at: '2026-02-30 10:00', allowed: true }] })).examples, [], 'not a day')
    assert.deepEqual(readPreview(result({ examples: [{ at: 1000, allowed: true }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ at: '2026-12-24 10:00' }] })).examples, [], 'no answer is not an answer')
    assert.deepEqual(readPreview(result({ examples: [{ at: '2026-12-24 10:00', allowed: 'yes' }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ at: '2026-12-24 10:00', allowed: 1 }] })).examples, [])
  })

  it('keeps the readable times when others are not', () => {
    const read = readPreview(result({ examples: [{ at: 'x', allowed: true }, { at: '2026-12-24 10:00', allowed: true }, null] }))
    assert.deepEqual(read.examples.map((example) => example.time), ['10:00'])
  })

  it('reads the quiet hours, and no quiet hours when the server sends none or sends something else', () => {
    assert.deepEqual(readPreview(result({ quiet: { from: '22:30', to: '06:00' } })).quiet, { from: '22:30', to: '06:00' })
    assert.equal(readPreview(result({ quiet: null })).quiet, null)
    assert.equal(readPreview(result({})).quiet, null)
    assert.equal(readPreview(result({ quiet: 'night' })).quiet, null)
    assert.equal(readPreview(result({ quiet: { from: '22:30' } })).quiet, null, 'half a window is not one')
    assert.equal(readPreview(result({ quiet: { from: '22:30', to: 'late' } })).quiet, null)
    assert.equal(readPreview(result({ quiet: ['22:30', '06:00'] })).quiet, null)
  })

  it('never works out whether a time is quiet: a time is held back only when the server says so', () => {
    // 21:00 is inside 21:00 to 08:00, and 12:00 is not: the server says the opposite on purpose, and what is read is what it said.
    const read = readPreview(result({ quiet: { from: '21:00', to: '08:00' }, examples: [{ at: '2026-12-24 21:00', allowed: true, code: null }, { at: '2026-12-24 12:00', allowed: false, code: 'quiet_hours' }] }))
    assert.deepEqual(read.examples.map((example) => example.held), [false, true])
  })
})

describe('what a held-back time waits until', () => {
  const read = readPreview(result(RECOMMENDED_PREVIEW))

  it('is the end of the quiet hours the server sent, for a time the quiet hours hold back', () => {
    assert.equal(heldUntil(read, read.examples[0]), '08:00', '7:30 waits until 8:00')
    assert.equal(heldUntil(read, read.examples[3]), '08:00', '9:00 in the evening waits until the morning')
    assert.equal(heldUntil(read, read.examples[4]), '08:00')
  })

  it('is nothing for a time that may go', () => {
    assert.equal(heldUntil(read, read.examples[1]), null)
    assert.equal(heldUntil(read, read.examples[2]), null)
  })

  it('is nothing when the server did not say where the quiet hours end, or says another reason held the message', () => {
    const noWindow = readPreview(result({ examples: FIVE }))
    assert.equal(heldUntil(noWindow, noWindow.examples[0]), null)

    const other = readPreview(result({ quiet: { from: '21:00', to: '08:00' }, examples: [{ at: '2026-12-24 10:00', allowed: false, code: 'something_else' }, { at: '2026-12-24 11:00', allowed: false, code: null }] }))
    assert.equal(heldUntil(other, other.examples[0]), null, 'another reason has no end time here')
    assert.equal(heldUntil(other, other.examples[1]), null, 'no reason, no end time')
  })
})

describe('when the worked times are shown', () => {
  it('shows them for quiet hours that hold some of them back', () => {
    assert.equal(showsExamples(readPreview(result(RECOMMENDED_PREVIEW))), true)
  })

  it('shows them for quiet hours that hold none of them, so a person sees the hours do not touch the five times', () => {
    const none = readPreview(result({ quiet: { from: '12:00', to: '14:00' }, examples: FIVE.map((example) => ({ ...example, allowed: true, code: null })) }))
    assert.equal(showsExamples(none), true)
  })

  it('does not show five lines that all say the same when there are no quiet hours and nothing is held back', () => {
    const free = readPreview(result({ quiet: null, examples: FIVE.map((example) => ({ ...example, allowed: true, code: null })) }))
    assert.equal(showsExamples(free), false)
  })

  it('shows what the server holds back even when it sent no window', () => {
    assert.equal(showsExamples(readPreview(result({ examples: FIVE }))), true)
  })

  it('shows nothing when there are no readable times', () => {
    assert.equal(showsExamples(readPreview(result({ quiet: { from: '21:00', to: '08:00' } }))), false)
    assert.equal(showsExamples(readPreview(result({}))), false)
  })
})
