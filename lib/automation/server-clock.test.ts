import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clockOffset, serverNow } from './server-clock'

describe('the server clock against the visitor clock', () => {
  const serverSaid = '2026-12-15T10:00:00Z'
  const serverMs = Date.parse(serverSaid)

  it('is zero when the two agree', () => {
    assert.equal(clockOffset(serverSaid, serverMs), 0)
  })

  it('is positive when the visitor computer is slow and negative when it is fast', () => {
    assert.equal(clockOffset(serverSaid, serverMs - 10 * 60_000), 10 * 60_000, 'the computer is ten minutes slow: add ten minutes')
    assert.equal(clockOffset(serverSaid, serverMs + 10 * 60_000), -10 * 60_000, 'the computer is ten minutes fast: take ten minutes off')
  })

  it('puts "now" where the server says it is, whatever the computer says', () => {
    const received = serverMs + 10 * 60_000
    const offset = clockOffset(serverSaid, received)
    const thirtySecondsLater = serverNow(offset, received + 30_000)

    assert.equal(thirtySecondsLater.toISOString(), '2026-12-15T10:00:30.000Z', 'the computer is only used to count the seconds since the answer')
  })

  it('does not guess when the server said nothing or something unreadable', () => {
    for (const bad of [undefined, null, '', 'soon', '2026-13-45T99:99:99Z']) {
      assert.equal(clockOffset(bad as string | null | undefined, 1_000_000), 0, String(bad))
    }
    assert.equal(clockOffset(serverSaid, Number.NaN), 0)
    assert.equal(serverNow(Number.NaN, 5_000).getTime(), 5_000)
  })
})
