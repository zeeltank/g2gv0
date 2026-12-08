import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EMPLOYEE_NO_HELP_EDIT,
  EMPLOYEE_NO_HELP_NEW,
  EXPERIENCE_HELP,
  EXPERIENCE_MESSAGE,
  experienceError,
  experienceForSave,
  joinedDateHint,
  normalizeExperience,
} from './employee-record-fields'

/**
 * QF13 - the three facts the Employee Profile card reads from the Employee Directory (Employee ID, joining date, experience) and how the Add Employee and Edit Employee forms word and
 * check them. The experience rule is the server's own (`EmployeeDirectoryController::rules`): a plain number of years - "5", "12" or "2.5" - because that is the shape of all 106 stored values.
 */
describe('experienceError', () => {
  it('leaves an empty box alone - experience is optional', () => {
    for (const empty of ['', '   ', null, undefined]) assert.equal(experienceError(empty), null)
  })

  it('accepts a plain number of years, with at most one decimal', () => {
    for (const ok of ['0', '5', '12', '99', '2.5', '0.5', '99.9']) assert.equal(experienceError(ok), null, ok)
  })

  it('accepts it with spaces around it (they are trimmed before sending)', () => {
    assert.equal(experienceError(' 5 '), null)
  })

  it('refuses everything else, in words that say what to type', () => {
    for (const bad of ['five', '5 years', '5+', '-1', '100', '123', '2.55', '1e2', '.5', '5.', '5,5']) {
      assert.equal(experienceError(bad), EXPERIENCE_MESSAGE, bad)
    }
    assert.equal(EXPERIENCE_MESSAGE, 'Experience is a number of years, like 5 or 2.5.')
  })
})

describe('normalizeExperience', () => {
  it('trims, so the server gets exactly what it validates', () => {
    assert.equal(normalizeExperience(' 7.5 '), '7.5')
    assert.equal(normalizeExperience(''), '')
  })
})

describe('joinedDateHint', () => {
  it('nudges when there is no joining date, and says why it is worth adding', () => {
    assert.equal(joinedDateHint(''), 'Add it if you know it - the profile shows the time with the organisation from this date.')
    assert.equal(joinedDateHint(null), joinedDateHint(''))
    assert.equal(joinedDateHint(undefined), joinedDateHint(''))
    assert.equal(joinedDateHint('  '), joinedDateHint(''))
  })

  it('says nothing once a date is there (a future date is fine: a hire who has not started yet)', () => {
    assert.equal(joinedDateHint('2025-10-12'), null)
    assert.equal(joinedDateHint('2027-01-12'), null)
  })
})

describe('the help lines', () => {
  it('say what each box is for, in sentences without a trailing "..."', () => {
    assert.equal(EXPERIENCE_HELP, 'Optional. Years of work experience, like 5 or 2.5.')
    assert.equal(EMPLOYEE_NO_HELP_NEW, 'Suggested for you. Clear it and the next number is used automatically.')
    assert.equal(EMPLOYEE_NO_HELP_EDIT, 'Shown on the profile and in exports. It must be different for every person.')
  })
})

/**
 * The Edit form carries the whole record on every save. The record the sheet used to load does NOT carry experience (the legacy edit record has no `total_experience`, and 106 people have
 * one), so a box that is empty only because nothing was loaded must never turn into "clear it". `loaded` is what the Directory's own read returned: undefined = never loaded.
 */
describe('experienceForSave', () => {
  it('sends nothing when the stored value was never loaded and nothing was typed - the stored value is left alone', () => {
    assert.equal(experienceForSave(undefined, ''), undefined)
    assert.equal(experienceForSave(undefined, '   '), undefined)
  })

  it('sends what was typed even when the stored value was never loaded', () => {
    assert.equal(experienceForSave(undefined, '6.5'), '6.5')
  })

  it('sends the loaded value back unchanged', () => {
    assert.equal(experienceForSave('12', '12'), '12')
  })

  it('sends an empty value only when the person cleared a value that was loaded (clearing is deliberate)', () => {
    assert.equal(experienceForSave('12', ''), '')
    assert.equal(experienceForSave('12', '  '), '')
  })

  it('a loaded "nothing" (null) stays nothing', () => {
    assert.equal(experienceForSave(null, ''), '')
  })

  it('trims what was typed', () => {
    assert.equal(experienceForSave('5', ' 7 '), '7')
  })
})
