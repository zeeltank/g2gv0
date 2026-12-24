import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/**
 * THE CANDIDATE'S OWN PAGE DOES NOT PROMISE A NOTICE NOBODY SENDS (closure run of 24 Dec 2026, the BE-2 builder's finding).
 *
 * After a candidate answers on the public offer link (`app/offer/[token]/page.tsx`) the page said "The hiring team has been notified" for BOTH answers. The back end tells the
 * reporting manager and the recruiter only when a NEW employee was created by an acceptance; a decline notifies nobody, and an offer accepted by someone who already had an
 * account notifies nobody. The page says what is true for every case: the answer is recorded.
 */
const page = readFileSync(new URL('../../app/offer/[token]/page.tsx', import.meta.url), 'utf8')

// The words people read, with the comments left out.
const code = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('the answer a candidate reads after replying to an offer', () => {
  it('never says the hiring team has been notified', () => {
    assert.doesNotMatch(code, /has been notified/i)
  })

  it('says the answer has been recorded, for an acceptance and for a decline', () => {
    assert.match(code, /Your acceptance has been recorded/)
    assert.match(code, /Your answer has been recorded/)
  })

  it('still tells an accepting candidate that the hiring team will be in touch', () => {
    assert.match(code, /will be in touch about your first day/)
  })
})
