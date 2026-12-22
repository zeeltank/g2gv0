import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dayText, explain, initials, NETWORK_SENTENCE, NO_VALUE, plural, progressPercent, progressText } from '../../components/domain/task/project-words'

/** The words of the customer-implementation parts of Project Management: dates, counts and failures. */

describe('days are spelt from their three numbers, in any time zone', () => {
  it('writes a day as "31 Mar 2027"', () => {
    assert.equal(dayText('2027-03-31'), '31 Mar 2027')
    assert.equal(dayText('2026-01-01'), '1 Jan 2026', 'the first of the year, where a one-day shift would change the year too')
  })

  it('answers a dash for a day that is missing or is not one, and never reads a timestamp by its first ten characters', () => {
    for (const bad of [null, undefined, '', '0000-00-00', '2026-02-30', '2026-12-18T18:30:00.000Z', 'soon']) {
      assert.equal(dayText(bad), NO_VALUE, String(bad))
    }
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

describe('failures are one sentence a person can act on', () => {
  it('shows the server\'s own sentence', () => {
    assert.equal(explain(new Error('This project could not be found, or you do not have access to it.'), 'x'), 'This project could not be found, or you do not have access to it.')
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
