import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { ringGeometry } from './progress-ring'

/**
 * THE THREE NUMBERS ON THE PLAN WORKSPACE THAT USED TO LIE (UI-1, 7 Dec 2026; owner decisions 4 and 5).
 *
 *   - The "Plans in progress" ring was drawn with a dash of 289 on a circle whose circumference is 161.9, so 50 percent drew 89 percent of the ring and 56 percent a full one.
 *   - Four of the five cards drew a green up-arrow whatever the delta (`delta >= 0`), beside the words "no change vs last month".
 * The geometry is pure (lib/competency/progress-ring.ts); the rendered cases read the circle's own radius and dash from the page, so a number typed into the component would fail them.
 */

afterEach(disposeAll)

const EDGES = [0, 1, 50, 99, 100]

describe('the ring geometry', () => {
  it('draws exactly the percent of the circumference it is given, at the edge values', () => {
    for (const percent of EDGES) {
      const g = ringGeometry(percent)
      assert.ok(Math.abs(g.circumference - 2 * Math.PI * g.radius) < 1e-9, 'circumference is 2 pi r of its own radius')
      assert.ok(Math.abs((g.circumference - g.offset) / g.circumference - percent / 100) < 1e-9, `${percent} percent`)
    }
    assert.equal(ringGeometry(0).offset, ringGeometry(0).circumference, 'nothing is drawn at 0')
    assert.equal(ringGeometry(100).offset, 0, 'a full ring is drawn only at 100')
  })

  it('takes the radius from the size, never from a fixed number', () => {
    for (const size of [40, 56, 72]) {
      const g = ringGeometry(50, size, 4)
      assert.equal(g.radius, (size - 4) / 2)
      assert.ok(Math.abs((g.circumference - g.offset) - g.circumference / 2) < 1e-9, `size ${size}`)
    }
  })

  it('clamps what is not a percentage', () => {
    assert.equal(ringGeometry(150).offset, 0)
    assert.equal(ringGeometry(-5).offset, ringGeometry(-5).circumference)
    assert.equal(ringGeometry(Number.NaN).offset, ringGeometry(0).circumference)
    assert.equal(ringGeometry(undefined as unknown as number).offset, ringGeometry(0).circumference)
  })
})

async function mountRing(percent: number) {
  const k = await kit()
  const { ProgressRing } = await import('../../components/domain/competency/plan-kpi')
  await k.render(k.h(ProgressRing, { percent }))
  const circles = k.all('svg circle')
  return { k, track: circles[0], arc: circles[1], text: k.one('[data-testid="ring"]')?.textContent ?? '' }
}

describe('the ring on the page', () => {
  it('draws, from its own radius, the part of the ring it says', async () => {
    for (const percent of EDGES) {
      const { arc, k } = await mountRing(percent)
      const r = Number(arc.getAttribute('r'))
      const circumference = 2 * Math.PI * r
      const dash = Number(arc.getAttribute('stroke-dasharray'))
      const offset = Number(arc.getAttribute('stroke-dashoffset'))
      assert.ok(Math.abs(dash - circumference) < 0.01, `${percent}: the dash is one circumference of the drawn circle`)
      assert.ok(Math.abs((dash - offset) / circumference - percent / 100) < 0.001, `${percent}: draws ${percent} percent`)
      await k.unmount()
    }
  })

  it('says the number, and names the picture for a screen reader', async () => {
    const { k, text } = await mountRing(50)
    assert.equal(text.trim(), '50%')
    assert.equal(k.one('[data-testid="ring"]')?.getAttribute('role'), 'img')
    assert.match(k.one('[data-testid="ring"]')?.getAttribute('aria-label') ?? '', /50 percent/)
  })
})

async function mountTrend(delta: number | null | undefined, better?: 'up' | 'down' | 'none') {
  const k = await kit()
  const { TrendNote } = await import('../../components/domain/competency/plan-kpi')
  await k.render(k.h(TrendNote, { delta: delta as number, ...(better ? { better } : {}) }))
  const note = k.one('[data-testid="trend"]')!
  return { k, note, icon: note.querySelector('svg'), text: (note.textContent ?? '').replace(/\s+/g, ' ').trim() }
}

describe('the trend beside a number', () => {
  it('shows no arrow and says so when nothing changed (the green arrow beside "no change")', async () => {
    for (const delta of [0, null, undefined, Number.NaN]) {
      const { note, icon, text } = await mountTrend(delta)
      assert.equal(icon, null, `delta ${String(delta)}: no arrow`)
      assert.equal(note.getAttribute('data-trend'), 'flat')
      assert.match(text, /no change vs last month/i)
      assert.ok(!/text-success|text-destructive/.test(note.innerHTML), 'and no colour that means something')
      await disposeAll()
    }
  })

  it('shows an up arrow and the signed number when it went up, a down arrow when it went down', async () => {
    const up = await mountTrend(3)
    assert.equal(up.note.getAttribute('data-trend'), 'up')
    assert.ok(up.icon, 'an arrow')
    assert.match(up.text, /\+3 vs last month/)
    await disposeAll()
    const down = await mountTrend(-2)
    assert.equal(down.note.getAttribute('data-trend'), 'down')
    assert.ok(down.icon, 'an arrow')
    assert.match(down.text, /[-−]2 vs last month/)
  })

  it('colours the arrow by what the change means, not by its direction', async () => {
    const goodUp = await mountTrend(3, 'up')
    assert.ok(goodUp.icon?.getAttribute('class')?.includes('text-success'), 'more is better: an increase is green')
    await disposeAll()
    const badDown = await mountTrend(-2, 'up')
    assert.ok(badDown.icon?.getAttribute('class')?.includes('text-destructive'), 'more is better: a decrease is red')
    await disposeAll()
    const fewerIsBetter = await mountTrend(3, 'down')
    assert.ok(fewerIsBetter.icon?.getAttribute('class')?.includes('text-destructive'), 'fewer is better: an increase is red')
    await disposeAll()
    const neutral = await mountTrend(3, 'none')
    assert.ok(neutral.icon, 'still an arrow')
    assert.ok(!/text-success|text-destructive/.test(neutral.icon?.getAttribute('class') ?? ''), 'a count that is neither good nor bad stays neutral')
  })
})

describe('the stat card', () => {
  it('puts the number, its label and the trend together, and no arrow beside a flat number', async () => {
    const k = await kit()
    const { KpiCard } = await import('../../components/domain/competency/plan-kpi')
    await k.render(k.h(KpiCard, { label: 'Plans completed', value: 12, delta: 0, loading: false, better: 'up' }))
    assert.match(k.bodyText(), /Plans completed/)
    assert.match(k.bodyText(), /12/)
    assert.equal(k.all('svg').length, 0, 'a flat number has no arrow anywhere on the card')
    await k.render(k.h(KpiCard, { label: 'Plans completed', value: 12, delta: 2, loading: false, better: 'up' }))
    assert.equal(k.all('svg').length, 1, 'one arrow, not two (the corner icon and the label used to both draw one)')
  })
})
