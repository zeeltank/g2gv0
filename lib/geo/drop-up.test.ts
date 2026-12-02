import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldWantsDropUp, wantsDropUp } from './drop-up'

// The owner's screen: the State box sat low on a 906px-high screen, so its list ran off the bottom and the page had to be scrolled.
test('a list opens upward only when there is too little room below and more room above', () => {
  assert.equal(wantsDropUp({ top: 600, bottom: 640 }, 906), true, 'low on the screen: 266px below, 600px above')
  assert.equal(wantsDropUp({ top: 200, bottom: 240 }, 906), false, 'high on the screen: plenty of room below')
  assert.equal(wantsDropUp({ top: 100, bottom: 140 }, 300), false, 'no room anywhere: 160px below beats 100px above, so it stays below')
  assert.equal(wantsDropUp({ top: 500, bottom: 540 }, 800), true, '260px below, 500px above')
  assert.equal(wantsDropUp({ top: 340, bottom: 380 }, 700), false, '320px below is enough room')
  assert.equal(wantsDropUp({ top: 300, bottom: 340 }, 600), true, '260px below and 300px above: the larger side wins')
  assert.equal(wantsDropUp({ top: 200, bottom: 240 }, 480), false, '240px below and 200px above: below is the larger side, so it stays below')
})

test('without an element or a window nothing is asked of the layout', () => {
  assert.equal(fieldWantsDropUp(null), false)
  assert.equal(fieldWantsDropUp(undefined), false)
})
