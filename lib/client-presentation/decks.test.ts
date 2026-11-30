import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DECKS, DECK_KEYS } from './deck'
import { DECK_INFO, G2G_ORDERS, deckLimits } from './decks'
import { CLIENT_PRESENTATION_KEYS, clientPresentationLinkOf } from './link'
import { goto, initial, keyAt, next, prev, progress, setMode } from './navigation'
import { TOUR_ILLUSTRATIONS } from './tour'
import { PRESENTER_DECKS } from './presenter-deck'
import { deckStart } from './start'

const beats = () => 0

test('both decks are registered everywhere a deck key is checked', () => {
  assert.deepEqual([...DECK_KEYS].sort(), ['g2g', 'scholarclone'])
  assert.deepEqual([...CLIENT_PRESENTATION_KEYS].sort(), ['g2g', 'scholarclone'])
  assert.deepEqual(Object.keys(DECK_INFO).sort(), ['g2g', 'scholarclone'])
  assert.deepEqual(Object.keys(PRESENTER_DECKS).sort(), ['g2g', 'scholarclone'])
  assert.deepEqual(clientPresentationLinkOf('/module/lms/learning/client-presentation/g2g'), { key: 'g2g', mode: 'full' })
})

test('the G2G order has no repeated scene, the five-slide version is part of the full one, and the end scene is the last', () => {
  const full = G2G_ORDERS.full
  assert.equal(new Set(full).size, full.length)
  for (const k of G2G_ORDERS.short) assert.ok(full.includes(k), k)
  assert.equal(G2G_ORDERS.short.length, 5)
  assert.equal(full[full.length - 1], DECK_INFO.g2g.endKey)
  assert.equal(G2G_ORDERS.short[G2G_ORDERS.short.length - 1], DECK_INFO.g2g.endKey)
  // story slides s1..s10 are each in the full order (the film, s10, is played sixth and is not in the short version); the atlas slides sit between s6 and s7
  assert.equal(full.indexOf('s10'), 5)
  assert.equal(G2G_ORDERS.short.includes('s10'), false)
  for (let n = 1; n <= DECK_INFO.g2g.story; n++) assert.ok(full.includes(`s${n}`), `s${n}`)
  assert.equal(full.indexOf('s7') - full.indexOf('s6') - 1, DECK_INFO.g2g.atlas.ATLAS_KEYS.length)
})

test('navigation uses the deck\'s own order: a G2G state walks only G2G scenes and counts its own length', () => {
  const orders = DECK_INFO.g2g.orders
  let s = initial('full', undefined, orders)
  assert.equal(keyAt(s), 's1')
  const seen = [keyAt(s)]
  for (let i = 0; i < 80 && keyAt(s) !== DECK_INFO.g2g.endKey; i++) { s = next(s, beats); seen.push(keyAt(s)) }
  assert.deepEqual(seen, [...orders.full])
  assert.equal(progress(s, beats), 1)
  s = prev(s, beats)
  assert.equal(keyAt(s), orders.full[orders.full.length - 2])
  const short = setMode(goto(initial('full', undefined, orders), 's4', beats), 'short')
  assert.equal(keyAt(short), 's4')
  assert.deepEqual(short.orders, orders)
  // a ScholarClone state carries no orders of its own, as before
  assert.equal('orders' in initial('full'), false)
})

test('the start address names slides of the right deck only', () => {
  const q = (slide: string) => ({ get: (k: string) => (k === 'slide' ? slide : null) })
  const g = deckLimits('g2g'); const sc = deckLimits('scholarclone')
  assert.equal(deckStart(q('9'), g).initialSlide, 9)
  assert.equal(deckStart(q('10'), g).initialSlide, 10)
  assert.equal(deckStart(q('11'), g).initialSlide, undefined)
  assert.equal(deckStart(q('12'), sc).initialSlide, 12)
  assert.equal(deckStart(q('201'), g).initialSlide, g.atlas > 0 ? 201 : undefined)
})

test('the G2G deck: story slides, the five-slide version, and no presenter notes in the public copy', () => {
  const pub = DECKS.g2g; const full = PRESENTER_DECKS.g2g
  assert.equal(pub.slides.filter((s) => s.n < 200).length, 10)
  assert.equal(pub.short.length, 5)
  for (const s of pub.slides.filter((x) => x.n < 200)) assert.deepEqual([s.say, s.ask, s.transition, s.limits, s.slots], ['', '', '', [], []], `slide ${s.n}`)   // the atlas slides (201 and up) carry a plain navigation line, as in ScholarClone's deck
  const notes = full.slides.filter((s) => s.n < 200).flatMap((s) => [s.say, s.ask, s.transition, ...s.limits]).filter((t) => t.trim().length > 12)
  assert.ok(notes.length >= 20, 'the control: the presenter deck really holds notes')
  const text = JSON.stringify(pub)
  for (const n of notes) assert.equal(text.includes(n), false, `public G2G deck contains: ${n.slice(0, 60)}`)
})

test('screenshots live on the Features step of a tour and nowhere else: the G2G deck has only a hub, openers and tours (no spotlight, glance or gallery slide that would show screens)', () => {
  const kinds = new Set(DECK_INFO.g2g.atlas.ATLAS_PLAN.map((s) => s.kind))
  assert.deepEqual([...kinds].sort(), ['hub', 'opener', 'tour'])
  // every family has a tour, so none falls back to the older spotlight / gallery slides
  for (const p of DECK_INFO.g2g.atlas.ATLAS.products) assert.ok(p.tour, `${p.key} has no tour`)
})

test('a drawn dashboard stands in for a screenshot, never beside one, and is always a known kind (G2G Features cards)', () => {
  const known = new Set(TOUR_ILLUSTRATIONS)
  let drawn = 0
  for (const p of DECK_INFO.g2g.atlas.ATLAS.products) {
    for (const g of p.tour?.features.groups ?? []) {
      for (const s of g.subs) {
        if (!s.illustration) continue
        drawn++
        assert.ok(known.has(s.illustration), `${s.id}: unknown illustration ${s.illustration}`)
        assert.equal(s.shot, null, `${s.id} has both a screenshot and a drawn picture`)
      }
    }
  }
  // the dashboards and screens whose live pages cannot be shown: task dashboard, Intelligence, three Agentic AI screens, Talent dashboard, Recruitment, My Capability, My Learning, My Assessment, Workflows
  assert.equal(drawn, 11)
})
