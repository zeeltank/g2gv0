import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_EXPIRY_WINDOW_DAYS, NEVER_EXPIRES_HELP, expiryWindowDays, isInsideWindow, withinWindowHint } from './expiry-window'

/** QF14 - the one "expiring soon" window. The server sends it; the screens only read it. */
describe('expiryWindowDays', () => {
  it('the owner\'s choice is 90 days', () => {
    assert.equal(DEFAULT_EXPIRY_WINDOW_DAYS, 90)
  })

  it('follows whatever the server sends, so a later change on the server needs no change here', () => {
    assert.equal(expiryWindowDays(90), 90)
    assert.equal(expiryWindowDays(60), 60)
    assert.equal(expiryWindowDays(30), 30)
    assert.equal(expiryWindowDays('45'), 45)
  })

  it('an older server that sends nothing, or nonsense, gets the default - never 0 or NaN', () => {
    for (const bad of [undefined, null, 0, -5, 'abc', NaN, 12.5, '', {}]) assert.equal(expiryWindowDays(bad), 90, String(bad))
  })
})

describe('isInsideWindow', () => {
  it('a credential that ends today, or any day up to the window, is expiring soon', () => {
    assert.equal(isInsideWindow(0, 90), true)
    assert.equal(isInsideWindow(61, 90), true, 'the old 60-day rule called this fine')
    assert.equal(isInsideWindow(90, 90), true)
  })

  it('one day past the window, an expired credential and an open-ended one are not', () => {
    assert.equal(isInsideWindow(91, 90), false)
    assert.equal(isInsideWindow(-1, 90), false)
    assert.equal(isInsideWindow(null, 90), false)
    assert.equal(isInsideWindow(undefined, 90), false)
  })
})

describe('wording', () => {
  it('the hint names the window it was given', () => {
    assert.equal(withinWindowHint(90), 'Within the next 90 days')
    assert.equal(withinWindowHint(60), 'Within the next 60 days')
  })

  it('an empty "Valid Until" is explained', () => {
    assert.equal(NEVER_EXPIRES_HELP, 'Leave empty if it never expires.')
  })
})
