import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { countOf, formatCount, joinWithAnd, reachedWords, weekWords } from './words'

describe('counting words', () => {
  it('writes a count with the singular for exactly one and thousands separators above', () => {
    assert.equal(countOf(1, 'run'), '1 run')
    assert.equal(countOf(0, 'run'), '0 runs')
    assert.equal(countOf(2, 'run'), '2 runs')
    assert.equal(countOf(1204, 'check'), '1,204 checks')
    assert.equal(countOf(2, 'person', 'people'), '2 people')
    assert.equal(formatCount(1234567), '1,234,567')
  })

  it('joins a list the way a sentence does', () => {
    assert.equal(joinWithAnd([]), '')
    assert.equal(joinWithAnd(['tell the owner']), 'tell the owner')
    assert.equal(joinWithAnd(['a', 'b']), 'a and b')
    assert.equal(joinWithAnd(['a', 'b', 'c']), 'a, b and c')
  })
})

describe('reachedWords', () => {
  it('says how many people a step reached, and nothing at all for none', () => {
    assert.equal(reachedWords(12), 'Reached 12 people')
    assert.equal(reachedWords(1), 'Reached 1 person')
    assert.equal(reachedWords(1500), 'Reached 1,500 people')
    assert.equal(reachedWords(0), null)
    assert.equal(reachedWords(null), null)
    assert.equal(reachedWords(-3), null)
  })
})

describe('weekWords', () => {
  it('lists only the parts that are not zero, in the order done, failed, other', () => {
    assert.equal(weekWords({ done: 5, failed: 1, other: 0 }), '5 done, 1 failed in the last 7 days')
    assert.equal(weekWords({ done: 5, failed: 0, other: 0 }), '5 done in the last 7 days')
    assert.equal(weekWords({ done: 0, failed: 2, other: 0 }), '2 failed in the last 7 days')
    assert.equal(weekWords({ done: 5, failed: 1, other: 2 }), '5 done, 1 failed, 2 other in the last 7 days')
    assert.equal(weekWords({ done: 0, failed: 0, other: 3 }), '3 other in the last 7 days')
  })

  it('says so when there were no runs at all', () => {
    assert.equal(weekWords({ done: 0, failed: 0, other: 0 }), 'No runs in the last 7 days')
  })

  it('does not say "this week": the server counts the last 7 times 24 hours, which is not the calendar week the word suggests', () => {
    for (const week of [{ done: 5, failed: 1, other: 0 }, { done: 0, failed: 0, other: 0 }]) assert.ok(!/this week/.test(weekWords(week)), weekWords(week))
  })
})
