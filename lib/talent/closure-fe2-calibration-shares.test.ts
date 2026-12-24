/**
 * THE TARGET SHARES OF A CALIBRATION SESSION, AS A RULE (24 Dec 2026, closure track FE-2, T-B25; contract C2 with the back end).
 *
 * A session's target distribution is five shares, one per rating word. The server refuses (422) when any share is not a number from 0 to 100 or when the five do not add up to 100
 * (a difference under 0.01 is allowed), in two plain sentences. The session form checks the same rule before it sends anything, in the same two sentences. The rule lives in
 * `lib/talent/calibration-shares.ts` as plain functions; the form that uses it is pinned in closure-fe2-calibration-dialog.test.tsx.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SHARE_RANGE_SENTENCE, formatShare, shareValue, sharesProblem, sharesTotal } from './calibration-shares'

const TOTAL_SENTENCE = (sum: string) => `The shares must add up to 100. They add up to ${sum}.`

describe('the target shares of a calibration session', () => {
  it('accept five shares that add up to 100, as the form has always started (10, 20, 50, 15, 5)', () => {
    assert.equal(sharesProblem(['10', '20', '50', '15', '5']), null)
    assert.equal(sharesTotal(['10', '20', '50', '15', '5']), 100)
  })

  it('refuse a total that is not 100, in the server\'s sentence with the total they do add up to', () => {
    assert.equal(sharesProblem(['10', '20', '50', '15', '0']), TOTAL_SENTENCE('95'))
    assert.equal(sharesProblem(['10', '20', '50', '15', '10']), TOTAL_SENTENCE('105'))
    assert.equal(sharesProblem(['0', '0', '0', '0', '0']), TOTAL_SENTENCE('0'))
  })

  it('say the total with at most two decimals', () => {
    assert.equal(sharesProblem(['10', '20', '50', '15', '4.9']), TOTAL_SENTENCE('99.9'))
    assert.equal(sharesProblem(['10', '20', '50', '15', '4.556']), TOTAL_SENTENCE('99.56'))
    assert.equal(sharesTotal(['0.1', '0.2', '0', '0', '0']), 0.3, 'floating point noise is not shown')
    assert.equal(formatShare(99.9), '99.9')
    assert.equal(formatShare(95), '95')
  })

  it('allow a difference under 0.01 and no more', () => {
    assert.equal(sharesProblem(['33.33', '33.33', '33.34', '0', '0']), null)
    assert.equal(sharesProblem(['33.333', '33.333', '33.333', '0', '0']), null, '99.999 is 0.001 short')
    assert.equal(sharesProblem(['10', '20', '50', '15', '5.004']), null)
    assert.equal(sharesProblem(['10', '20', '50', '15', '4.99']), TOTAL_SENTENCE('99.99'), '0.01 short is refused')
    assert.equal(sharesProblem(['10', '20', '50', '15', '5.01']), TOTAL_SENTENCE('100.01'), '0.01 over is refused')
  })

  it('refuse a share outside 0 to 100, in the server\'s other sentence, before the total is looked at', () => {
    assert.equal(SHARE_RANGE_SENTENCE, 'Each share must be a number between 0 and 100.')
    assert.equal(sharesProblem(['101', '0', '0', '0', '-1']), SHARE_RANGE_SENTENCE, 'the total here is 100 and still refused')
    assert.equal(sharesProblem(['-5', '60', '45', '0', '0']), SHARE_RANGE_SENTENCE)
    assert.equal(sharesProblem(['100.5', '0', '0', '0', '0']), SHARE_RANGE_SENTENCE)
    assert.equal(sharesProblem(['100', '0', '0', '0', '0']), null, '100 is allowed')
    assert.equal(sharesProblem(['0', '0', '0', '0', '100']), null, '0 is allowed')
  })

  it('refuse a share that is not a number', () => {
    assert.equal(sharesProblem(['abc', '20', '50', '15', '5']), SHARE_RANGE_SENTENCE)
    assert.equal(sharesProblem(['10', 'Infinity', '50', '15', '5']), SHARE_RANGE_SENTENCE)
    assert.equal(sharesProblem(['10', 'NaN', '50', '15', '5']), SHARE_RANGE_SENTENCE)
    assert.equal(shareValue('abc'), null)
  })

  it('read an empty box as 0, which is what the form has always sent for it', () => {
    assert.equal(shareValue(''), 0)
    assert.equal(shareValue('  '), 0)
    assert.equal(sharesProblem(['', '', '100', '', '']), null)
    assert.equal(sharesTotal(['10', '', '50', '', '']), 60)
  })

  it('read a number the way the box shows it', () => {
    assert.equal(shareValue('15'), 15)
    assert.equal(shareValue(' 15 '), 15)
    assert.equal(shareValue('0.5'), 0.5)
  })
})
