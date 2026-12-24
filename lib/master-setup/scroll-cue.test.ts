import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scrollSides } from './scroll-cue'

describe('which side of a scrolling strip has more', () => {
  it('shows nothing when everything fits', () => {
    assert.deepEqual(scrollSides(0, 900, 900), { before: false, after: false })
    assert.deepEqual(scrollSides(0, 900, 640), { before: false, after: false })
  })

  it('shows the right side at the start of a strip that does not fit', () => {
    assert.deepEqual(scrollSides(0, 600, 900), { before: false, after: true })
  })

  it('shows both sides in the middle', () => {
    assert.deepEqual(scrollSides(120, 600, 900), { before: true, after: true })
  })

  it('shows the left side at the end', () => {
    assert.deepEqual(scrollSides(300, 600, 900), { before: true, after: false })
  })

  it('treats a pixel or two of slack as nothing more', () => {
    assert.deepEqual(scrollSides(0, 600, 601.5), { before: false, after: false })
    assert.deepEqual(scrollSides(1, 600, 600), { before: false, after: false })
    assert.deepEqual(scrollSides(299, 600, 900), { before: true, after: false })
  })

  it('never reads a negative scroll position (a right-to-left strip, a bounce) as "more before"', () => {
    assert.deepEqual(scrollSides(-30, 600, 900), { before: false, after: true })
  })
})
