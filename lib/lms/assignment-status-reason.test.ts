import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkStatusReason,
  OWN_ASSIGNMENTS_NOTICE,
  reasonCounterText,
  reasonLength,
  STATUS_REASON_MAX,
  STATUS_REASON_MIN,
  statusChangeSentence,
  statusChangeTitle,
  statusRefusalText,
} from './assignment-status-reason'

/**
 * THE REASON FOR A HAND-SET ASSIGNMENT STATUS (LMS-137, owner decision D7).
 *
 * The server wants 5 to 500 characters and answers 422 otherwise (tests/Feature/LmsAssignmentSecurityTest.php, "bounded"). These tests pin the screen's copy of that rule, so a
 * button is never enabled for a reason the server will refuse, and one the server would accept is never held back.
 */

describe('how a reason is counted', () => {
  it('trims, like the server does, and counts by code point so an emoji is one character', () => {
    assert.equal(reasonLength('   abc   '), 3)
    assert.equal(reasonLength('ab😀de'), 5)
    assert.equal(reasonLength(''), 0)
    assert.equal(reasonLength('     '), 0)
  })

  it('prints the live counter against the maximum', () => {
    assert.equal(reasonCounterText(''), '0 / 500')
    assert.equal(reasonCounterText('  paper certificate  '), '17 / 500')
  })
})

describe('the bounds', () => {
  it('refuses fewer than 5 and accepts exactly 5', () => {
    assert.equal(STATUS_REASON_MIN, 5)
    assert.equal(checkStatusReason('abcd').ok, false)
    assert.match(checkStatusReason('abcd').problem ?? '', /at least 5 characters/)
    assert.deepEqual(checkStatusReason('abcde'), { ok: true, length: 5, problem: null })
  })

  it('does not let spaces make up the length', () => {
    assert.equal(checkStatusReason('  ab  ').ok, false)
    assert.equal(checkStatusReason('          ').ok, false)
  })

  it('accepts exactly 500 and refuses 501, saying by how many', () => {
    assert.equal(STATUS_REASON_MAX, 500)
    assert.equal(checkStatusReason('x'.repeat(500)).ok, true)

    const over = checkStatusReason('x'.repeat(503))
    assert.equal(over.ok, false)
    assert.equal(over.length, 503)
    assert.match(over.problem ?? '', /500 characters or fewer \(3 too many\)/)
  })
})

describe('the words in the dialog', () => {
  it('names the learner and course for one row, and the count for a selection', () => {
    assert.equal(statusChangeSentence({ status: 'Completed', count: 1, learner: 'Alice Ng', course: 'Fire Safety' }), 'Mark Fire Safety for Alice Ng as Completed.')
    assert.equal(statusChangeSentence({ status: 'In Progress', count: 1, learner: 'Alice Ng' }), 'Mark Alice Ng as In Progress.')
    assert.equal(statusChangeSentence({ status: 'In Progress', count: 1 }), 'Mark this assignment as In Progress.')
    assert.equal(statusChangeSentence({ status: 'Not Started', count: 4 }), 'Mark 4 selected assignments as Not Started.')
  })

  it('titles the dialog by what it does', () => {
    assert.equal(statusChangeTitle({ status: 'Completed', count: 1 }), 'Mark as Completed')
    assert.equal(statusChangeTitle({ status: 'Completed', count: 3 }), 'Mark 3 assignments as Completed')
  })

  it('says its one calm line about a list that is only the person\'s own', () => {
    assert.equal(OWN_ASSIGNMENTS_NOTICE, 'This list shows your own assignments and requests.')
  })
})

describe('what the server\'s refusal says', () => {
  it('shows the first field message of a 422 rather than the envelope', () => {
    assert.equal(
      statusRefusalText({ message: 'Validation failed', errors: { reason: ['The reason field must be at least 5 characters.'] } }),
      'The reason field must be at least 5 characters.',
    )
    assert.equal(statusRefusalText({ message: 'Validation failed', errors: { status: ['The selected status is invalid.'] } }), 'The selected status is invalid.')
    assert.equal(statusRefusalText({ message: 'Validation failed', errors: { reason: ['  '] } }), 'Validation failed')
  })

  it('shows the message of a 403 or a 404 as the server wrote it', () => {
    assert.equal(statusRefusalText(new Error('Your profile is not permitted to change an assignment status.')), 'Your profile is not permitted to change an assignment status.')
    assert.equal(statusRefusalText({ message: 'Not found' }), 'Not found')
  })

  it('has a plain sentence for an error with no text, and survives null', () => {
    assert.equal(statusRefusalText({}), 'The status could not be changed.')
    assert.equal(statusRefusalText(null), 'The status could not be changed.')
    assert.equal(statusRefusalText(undefined, 'Try again.'), 'Try again.')
  })
})
