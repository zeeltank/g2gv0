import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PlatformApiError } from '@/lib/platform/client'
import { errorInfo, SIGNED_OUT_MESSAGE } from './errors'

const FALLBACK = 'The workflows could not be loaded. Check your connection and try again.'

describe('what a failed call says', () => {
  it('shows the server\'s own sentence when the server answered', () => {
    const info = errorInfo(new PlatformApiError('Switch the workflow on before running it.', 409), FALLBACK)
    assert.deepEqual(info, { message: 'Switch the workflow on before running it.', signedOut: false, forbidden: false, noAnswer: false })
  })

  it('prefers the first sentence of a field error to the general message, as the platform client does', () => {
    const info = errorInfo(new PlatformApiError('Some things need fixing.', 422, { name: ['Give it a name.'] }), FALLBACK)
    assert.equal(info.message, 'Give it a name.')
  })

  it('says "Sign in again" for an ended session, and nothing to retry', () => {
    const info = errorInfo(new PlatformApiError('Unauthenticated.', 401), FALLBACK)
    assert.equal(info.message, SIGNED_OUT_MESSAGE)
    assert.equal(info.signedOut, true)
    assert.ok(SIGNED_OUT_MESSAGE.includes('Sign in again'), 'expected: SIGNED_OUT_MESSAGE.includes(Sign in again)')
  })

  it('knows a refusal for a person who may not (403)', () => {
    const info = errorInfo(new PlatformApiError('You may look at this workflow but not change it.', 403), FALLBACK)
    assert.equal(info.forbidden, true)
    assert.equal(info.message, 'You may look at this workflow but not change it.')
  })

  it('does not show the plumbing: a dropped connection and a proxy\'s error page become the caller\'s own sentence', () => {
    for (const cause of [new TypeError('Failed to fetch'), new Error('NetworkError when attempting to fetch resource.'), new PlatformApiError('Platform Services returned a non-JSON response.', 502)]) {
      const info = errorInfo(cause, FALLBACK)
      assert.equal(info.message, FALLBACK)
      assert.equal(info.noAnswer, true, 'the outcome of a write is not known')
    }
  })

  it('treats something that is not an error object at all the same way', () => {
    assert.equal(errorInfo('boom', FALLBACK).message, FALLBACK)
    assert.equal(errorInfo(undefined, FALLBACK).message, FALLBACK)
  })

  it('falls back when the server answered with no sentence', () => {
    assert.equal(errorInfo(new PlatformApiError('', 500), FALLBACK).message, FALLBACK)
  })

  it('treats a gateway error as no answer, and a server error with a sentence as an answer', () => {
    assert.equal(errorInfo(new PlatformApiError('Bad gateway.', 502), FALLBACK).noAnswer, true)
    assert.equal(errorInfo(new PlatformApiError('Something went wrong on our side.', 500), FALLBACK).noAnswer, false)
  })
})

/**
 * What `SchedulerController` really sends when it refuses a system job: the explanation is the `message`, and the field map carries only a short label for the box that a form
 * would mark ("On hold."). Copied from `SchedulerController.php:258-264`, `:273-279`, `:246-256` and `:157`.
 */
describe('a refusal from the system jobs, where the explanation is the message and the field error is only a label', () => {
  const REFUSALS: Array<{ name: string; message: string; errors: Record<string, string[]> }> = [
    {
      name: 'on hold',
      message: 'This task is on hold, so it was not run. Escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it. '
        + 'Whoever looks after the server has to release the hold; it cannot be released from this screen.',
      errors: { task_key: ['On hold.'] },
    },
    {
      name: 'already running',
      message: 'This task is already running, started by the schedule, so it was not run again. Try again in a few minutes.',
      errors: { task_key: ['Already running.'] },
    },
    {
      name: 'not per organisation',
      message: 'This task runs for the whole installation and cannot be run for one organisation. One pass drains every organisation together.',
      errors: { task_key: ['Not configurable per organisation.'] },
    },
  ]

  for (const refusal of REFUSALS) {
    it(`shows the explanation, not the label, when the person asks for it: ${refusal.name}`, () => {
      const info = errorInfo(new PlatformApiError(refusal.message, 422, refusal.errors), FALLBACK, { prefer: 'message' })
      assert.equal(info.message, refusal.message)
      assert.equal(info.noAnswer, false)
      assert.equal(info.forbidden, false)
    })

    it(`still shows the field's sentence by default, so a form that wants it is not changed: ${refusal.name}`, () => {
      const info = errorInfo(new PlatformApiError(refusal.message, 422, refusal.errors), FALLBACK)
      assert.equal(info.message, Object.values(refusal.errors)[0][0])
    })
  }

  it('falls back to the field\'s sentence when the server gave no message at all', () => {
    assert.equal(errorInfo(new PlatformApiError('', 422, { task_key: ['On hold.'] }), FALLBACK, { prefer: 'message' }).message, 'On hold.')
  })

  it('still turns the plumbing into the caller\'s sentence, and a 401 into "sign in again", whichever it prefers', () => {
    assert.equal(errorInfo(new PlatformApiError('Platform Services returned a non-JSON response.', 502), FALLBACK, { prefer: 'message' }).message, FALLBACK)
    const out = errorInfo(new PlatformApiError('Unauthenticated.', 401), FALLBACK, { prefer: 'message' })
    assert.equal(out.message, SIGNED_OUT_MESSAGE)
    assert.equal(out.signedOut, true)
  })
})
