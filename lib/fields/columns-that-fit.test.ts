import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { customColumnsThatFit, CUSTOM_COLUMNS_AT } from './columns-that-fit'

describe('customColumnsThatFit', () => {
  it('shows more custom columns as the window gets wider, and none on a tablet or a phone', () => {
    assert.deepEqual([390, 768, 1024, 1099].map(customColumnsThatFit), [0, 0, 0, 0])
    assert.deepEqual([1100, 1279].map(customColumnsThatFit), [1, 1])
    assert.deepEqual([1280, 1440, 1599].map(customColumnsThatFit), [2, 2, 2])
    assert.deepEqual([1600, 1920, 2560].map(customColumnsThatFit), [3, 3, 3])
  })

  it('never shows more than three, which is as many as the Directory can hold beside its own columns', () => {
    assert.ok(CUSTOM_COLUMNS_AT.every(([, count]) => count <= 3))
    assert.equal(customColumnsThatFit(100000), 3)
  })

  it('is widest-first and strictly narrowing, so the first match is the right one', () => {
    const widths = CUSTOM_COLUMNS_AT.map(([from]) => from)
    assert.deepEqual(widths, [...widths].sort((a, b) => b - a))
    const counts = CUSTOM_COLUMNS_AT.map(([, count]) => count)
    assert.deepEqual(counts, [...counts].sort((a, b) => b - a))
  })

  it('reads a width that is not a number as the narrowest', () => {
    assert.equal(customColumnsThatFit(Number.NaN), 0)
    assert.equal(customColumnsThatFit(-5), 0)
  })
})
