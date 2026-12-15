import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PlatformApiError } from '@/lib/platform/client'
import { COULD_NOT_REACH, isSignedOut, saveSentence, SIGNED_OUT, SIGNED_OUT_ON_OPENING } from './sign-in'

/** R3-16: a sign-in that has run out is said in plain words, whichever of the two ways the server (or the browser) found out. */

describe('isSignedOut', () => {
  it('is true for a 401 whatever word the server used for it', () => {
    assert.equal(isSignedOut(new PlatformApiError('Unauthenticated.', 401)), true)
    assert.equal(isSignedOut(new PlatformApiError('Sign in to use Platform Services.', 401)), true, 'the one the browser raises when there is no session at all')
  })

  it('is false for every other refusal, and for something that is not a refusal', () => {
    assert.equal(isSignedOut(new PlatformApiError('You may not do this.', 403)), false)
    assert.equal(isSignedOut(new PlatformApiError('Not found.', 404)), false)
    assert.equal(isSignedOut(new PlatformApiError('Some things need fixing.', 422)), false)
    assert.equal(isSignedOut(new TypeError('Failed to fetch')), false)
    assert.equal(isSignedOut(null), false)
  })
})

describe('saveSentence: what a failed save says', () => {
  it('says the sign-in has run out, and that what was typed is kept, and never the server\'s own word', () => {
    assert.equal(saveSentence(new PlatformApiError('Unauthenticated.', 401)), 'Your sign-in has run out. Sign in again; what you typed is kept.')
    assert.equal(saveSentence(new PlatformApiError('Unauthenticated.', 401)), SIGNED_OUT)
  })

  it('shows the server\'s own sentence for any other refusal, as written', () => {
    assert.equal(saveSentence(new PlatformApiError('You may not add workflows for this scope.', 403)), 'You may not add workflows for this scope.')
    assert.equal(saveSentence(new PlatformApiError('This workflow is already on.', 409)), 'This workflow is already on.')
  })

  it('says it could not reach the server when the call never got there, or the server said nothing', () => {
    assert.equal(saveSentence(new TypeError('Failed to fetch')), COULD_NOT_REACH)
    assert.equal(saveSentence(new PlatformApiError('   ', 500)), COULD_NOT_REACH)
  })
})

describe('the words for opening', () => {
  it('does not promise anything was typed when nothing could be', () => {
    assert.equal(SIGNED_OUT_ON_OPENING, 'Your sign-in has run out. Sign in again, then open this workflow again.')
    assert.ok(!SIGNED_OUT_ON_OPENING.includes('typed'))
  })
})
