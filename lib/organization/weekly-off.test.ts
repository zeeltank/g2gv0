import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  WEEKLY_OFF_DEFAULT_TITLE,
  WEEKLY_OFF_DEFAULT_WORD,
  WEEKLY_OFF_HEADER,
  WEEKLY_OFF_NONE,
  WEEKLY_OFF_UNKNOWN,
  weeklyOffDays,
  weeklyOffLine,
  weeklyOffView,
} from './weekly-off'

/**
 * The Employee Directory and each person's weekly off, as plain functions: the days as the server named them, what the cell says for a person with a schedule, for a person whose Sunday is counted
 * by default, for a person the server could not say it for, and the one muted line of the grid view. Tables; nothing here reaches a network.
 */

describe('the days the server named', () => {
  it('are kept as it wrote them, in its order', () => {
    assert.deepEqual(weeklyOffDays({ weekly_off: ['Sat', 'Sun'] }), ['Sat', 'Sun'])
    assert.deepEqual(weeklyOffDays({ weekly_off: ['Fri', 'Sat'] }), ['Fri', 'Sat'])
    assert.deepEqual(weeklyOffDays({ weekly_off: ['Sun'] }), ['Sun'])
  })

  it('are trimmed, and a blank or a thing that is not text is not a day', () => {
    assert.deepEqual(weeklyOffDays({ weekly_off: [' Sat ', '', '  ', 'Sun'] }), ['Sat', 'Sun'])
    assert.deepEqual(weeklyOffDays({ weekly_off: ['Sat', 7, null, undefined, { day: 'Sun' }, ['Mon']] as unknown as string[] }), ['Sat'])
  })

  it('are a list with no day when the server sent one, which is "no weekly off", and nothing at all when it sent no list, which is "not known"', () => {
    assert.deepEqual(weeklyOffDays({ weekly_off: [] }), [])
    assert.equal(weeklyOffDays({ weekly_off: null }), null)
    assert.equal(weeklyOffDays({}), null, 'an older server sends no such member')
    assert.equal(weeklyOffDays({ weekly_off: 'Sat, Sun' as unknown as string[] }), null, 'text is not a list')
    assert.equal(weeklyOffDays({ weekly_off: { 0: 'Sat' } as unknown as string[] }), null)
  })
})

describe('what the cell says', () => {
  it('is the days, joined, for a person with a schedule', () => {
    assert.deepEqual(weeklyOffView({ weekly_off: ['Sat', 'Sun'], weekly_off_is_default: false }), { text: 'Sat, Sun', isDefault: false, title: null })
    assert.deepEqual(weeklyOffView({ weekly_off: ['Fri'], weekly_off_is_default: false }), { text: 'Fri', isDefault: false, title: null })
    assert.equal(weeklyOffView({ weekly_off: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }).text, 'Mon, Tue, Wed, Thu, Fri, Sat, Sun')
  })

  it('is the day with "default" beside it, and what that means as a tooltip, for a person whose Sunday is counted because no schedule is set', () => {
    assert.deepEqual(weeklyOffView({ weekly_off: ['Sun'], weekly_off_is_default: true }), {
      text: 'Sun',
      isDefault: true,
      title: 'No schedule is set for this person, so Sunday is counted, the way payroll counts it.',
    })
  })

  it('takes "default" only from a server that says true: anything else is a person with a schedule', () => {
    for (const not of [false, null, undefined, 1, 'true', 'yes'] as unknown[]) {
      assert.equal(weeklyOffView({ weekly_off: ['Sun'], weekly_off_is_default: not as boolean }).isDefault, false, JSON.stringify(not))
    }
    assert.equal(weeklyOffView({ weekly_off: ['Sun'] }).isDefault, false, 'an older server says nothing of it')
  })

  it('is a dash for a person the server could not say it for, and never says "default" for a person it knows nothing about', () => {
    assert.deepEqual(weeklyOffView({ weekly_off: null, weekly_off_is_default: false }), { text: '—', isDefault: false, title: null })
    assert.deepEqual(weeklyOffView({ weekly_off: null, weekly_off_is_default: true }), { text: '—', isDefault: false, title: null })
    assert.deepEqual(weeklyOffView({}), { text: '—', isDefault: false, title: null })
  })

  it('is "None" for a person with a schedule that has no day off in it, and is not a dash, which would say it is not known', () => {
    assert.deepEqual(weeklyOffView({ weekly_off: [], weekly_off_is_default: false }), { text: 'None', isDefault: false, title: null })
    assert.deepEqual(weeklyOffView({ weekly_off: [], weekly_off_is_default: true }), { text: 'None', isDefault: false, title: null }, 'there is no day to call a default')
    assert.notEqual(WEEKLY_OFF_NONE, WEEKLY_OFF_UNKNOWN)
  })
})

describe('the line of the grid view', () => {
  it('says "Weekly off:" and the days', () => {
    assert.equal(weeklyOffLine({ weekly_off: ['Sat', 'Sun'], weekly_off_is_default: false }), 'Weekly off: Sat, Sun')
    assert.equal(weeklyOffLine({ weekly_off: ['Fri'] }), 'Weekly off: Fri')
  })

  it('says "(default)" after a day that is counted because no schedule is set', () => {
    assert.equal(weeklyOffLine({ weekly_off: ['Sun'], weekly_off_is_default: true }), 'Weekly off: Sun (default)')
  })

  it('says a dash for a person the server could not say it for, and "None" for a person with no day off', () => {
    assert.equal(weeklyOffLine({ weekly_off: null }), 'Weekly off: —')
    assert.equal(weeklyOffLine({}), 'Weekly off: —')
    assert.equal(weeklyOffLine({ weekly_off: [] }), 'Weekly off: None')
  })
})

describe('the words', () => {
  it('are the ones the brief gives', () => {
    assert.equal(WEEKLY_OFF_HEADER, 'Weekly off')
    assert.equal(WEEKLY_OFF_DEFAULT_WORD, 'default')
    assert.equal(WEEKLY_OFF_DEFAULT_TITLE, 'No schedule is set for this person, so Sunday is counted, the way payroll counts it.')
    assert.equal(WEEKLY_OFF_UNKNOWN, '—')
  })

  it('say nothing of a person but "this person", use no system word, and write no machine date', () => {
    for (const text of [WEEKLY_OFF_HEADER, WEEKLY_OFF_DEFAULT_WORD, WEEKLY_OFF_DEFAULT_TITLE, WEEKLY_OFF_NONE, weeklyOffLine({ weekly_off: ['Sun'], weekly_off_is_default: true })]) {
      assert.doesNotMatch(text, /\b(he|she|his|hers?|him|himself|herself)\b/i, text)
      assert.doesNotMatch(text, /\b(api|token|endpoint|tenant|scheduler|sanctum|null|undefined)\b/i, text)
      assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/, text)
    }
  })

  it('are in sentence case: only the first word has a capital (the days are the server’s three-letter names)', () => {
    assert.match(WEEKLY_OFF_HEADER, /^[A-Z][a-z]+ [a-z]+$/)
    assert.match(WEEKLY_OFF_DEFAULT_TITLE.replace('Sunday', 'sunday'), /^[A-Z][^A-Z]*$/, 'a day of the week keeps its capital')
    assert.match(WEEKLY_OFF_DEFAULT_WORD, /^[a-z]+$/)
  })
})
