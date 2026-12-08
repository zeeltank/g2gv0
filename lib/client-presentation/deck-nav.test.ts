import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { AtlasRuntime, AtlasSlide } from './atlas'
import { DECKS, type Deck } from './deck'
import { buildDeckNav, groupOfKey, parentRowOf, type NavGroup } from './deck-nav'
import { DECK_INFO } from './decks'
import { orderOf } from './navigation'

/**
 * The slide a scene shows, as the deck's scene registry says (components/domain/lms/client-presentation/scenes/index.ts, `scene.slides[0]`):
 * 's<n>' shows slide n, an atlas scene shows its plan number (201 and up), and the two merged scenes of ScholarClone's five-slide cut show
 * slides 2 ('short-2') and 5 ('short-3'). Mirrored here because the registry imports React scenes.
 */
function slideNumberOf(deckKey: string): (key: string) => number | null {
  const plan = new Map(DECK_INFO[deckKey].atlas.ATLAS_PLAN.map((a) => [a.key, a.n]))
  const merged: Record<string, number> = { 'short-2': 2, 'short-3': 5 }
  return (key) => plan.get(key) ?? merged[key] ?? (/^s\d+$/.test(key) ? Number(key.slice(1)) : null)
}

const navOf = (deckKey: string, mode: 'full' | 'short', numberOf = slideNumberOf(deckKey)): { order: readonly string[]; groups: NavGroup[] } => {
  const order = orderOf(mode, DECK_INFO[deckKey].orders)
  return { order, groups: buildDeckNav({ deck: DECKS[deckKey], order, slideNumberOf: numberOf, atlas: DECK_INFO[deckKey].atlas }) }
}
const rowsOf = (groups: NavGroup[]) => groups.flatMap((g) => g.rows)
const headlineOf = (deck: Deck, n: number) => deck.slides.find((s) => s.n === n)?.lines.find((l) => l.role === 'headline')?.text ?? ''

const CASES: [string, 'full' | 'short'][] = [['g2g', 'full'], ['scholarclone', 'full'], ['scholarclone', 'short']]

for (const [deckKey, mode] of CASES) {
  test(`${deckKey} ${mode}: every scene of the order is exactly one row, in order, with its position as index and a real label`, () => {
    const { order, groups } = navOf(deckKey, mode)
    const rows = rowsOf(groups)
    assert.deepEqual(rows.map((r) => r.key), [...order])
    rows.forEach((r, i) => assert.equal(r.index, i, r.key))
    for (const r of rows) {
      assert.ok(r.label.trim().length > 0, `${r.key} has an empty label`)
      assert.equal(r.label, r.label.trim(), `${r.key}: label has loose spaces`)
      assert.equal(r.label.includes(' · '), false, `${r.key}: label carries a counter: ${r.label}`)
      assert.ok(r.depth === 0 || r.depth === 1)
    }
    // group ids are unique, every group has rows, and a depth-1 row never opens a group
    assert.equal(new Set(groups.map((g) => g.id)).size, groups.length)
    for (const g of groups) { assert.ok(g.rows.length > 0, g.id); assert.equal(g.rows[0].depth, 0, g.id) }
  })
}

test('building the nav does not change the deck, the order or the atlas', () => {
  const info = DECK_INFO.g2g
  const before = JSON.stringify([DECKS.g2g, info.orders, info.atlas.ATLAS_PLAN])
  navOf('g2g', 'full'); navOf('g2g', 'short')
  assert.equal(JSON.stringify([DECKS.g2g, info.orders, info.atlas.ATLAS_PLAN]), before)
})

test('G2G full: story groups by section, one Products group of 15 rows (hub, 7 openers, 7 tours), the film is the sixth row', () => {
  const { order, groups } = navOf('g2g', 'full')
  const rows = rowsOf(groups)
  assert.deepEqual(groups.map((g) => g.label), ['Curiosity', 'Recognition', 'The answer', 'Products', 'Connected', 'In practice', 'Invitation'])
  assert.deepEqual(groups.map((g) => g.kind), ['story', 'story', 'story', 'products', 'story', 'story', 'story'])
  assert.deepEqual(groups.map((g) => g.rows.length), [2, 2, 3, 15, 1, 1, 1])
  // the first row is the first headline; a headline is used as written
  assert.equal(groups[0].rows[0].label, headlineOf(DECKS.g2g, 1))
  assert.equal(groups[0].rows[0].label, 'Which skills will your company need next year?')
  assert.equal(groups[0].id, 'story:Curiosity#0')
  // the film (s10) is played sixth and keeps its own headline
  assert.equal(rows[5].key, 's10')
  assert.equal(rows[5].index, 5)
  assert.equal(order.indexOf('s10'), 5)
  assert.equal(rows[5].label, headlineOf(DECKS.g2g, 10))
  // the products group
  const products = groups[3]
  assert.equal(products.id, 'products')
  assert.equal(products.label, 'Products')
  assert.equal(products.rows.length, 15)
  assert.deepEqual(products.rows[0], { key: 'a1', label: 'All products', index: 7, depth: 0 })
  const tours = products.rows.filter((r) => r.depth === 1)
  assert.equal(tours.length, 7)
  assert.ok(tours.every((r) => r.label === 'Tour'))
  const openers = products.rows.filter((r, i) => i > 0 && r.depth === 0)
  assert.equal(openers.length, 7)
  assert.deepEqual(openers.map((r) => r.label), DECK_INFO.g2g.atlas.ATLAS.products.filter((p) => p.subs.length).map((p) => p.product))
  // after the products the story goes on
  assert.deepEqual(groups.slice(4).map((g) => g.rows[0].key), ['s7', 's8', 's9'])
})

test('G2G first twelve rows (the labels a reader sees)', () => {
  const rows = rowsOf(navOf('g2g', 'full').groups).slice(0, 12)
  assert.deepEqual(rows.map((r) => r.key), ['s1', 's2', 's3', 's4', 's5', 's10', 's6', 'a1', 'a2', 'a3', 'a4', 'a5'])
  assert.deepEqual(rows.slice(0, 5).map((r) => r.label), [1, 2, 3, 4, 5].map((n) => headlineOf(DECKS.g2g, n)))
  assert.deepEqual(rows.slice(7).map((r) => [r.label, r.depth]), [['All products', 0], [DECK_INFO.g2g.atlas.ATLAS.products[0].product, 0], ['Tour', 1], [DECK_INFO.g2g.atlas.ATLAS.products[1].product, 0], ['Tour', 1]])
})

test('groupOfKey and parentRowOf: a tour belongs to its opener, an opener and the hub to themselves, unknown keys to nothing', () => {
  const { groups } = navOf('g2g', 'full')
  assert.equal(groupOfKey(groups, 's1')?.label, 'Curiosity')
  assert.equal(groupOfKey(groups, 's10')?.label, 'The answer')
  assert.equal(groupOfKey(groups, 's9')?.label, 'Invitation')
  assert.equal(groupOfKey(groups, 'nope'), undefined)
  const products = groupOfKey(groups, 'a3')
  assert.equal(products?.kind, 'products')
  assert.equal(groupOfKey(groups, 'a15'), products)
  assert.ok(products)
  const tour = products.rows.find((r) => r.key === 'a3')
  assert.equal(tour?.depth, 1)
  assert.equal(parentRowOf(products, 'a3')?.key, 'a2')
  assert.equal(parentRowOf(products, 'a15')?.key, 'a14')
  assert.equal(parentRowOf(products, 'a2')?.key, 'a2')
  assert.equal(parentRowOf(products, 'a1')?.key, 'a1')
  assert.equal(parentRowOf(products, 's1'), undefined)
  // every depth-1 row has an opener before it in its own group
  for (const r of products.rows.filter((x) => x.depth === 1)) assert.equal(parentRowOf(products, r.key)?.index, r.index - 1)
})

test('ScholarClone full: the film and the atlas are placed where the order puts them', () => {
  const { groups } = navOf('scholarclone', 'full')
  const rows = rowsOf(groups)
  assert.equal(rows.length, orderOf('full', DECK_INFO.scholarclone.orders).length)
  const products = groups.filter((g) => g.kind === 'products')
  assert.equal(products.length, 1)
  assert.equal(products[0].rows.length, DECK_INFO.scholarclone.atlas.ATLAS_KEYS.length)
  assert.equal(products[0].rows[0].label, 'All products')
  assert.equal(rows.find((r) => r.key === 's17')?.label, headlineOf(DECKS.scholarclone, 17))
})

test('a scene whose slide is unknown is labelled with its key and joins the group before it (ScholarClone short cut without slide numbers)', () => {
  const { groups } = navOf('scholarclone', 'short', (key) => (key.startsWith('short-') ? null : slideNumberOf('scholarclone')(key)))
  const rows = rowsOf(groups)
  assert.deepEqual(rows.map((r) => r.key), ['s1', 'short-2', 'short-3', 's14', 's15'])
  assert.equal(rows[1].label, 'short-2')
  assert.equal(rows[2].label, 'short-3')
  assert.equal(groupOfKey(groups, 'short-2'), groups[0])   // s1 is "Curiosity"; the unknown scenes stay in it
  // with the real slide numbers the two merged scenes are named by their first slide
  const real = rowsOf(navOf('scholarclone', 'short').groups)
  assert.equal(real[1].label, headlineOf(DECKS.scholarclone, 2))
  assert.equal(real[2].label, headlineOf(DECKS.scholarclone, 5))
})

test('synthetic data: no headline gives a humanised id, an empty section gives no heading, a product without opener is headed by its name, and a split Products group keeps unique ids', () => {
  const slide = (n: number, id: string, section: string, lines: { role: string; text: string }[]) => ({ n, id, section, lines: lines.map((l) => ({ ...l, kind: 'concept' })), say: '', ask: '', transition: '', limits: [], slots: [] })
  const deck = { product: 'x', title: 'x', slides: [slide(1, 'hidden-gap', 'Alpha', [{ role: 'support', text: 'no headline here' }]), slide(2, 'two', 'Alpha', [{ role: 'headline', text: '  Two\n lines  ' }]), slide(3, 'three', '', [{ role: 'headline', text: 'Three' }])], short: [], scenarios: [], assets: {} } as unknown as Deck
  const at = (key: string, n: number, kind: AtlasSlide['kind'], family?: string): AtlasSlide => ({ key, n, slug: key, kind, theme: 'ink', title: family ? `Title ${family}` : 'Choose a product', kicker: '', ghost: kind === 'subs' ? '1/2' : '', family, beats: 0 })
  const plan = [at('a1', 201, 'hub'), at('a2', 202, 'tour', 'p'), at('a3', 203, 'subs', 'p'), at('a4', 204, 'opener', 'q'), at('a5', 205, 'glance', 'q'), at('a6', 206, 'gallery', 'q')]
  const atlas = { ATLAS_PLAN: plan, productOf: (f: string) => (f === 'p' ? { product: 'Product P' } : f === 'q' ? { product: 'Product Q' } : undefined) } as unknown as AtlasRuntime
  const groups = buildDeckNav({ deck, order: ['s1', 's2', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 's3', 'a1', 'a2'], slideNumberOf: (k) => (/^s\d$/.test(k) ? Number(k[1]) : null), atlas })
  assert.deepEqual(groups.map((g) => [g.id, g.label, g.kind]), [['story:Alpha#0', 'Alpha', 'story'], ['products', 'Products', 'products'], ['story:#8', null, 'story'], ['products#9', 'Products', 'products']])
  assert.deepEqual(groups[0].rows.map((r) => r.label), ['Hidden gap', 'Two lines'])
  assert.deepEqual(groups[1].rows.map((r) => [r.label, r.depth]), [['All products', 0], ['Product P', 0], ['Sub-modules', 1], ['Product Q', 0], ['At a glance', 1], ['Screens', 1]])
  assert.deepEqual(groups[3].rows.map((r) => [r.label, r.depth]), [['All products', 0], ['Product P', 0]])
  assert.equal(groups[2].rows[0].label, 'Three')
  assert.deepEqual(rowsOf(groups).map((r) => r.index), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(parentRowOf(groups[1], 'a3')?.key, 'a2')
  assert.equal(parentRowOf(groups[1], 'a6')?.key, 'a4')
})
