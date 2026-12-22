import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CREDENTIAL_REMINDERS_KEY,
  EXPIRING_DEFAULT,
  EXPIRING_PATH,
  REMINDERS_DEFAULT,
  REMINDERS_MAX,
  REMINDERS_MIN,
  REMINDERS_PATH,
  acceptDefaults,
  addReminder,
  canAddReminder,
  canRemoveReminder,
  cleanDraft,
  dayBounds,
  expiringDefault,
  listedSettings,
  nextReminderDay,
  readDraft,
  readPreview,
  reminderPath,
  remindersDefault,
  removeReminder,
  sameDraft,
  withExpiring,
  withReminder,
} from './credential-reminders'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Credential reminders" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the boxes of the reminders are added and taken
 * out, and how the server's worked examples are read. The settings are shaped as the contract lists them (`expiring_days`, a whole number from 7 to 365, and `reminder_days`, one to
 * four whole numbers from 1 to 365).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('expiring_days', { unit: 'days', min: 7, max: 365, default: 90 }),
  setting('reminder_days', { type: 'list', unit: 'days', min: 1, max: 365, default: [90, 60, 30] }),
]

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences', () => {
    assert.equal(CREDENTIAL_REMINDERS_KEY, 'capability.credential_reminders')
    assert.equal(EXPIRING_PATH, 'expiring_days')
    assert.equal(REMINDERS_PATH, 'reminder_days')
    assert.deepEqual([0, 1, 2, 3].map(reminderPath), ['reminder_days.0', 'reminder_days.1', 'reminder_days.2', 'reminder_days.3'])
  })

  it('starts from 90 days and reminders at 90, 60 and 30, which is what every credential is already read with, and takes one to four reminders', () => {
    assert.equal(EXPIRING_DEFAULT, 90)
    assert.deepEqual([...REMINDERS_DEFAULT], [90, 60, 30])
    assert.equal(REMINDERS_MIN, 1)
    assert.equal(REMINDERS_MAX, 4)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from 90 days and 90, 60 and 30, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), {
      expiring_days: 90,
      reminder_days: [90, 60, 30],
      fromDefaults: true,
      listed: { expiring: true, reminders: true },
      bounds: { expiring: { min: 7, max: 365 }, reminder: { min: 1, max: 365 } },
    })
  })

  it('starts from the server’s own numbers when it gives some it can use, and from 90 and 90, 60, 30 when it gives none or something else', () => {
    assert.equal(expiringDefault([setting('expiring_days', { default: 45 })]), 45)
    assert.equal(expiringDefault([setting('expiring_days', { default: '60' })]), 60, 'a number sent as text')
    assert.equal(expiringDefault([setting('expiring_days', { default: 0 })]), 90)
    assert.equal(expiringDefault([setting('expiring_days', { default: 12.5 })]), 90)
    assert.equal(expiringDefault([setting('expiring_days', { default: 'soon' })]), 90)
    assert.equal(expiringDefault([setting('expiring_days')]), 90)
    assert.equal(expiringDefault([]), 90)

    assert.deepEqual(remindersDefault([setting('reminder_days', { default: [60, 14] })]), [60, 14])
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: '60, 14' })]), [60, 14], 'numbers written with commas')
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: ['60', '14'] })]), [60, 14], 'numbers sent as text')
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: [] })]), [90, 60, 30], 'no reminder at all is not a start')
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: [90, 60, 30, 14, 7] })]), [90, 60, 30], 'five is more than the area takes')
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: 'often' })]), [90, 60, 30])
    assert.deepEqual(remindersDefault([setting('reminder_days', { default: null })]), [90, 60, 30])
    assert.deepEqual(remindersDefault([]), [90, 60, 30])

    const draft = readDraft(null, [setting('expiring_days', { default: 45 }), setting('reminder_days', { default: [30, 7] })])
    assert.equal(draft.expiring_days, 45)
    assert.deepEqual(draft.reminder_days, [30, 7])
  })

  it('does not hand out the shared default list: a draft never changes what every draft starts from', () => {
    const draft = readDraft(null, [])
    draft.reminder_days.push(1)
    assert.deepEqual(readDraft(null, []).reminder_days, [90, 60, 30])
    assert.deepEqual([...REMINDERS_DEFAULT], [90, 60, 30])
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS)
    assert.equal(draft.expiring_days, 45)
    assert.deepEqual(draft.reminder_days, [60, 14])
    assert.equal(draft.fromDefaults, false)
  })

  it('reads numbers sent as text, and ignores what is not a whole number above 0', () => {
    assert.deepEqual(readDraft({ expiring_days: '45', reminder_days: ['60', '14'] }, SETTINGS).reminder_days, [60, 14])
    assert.equal(readDraft({ expiring_days: '45', reminder_days: [60] }, SETTINGS).expiring_days, 45)
    assert.equal(readDraft({ expiring_days: 'soon', reminder_days: [60] }, SETTINGS).expiring_days, 90, 'what is not a number is the starting number')
    assert.equal(readDraft({ expiring_days: 45.5, reminder_days: [60] }, SETTINGS).expiring_days, 90)
    assert.equal(readDraft({ expiring_days: -3, reminder_days: [60] }, SETTINGS).expiring_days, 90)
    assert.equal(readDraft({ reminder_days: [60] }, SETTINGS).expiring_days, 90, 'a rule with no expiring-soon day')
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: [60, 'x', 14.5, 0, 14] }, SETTINGS).reminder_days, [60, 14], 'a member that is not a day is left out, the rest stay')
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: [] }, SETTINGS).reminder_days, [90, 60, 30], 'no reminder left is the starting reminders')
    assert.deepEqual(readDraft({ expiring_days: 45 }, SETTINGS).reminder_days, [90, 60, 30], 'a rule with no reminders')
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: 'often' }, SETTINGS).reminder_days, [90, 60, 30])
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: null }, SETTINGS).reminder_days, [90, 60, 30])
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: [90, 60, 30, 14, 7] }, SETTINGS).reminder_days, [90, 60, 30, 14], 'the area takes four')
  })

  it('keeps the days as they were saved: it does not sort them or take a repeat out, so the server can say what is wrong', () => {
    assert.deepEqual(readDraft({ expiring_days: 45, reminder_days: [14, 60, 60] }, SETTINGS).reminder_days, [14, 60, 60])
  })

  it('knows which of the boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { expiring: true, reminders: true })
    assert.deepEqual(listedSettings([setting('expiring_days')]), { expiring: true, reminders: false })
    assert.deepEqual(listedSettings([setting('reminder_days')]), { expiring: false, reminders: true })
    assert.deepEqual(listedSettings([]), { expiring: false, reminders: false })
    assert.deepEqual(listedSettings([setting('something_else')]), { expiring: false, reminders: false })
  })

  it('takes the fewest and most days from the server when it says them, and from 7 to 365 and 1 to 365 when it does not', () => {
    assert.deepEqual(dayBounds(SETTINGS), { expiring: { min: 7, max: 365 }, reminder: { min: 1, max: 365 } })
    assert.deepEqual(dayBounds([setting('expiring_days', { min: 14, max: 180 }), setting('reminder_days', { min: 2, max: 120 })]), { expiring: { min: 14, max: 180 }, reminder: { min: 2, max: 120 } })
    assert.deepEqual(dayBounds([setting('expiring_days'), setting('reminder_days')]), { expiring: { min: 7, max: 365 }, reminder: { min: 1, max: 365 } })
    assert.deepEqual(dayBounds([setting('expiring_days', { min: 200, max: 10 })]).expiring, { min: 7, max: 365 }, 'a range that makes no sense is not taken')
    assert.deepEqual(dayBounds([]), { expiring: { min: 7, max: 365 }, reminder: { min: 1, max: 365 } })
  })
})

describe('what is sent', () => {
  it('is the two settings, and nothing else', () => {
    assert.deepEqual(cleanDraft(readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS)), { expiring_days: 45, reminder_days: [60, 14] })
  })

  it('sends the starting values as they are on screen', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { expiring_days: 90, reminder_days: [90, 60, 30] })
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft({ expiring_days: 45, reminder_days: [60, 14] }, [])), {})
    assert.deepEqual(cleanDraft(readDraft({ expiring_days: 45, reminder_days: [60, 14] }, [setting('expiring_days')])), { expiring_days: 45 })
    assert.deepEqual(cleanDraft(readDraft({ expiring_days: 45, reminder_days: [60, 14] }, [setting('reminder_days')])), { reminder_days: [60, 14] })
  })

  it('does not decide what is allowed: days the server will refuse are sent so it can say why', () => {
    const saved = readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS)
    assert.deepEqual(cleanDraft(withExpiring(saved, 3)), { expiring_days: 3, reminder_days: [60, 14] })
    assert.deepEqual(cleanDraft(withExpiring(saved, 500)), { expiring_days: 500, reminder_days: [60, 14] })
    assert.deepEqual(cleanDraft(withExpiring(saved, 0)), { expiring_days: 0, reminder_days: [60, 14] })
    assert.deepEqual(cleanDraft(withReminder(saved, 1, 90)), { expiring_days: 45, reminder_days: [60, 90] }, 'not smaller than the one before')
    assert.deepEqual(cleanDraft(withReminder(saved, 0, 60)), { expiring_days: 45, reminder_days: [60, 14] })
    assert.deepEqual(cleanDraft(withReminder(saved, 0, 0)), { expiring_days: 45, reminder_days: [0, 14] })
  })

  it('sends a copy: what is sent does not move when the draft is changed afterwards', () => {
    const saved = readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS)
    const sent = cleanDraft(saved)
    saved.reminder_days.push(1)
    assert.deepEqual(sent, { expiring_days: 45, reminder_days: [60, 14] })
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS)

  it('is a different number or a different list, and not the same numbers typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withExpiring(saved, 45)), true)
    assert.equal(sameDraft(saved, withReminder(saved, 1, 14)), true)
    assert.equal(sameDraft(saved, withExpiring(saved, 46)), false)
    assert.equal(sameDraft(saved, withReminder(saved, 1, 15)), false)
    assert.equal(sameDraft(saved, addReminder(saved)), false, 'one more reminder')
    assert.equal(sameDraft(saved, removeReminder(saved, 1)), false, 'one fewer')
    assert.equal(sameDraft(withReminder(saved, 0, 30), withReminder(saved, 0, 30)), true)
  })

  it('is the order of the days too: the same days the other way round are not the same rule', () => {
    assert.equal(sameDraft(saved, readDraft({ expiring_days: 45, reminder_days: [14, 60] }, SETTINGS)), false)
  })

  it('is also the first save of the starting values, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no number moved')
    assert.equal(sameDraft(start, withExpiring(start, 90)), false, 'so is typing the same thing')
    assert.equal(sameDraft(start, withReminder(start, 0, 90)), false)
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft({ expiring_days: 45, reminder_days: [60, 14] }, SETTINGS), saved), true)
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withReminder(withExpiring(saved, 10), 0, 9)
    assert.equal(changed.expiring_days, 10)
    assert.deepEqual(changed.reminder_days, [9, 14])
    assert.equal(saved.expiring_days, 45)
    assert.deepEqual(saved.reminder_days, [60, 14])
  })
})

describe('the boxes of the reminders', () => {
  const three = readDraft({ expiring_days: 90, reminder_days: [90, 60, 30] }, SETTINGS)

  it('adds a box at the end that starts at half of the last day, and that is a choice', () => {
    const added = addReminder(readDraft(null, SETTINGS))
    assert.deepEqual(added.reminder_days, [90, 60, 30, 15])
    assert.equal(added.fromDefaults, false)
    assert.deepEqual(addReminder(readDraft({ expiring_days: 45, reminder_days: [60] }, SETTINGS)).reminder_days, [60, 30])
  })

  it('starts a new box below the last day and never below 1', () => {
    assert.equal(nextReminderDay([90, 60, 30]), 15)
    assert.equal(nextReminderDay([60, 14]), 7)
    assert.equal(nextReminderDay([9]), 4)
    assert.equal(nextReminderDay([3]), 1)
    assert.equal(nextReminderDay([2]), 1)
    assert.equal(nextReminderDay([1]), 1, 'there is no whole number below 1: the server will say so')
    assert.equal(nextReminderDay([0]), 1)
    assert.equal(nextReminderDay([]), 1)
  })

  it('adds nothing at four, and says so', () => {
    const four = addReminder(three)
    assert.equal(four.reminder_days.length, 4)
    assert.equal(canAddReminder(three), true)
    assert.equal(canAddReminder(four), false)
    assert.equal(addReminder(four), four, 'the same draft comes back: nothing changed')
    assert.equal(addReminder(addReminder(addReminder(readDraft({ expiring_days: 90, reminder_days: [90] }, SETTINGS)))).reminder_days.length, 4)
  })

  it('takes a box out and keeps the order of the others', () => {
    assert.deepEqual(removeReminder(three, 0).reminder_days, [60, 30])
    assert.deepEqual(removeReminder(three, 1).reminder_days, [90, 30])
    assert.deepEqual(removeReminder(three, 2).reminder_days, [90, 60])
    assert.equal(removeReminder(three, 1).fromDefaults, false)
  })

  it('takes nothing out of the last box, or of a box that is not there', () => {
    const one = readDraft({ expiring_days: 45, reminder_days: [60] }, SETTINGS)
    assert.equal(canRemoveReminder(three), true)
    assert.equal(canRemoveReminder(one), false)
    assert.equal(removeReminder(one, 0), one)
    assert.equal(removeReminder(three, 3), three)
    assert.equal(removeReminder(three, -1), three)
    assert.equal(removeReminder(three, 1.5), three)
  })

  it('changes one box and leaves the others, and a box that is not there changes nothing', () => {
    assert.deepEqual(withReminder(three, 1, 45).reminder_days, [90, 45, 30])
    assert.equal(withReminder(three, 1, 45).fromDefaults, false)
    assert.equal(withReminder(three, 3, 45), three)
    assert.equal(withReminder(three, -1, 45), three)
  })

  it('changes the expiring-soon day alone', () => {
    const changed = withExpiring(three, 120)
    assert.equal(changed.expiring_days, 120)
    assert.deepEqual(changed.reminder_days, [90, 60, 30])
    assert.equal(changed.fromDefaults, false)
  })
})

/** What the server sends, shaped as the contract writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2027-01-04', typical: true, person: null, ...person } } as unknown as PreviewResult
}

describe('reading the worked examples', () => {
  it('reads the examples in the server’s order, each with its state and the reminder that applies', () => {
    const read = readPreview(
      result({
        expiring_days: 90,
        reminder_days: [90, 60, 30],
        examples: [
          { days_left: 100, state: 'compliant', reminder: null },
          { days_left: 75, state: 'expiring', reminder: 90 },
          { days_left: 45, state: 'expiring', reminder: 60 },
          { days_left: 20, state: 'expiring', reminder: 30 },
          { days_left: 5, state: 'expiring', reminder: 30 },
        ],
      }),
    )
    assert.deepEqual(read.examples, [
      { days_left: 100, state: 'compliant', reminder: null },
      { days_left: 75, state: 'expiring', reminder: 90 },
      { days_left: 45, state: 'expiring', reminder: 60 },
      { days_left: 20, state: 'expiring', reminder: 30 },
      { days_left: 5, state: 'expiring', reminder: 30 },
    ])
  })

  it('reads days sent as text, a day of 0, and a reminder that is missing or not a day as "no reminder applies"', () => {
    assert.deepEqual(
      readPreview(result({ examples: [{ days_left: '45', state: 'expiring', reminder: '60' }, { days_left: 0, state: 'expiring' }, { days_left: 5, state: 'expiring', reminder: 0 }, { days_left: 6, state: 'expiring', reminder: 'soon' }] })).examples,
      [
        { days_left: 45, state: 'expiring', reminder: 60 },
        { days_left: 0, state: 'expiring', reminder: null },
        { days_left: 5, state: 'expiring', reminder: null },
        { days_left: 6, state: 'expiring', reminder: null },
      ],
    )
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})).examples, [])
    assert.deepEqual(readPreview(result({ examples: 'soon' })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [null, 'x', 4] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 'many', state: 'expiring', reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: -2, state: 'expiring', reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 12.5, state: 'expiring', reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 45, state: '', reminder: 60 }] })).examples, [], 'a credential with no state is not an example')
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 45, state: '   ', reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 45, state: 3, reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 45, reminder: 60 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ state: 'expiring', reminder: 60 }] })).examples, [])
  })

  it('never works a state out itself: a state is only ever what the server sent', () => {
    // 100 days left is "expiring" here on purpose (a window of 120 days): what is read is what the server said.
    assert.deepEqual(readPreview(result({ examples: [{ days_left: 100, state: 'expiring', reminder: 120 }] })).examples, [{ days_left: 100, state: 'expiring', reminder: 120 }])
  })
})
