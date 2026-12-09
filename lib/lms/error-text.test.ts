import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { errorStatus, errorText } from './error-text'

/**
 * WHAT A FAILED REQUEST SAYS (S5). The API client already carries the server's sentence; these pin which sentence a person is shown.
 */

describe('the status of a failure', () => {
  it('is read off the error, and is null for an error that did not come from a response', () => {
    assert.equal(errorStatus({ status: 409 }), 409)
    assert.equal(errorStatus({ status: '429' }), 429)
    assert.equal(errorStatus(new Error('offline')), null)
    assert.equal(errorStatus('boom'), null)
    assert.equal(errorStatus(null), null)
    assert.equal(errorStatus({ status: 0 }), null)
  })
})

describe('the sentence of a failure', () => {
  it("shows the server's own words, such as the 409 that stops a session with attendance being deleted", () => {
    const refusal = { status: 409, message: 'This session has recorded attendance and cannot be deleted.' }
    assert.equal(errorText(refusal, 'Failed to cancel the session.'), 'This session has recorded attendance and cannot be deleted.')
  })

  it('prefers the first field message of a 422 over the generic line above it', () => {
    const invalid = { status: 422, message: 'The given data was invalid.', errors: { due_date: ['The due date must be a date after or equal to today.'] } }
    assert.equal(errorText(invalid, 'Failed.'), 'The due date must be a date after or equal to today.')
  })

  it('adds the server\'s detail when it gave one', () => {
    assert.equal(errorText({ message: 'The service did not answer.', detail: 'Try again in a minute.' }, 'Failed.'), 'The service did not answer. Try again in a minute.')
  })

  it('falls back to the screen\'s own words when the server gave none, and for the transport placeholder', () => {
    assert.equal(errorText(new Error(''), 'Failed to register.'), 'Failed to register.')
    assert.equal(errorText({ message: 'API Error: 502 Bad Gateway', status: 502 }, 'Failed to register.'), 'Failed to register.')
    assert.equal(errorText(undefined, 'Failed to register.'), 'Failed to register.')
    assert.equal(errorText('boom', 'Failed to register.'), 'Failed to register.')
  })
})
