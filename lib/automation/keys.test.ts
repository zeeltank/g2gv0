import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createKeyKeeper, KEPT_KEY_MS, newClickKey } from './keys'

/** What the server keeps of a key: letters, digits, dashes and underscores, at most 64 of them. */
const SAFE = /^[A-Za-z0-9_-]{8,64}$/

describe('a one-time key for a click', () => {
  it('is a fresh UUID each time where the browser can make one', () => {
    const a = newClickKey()
    const b = newClickKey()
    assert.match(a, SAFE)
    assert.notEqual(a, b)
  })

  it('still makes a key where randomUUID does not exist (a page served over plain http)', () => {
    const noUuid = { getRandomValues: (array: Uint8Array) => array.fill(171) } as unknown as Crypto
    const key = newClickKey(noUuid)
    assert.match(key, SAFE)
    assert.equal(key, 'ab'.repeat(16))
  })

  it('still makes a key where there is no crypto at all, and where crypto throws', () => {
    assert.match(newClickKey(null), SAFE)
    const broken = { randomUUID: () => { throw new Error('not allowed') } } as unknown as Crypto
    assert.match(newClickKey(broken), SAFE)
    assert.notEqual(newClickKey(broken), newClickKey(broken))
  })
})

describe('the key of a Run now that got no answer', () => {
  /** A clock the test moves by hand, in milliseconds. */
  const clock = () => {
    const time = { now: 10_000 }

    return { time, read: () => time.now }
  }

  it('is the same key for the next press right after the dropped connection, because it may be the same click', () => {
    const c = clock()
    const keeper = createKeyKeeper(c.read)
    const first = keeper.take(7)
    keeper.keep(7, first)
    c.time.now += 5_000
    assert.equal(keeper.take(7), first)
  })

  it('is NOT kept for ever: after its life a press is a new, deliberate run and gets a new key, or the server would answer "already started" for a run that was never made', () => {
    const c = clock()
    const keeper = createKeyKeeper(c.read)
    const first = keeper.take(7)
    keeper.keep(7, first)
    c.time.now += KEPT_KEY_MS - 1
    assert.equal(keeper.take(7), first, 'still within its life')
    c.time.now += 2
    const later = keeper.take(7)
    assert.notEqual(later, first, 'past its life')
    assert.match(later, SAFE)
  })

  it('is dropped as soon as the server has answered, yes or no', () => {
    const keeper = createKeyKeeper(() => 1)
    const first = keeper.take(7)
    keeper.keep(7, first)
    keeper.drop(7)
    assert.notEqual(keeper.take(7), first)
  })

  it('belongs to one workflow: another workflow\'s press never reuses it', () => {
    const keeper = createKeyKeeper(() => 1)
    const first = keeper.take(7)
    keeper.keep(7, first)
    assert.notEqual(keeper.take(8), first)
  })

  it('has a life of two minutes: long enough to press again after reading the error, short enough that the next day\'s press is a new run', () => {
    assert.equal(KEPT_KEY_MS, 120_000)
  })
})
