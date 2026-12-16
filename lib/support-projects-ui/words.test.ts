import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay } from '../gantt/dates'
import {
  dayShort, dayText, explain, initials, lateDays, NETWORK_SENTENCE, NO_VALUE, plural, progressPercent, progressText, projectStatusWord, PROJECT_STATUSES, taskMark, TASK_MARK_WORD, windowText,
} from '../../components/domain/support-projects/words'

/** The words of the Support Projects screens: dates, counts, statuses and failures. */

describe('days are spelt from their three numbers, in any time zone', () => {
  it('writes a day as "31 Mar 2027" and a short one as "22 Dec"', () => {
    assert.equal(dayText('2027-03-31'), '31 Mar 2027')
    assert.equal(dayShort('2026-12-22'), '22 Dec')
    assert.equal(dayText('2026-01-01'), '1 Jan 2026', 'the first of the year, where a one-day shift would change the year too')
  })

  it('answers a dash for a day that is missing or is not one, and never reads a timestamp by its first ten characters', () => {
    for (const bad of [null, undefined, '', '0000-00-00', '2026-02-30', '2026-12-18T18:30:00.000Z', 'soon']) {
      assert.equal(dayText(bad), NO_VALUE, String(bad))
      assert.equal(dayShort(bad), NO_VALUE, String(bad))
    }
  })

  it('says a window with "to" (a screen reader says it), or the one end there is, or that there are no dates', () => {
    assert.equal(windowText('2026-12-01', '2027-03-31'), '1 Dec 2026 to 31 Mar 2027')
    assert.equal(windowText(null, '2027-03-31'), 'Due 31 Mar 2027')
    assert.equal(windowText('2026-12-01', null), 'Starts 1 Dec 2026')
    assert.equal(windowText(null, null), 'No dates yet')
    assert.equal(windowText('garbage', '0000-00-00'), 'No dates yet', 'a bad date is no date')
  })
})

describe('counts', () => {
  it('says "2 of 11" and says "No tasks yet" for a project with nothing to count, never "0 of 0"', () => {
    assert.equal(progressText({ done: 2, total: 11 }), '2 of 11')
    assert.equal(progressText({ done: 0, total: 6 }), '0 of 6')
    assert.equal(progressText({ done: 0, total: 0 }), 'No tasks yet')
  })

  it('fills the track from the counts and never past its ends', () => {
    assert.equal(progressPercent({ done: 2, total: 11 }), 18)
    assert.equal(progressPercent({ done: 14, total: 15 }), 93)
    assert.equal(progressPercent({ done: 0, total: 0 }), 0)
    assert.equal(progressPercent({ done: 9, total: 3 }), 100, 'more done than counted is still a full track, not an overflowing one')
    assert.equal(progressPercent({ done: -1, total: 3 }), 0)
  })

  it('picks the singular for one and the plural for the rest', () => {
    assert.equal(plural(1, 'ticket'), 'ticket')
    assert.equal(plural(0, 'ticket'), 'tickets')
    assert.equal(plural(2, 'ticket'), 'tickets')
    assert.equal(plural(2, 'person', 'people'), 'people')
  })

  it('makes a mark of two initials, one for a single name, and a question mark rather than an empty circle', () => {
    assert.equal(initials('Priya Shah'), 'PS')
    assert.equal(initials('amit rao'), 'AR')
    assert.equal(initials('Maria de la Cruz'), 'MC', 'first and last word')
    assert.equal(initials('Karan'), 'K')
    assert.equal(initials('   '), '?')
    assert.equal(initials(null), '?')
  })
})

describe('statuses', () => {
  it('names a project status the way a person says it, and every server word has one', () => {
    assert.equal(projectStatusWord('IN PROGRESS'), 'In progress')
    assert.equal(projectStatusWord('AT RISK'), 'At risk')
    assert.equal(projectStatusWord('PLANNING'), 'Planning')
    assert.equal(projectStatusWord('COMPLETED'), 'Completed')
    assert.equal(projectStatusWord('ARCHIVED'), 'Archived')
    assert.equal(projectStatusWord('on_hold'), 'On hold', 'a word the screen has not heard of is still sentence case, without an underscore')
    assert.equal(projectStatusWord(null), NO_VALUE)
    assert.deepEqual(PROJECT_STATUSES.map((s) => s.server), ['PLANNING', 'IN PROGRESS', 'AT RISK', 'COMPLETED'])
    assert.equal(new Set(PROJECT_STATUSES.map((s) => s.slug)).size, 4, 'four different words in the address')
    assert.ok(PROJECT_STATUSES.every((s) => /^[a-z-]+$/.test(s.slug)), 'no space or capital in the address')
  })

  it('gives a task one mark: done wins over late, late wins over the rest, and an unknown status is pending', () => {
    assert.equal(taskMark('COMPLETED', true), 'done', 'a finished task is never late')
    assert.equal(taskMark('completed', false), 'done')
    assert.equal(taskMark('IN-PROGRESS', true), 'late')
    assert.equal(taskMark('ON HOLD', true), 'late', 'the server says late, the screen believes it')
    assert.equal(taskMark('IN-PROGRESS', false), 'progress')
    assert.equal(taskMark('IN PROGRESS', false), 'progress')
    assert.equal(taskMark('ON HOLD', false), 'hold')
    assert.equal(taskMark('PENDING', false), 'pending')
    assert.equal(taskMark('Waiting for the customer', false), 'pending')
    assert.equal(taskMark(null, false), 'pending')
  })

  it('has a word for every mark', () => {
    assert.deepEqual(TASK_MARK_WORD, { done: 'Done', progress: 'In progress', hold: 'On hold', pending: 'Pending', late: 'Late' })
  })

  it('counts the days late from the server\'s today, at least one for something the server calls late, and nothing without a due day', () => {
    const today = parseDay('2026-12-15')!
    assert.equal(lateDays(today, '2026-12-14'), 1)
    assert.equal(lateDays(today, '2026-12-12'), 3)
    assert.equal(lateDays(today, '2026-12-15'), 1, 'due today but the server calls it late: one day, never "Late 0d"')
    assert.equal(lateDays(today, '2026-12-20'), 1)
    assert.equal(lateDays(today, null), null)
    assert.equal(lateDays(today, 'soon'), null)
  })
})

describe('failures are one sentence a person can act on', () => {
  it('shows the server\'s own sentence', () => {
    assert.equal(explain(new Error('This Support Project could not be found, or you do not have access to it.'), 'x'), 'This Support Project could not be found, or you do not have access to it.')
  })

  it('says what to do when the connection is gone, never "Failed to fetch"', () => {
    assert.equal(explain(new TypeError('Failed to fetch'), 'x'), NETWORK_SENTENCE)
    assert.equal(explain(new Error('NetworkError when attempting to fetch resource.'), 'x'), NETWORK_SENTENCE)
    assert.match(NETWORK_SENTENCE, /Check your connection/)
  })

  it('does not show a status code, and uses the screen\'s own sentence instead', () => {
    assert.equal(explain(new Error('API Error: 500 Internal Server Error'), 'The list could not be loaded.'), 'The list could not be loaded.')
    assert.equal(explain(new Error('HTTP 502'), 'The list could not be loaded.'), 'The list could not be loaded.')
    assert.equal(explain(new Error('   '), 'The list could not be loaded.'), 'The list could not be loaded.')
    assert.equal(explain('boom', 'The list could not be loaded.'), 'The list could not be loaded.')
    assert.equal(explain(undefined, 'The list could not be loaded.'), 'The list could not be loaded.')
  })
})
