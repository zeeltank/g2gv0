import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { leaveTypeOf, stripFromPoints, stripModel, type StripModel } from './preview-model'
import { previewFor, rulesFixture } from './fake-client'

/**
 * The year strip in a fake browser. It is the one picture on these screens, so what it promises is tested: every fill has a second cue besides its colour (solid, hatched,
 * dashed), the day something arrives is a mark and a number, a screen reader gets the same facts as words and as a table, and nothing in it is a gradient or a glow.
 */

async function draw(model: StripModel | null, props: Record<string, unknown> = {}) {
  const k = await kit()
  const { YearStrip } = await import('../../components/domain/master-setup/year-strip')
  await k.render(k.h('div', { 'data-test-root': true }, k.h(YearStrip, { model, today: '2026-12-21', ...props })))
  await k.tick(5)

  return { k, root: k.one('[data-test-root]') as HTMLElement }
}

const modelFor = (over: Record<string, unknown> = {}) => {
  const result = previewFor({ payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture(over) } } })

  return stripModel(leaveTypeOfOrThrow(result), result.person.as_of)
}

function leaveTypeOfOrThrow(result: ReturnType<typeof previewFor>) {
  const type = leaveTypeOf(result, '12')
  assert.ok(type)
  return type
}

describe('the year strip', () => {
  afterEach(disposeAll)

  it('draws a column for each month, and says the same facts as words under the picture', async () => {
    const { root } = await draw(modelFor())
    assert.equal(root.querySelectorAll('g[data-month]').length, 12)
    assert.equal(textOf(root.querySelector('figcaption')), 'Balance today 17 days. 4 days used. 21 days arrive on 1 Apr 2027. 5 days carry over. 3 days expire.')
    const svg = root.querySelector('svg[role="img"]')!
    const labelled = svg.getAttribute('aria-labelledby')!.split(' ').map((id) => textOf(root.querySelector(`[id="${id}"]`)))
    assert.equal(labelled[0], 'Balance through the year')
    assert.match(labelled[1], /Balance today 17 days/, 'the description is the same sentence')
  })

  it('has a text equivalent: a table with the balance of every month', async () => {
    const { root } = await draw(modelFor())
    const table = root.querySelector('table')!
    assert.equal(table.className.includes('sr-only'), true)
    assert.equal(textOf(table.querySelector('caption')), 'Balance at the end of each month')
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((row) => textOf(row))
    assert.equal(rows.length, 12)
    assert.equal(rows[0], 'Apr 1.75')
    assert.equal(rows[11], 'Mar 21')
  })

  it('never leaves a meaning to colour alone: solid is the balance, hatched what carries over, dashed what is used', async () => {
    const { root } = await draw(modelFor())
    const balance = root.querySelector('g[data-month="2026-04"] rect')!
    assert.equal(balance.getAttribute('fill'), null, 'a solid bar takes the accent from a class, not a hatch')
    assert.match(balance.getAttribute('class')!, /fill-primary/)

    const carry = root.querySelector('rect[data-carry]')!
    const pattern = /url\(#(.+)\)/.exec(carry.getAttribute('fill')!)![1]
    assert.ok(root.querySelector(`pattern[id="${pattern}"]`), 'the hatch it points at exists')

    const today = root.querySelector('g[data-month="2026-12"]')!
    const dashed = Array.from(today.querySelectorAll('rect')).filter((rect) => rect.getAttribute('stroke-dasharray'))
    assert.equal(dashed.length, 1, 'the used days sit on today’s bar as a dashed outline')
    assert.ok(today.querySelector('rect[class*="stroke-foreground"]'), 'and a ring marks the month we are in')
    assert.match(textOf(today), /Today/, 'with the word')

    const legend = Array.from(root.querySelectorAll('ul li')).map(textOf)
    assert.deepEqual(legend, ['Balance', 'Carried over', 'Used'])
    assert.equal(root.querySelectorAll('ul li svg').length, 3, 'each legend entry draws its own fill')
  })

  it('marks the day the next days arrive with a triangle and the number, at the start of the next year when it is not in the twelve months', async () => {
    const { root } = await draw(modelFor())
    const next = root.querySelector('g[data-next-year]')!
    assert.ok(next.querySelector('polygon'), 'a mark')
    assert.match(textOf(next), /\+21/, 'and the days that arrive')
  })

  it('marks it above the month itself when the grant falls inside the months drawn', async () => {
    const model = modelFor()
    const inside: StripModel = { ...model, grantAfter: false, bars: model.bars.map((bar) => (bar.month === '2027-01' ? { ...bar, grant: true } : bar)), carry: 0 }
    const { root } = await draw(inside)
    const column = root.querySelector('g[data-month="2027-01"]')!
    assert.ok(column.querySelector('polygon'))
    assert.match(textOf(column), /\+21/)
    assert.ok(root.querySelector('g[data-next-year]') === null)
  })

  it('leaves out the legend entries it does not draw', async () => {
    const model = { ...modelFor(), carry: 0, used: 0, grantAfter: false }
    const { root } = await draw(model)
    assert.deepEqual(Array.from(root.querySelectorAll('ul li')).map(textOf), ['Balance'])
    assert.ok(root.querySelector('rect[data-carry]') === null)
  })

  it('is a quiet picture: no gradient, no filter, no glow, no animation, only the product’s own tokens', async () => {
    const { root } = await draw(modelFor())
    assert.equal(root.querySelectorAll('linearGradient, radialGradient, filter, animate, animateTransform, style').length, 0)
    const classes = Array.from(root.querySelectorAll('svg *')).map((element) => element.getAttribute('class') ?? '').join(' ')
    assert.doesNotMatch(classes, /shadow|blur|pulse|ping|gradient/)
    for (const element of Array.from(root.querySelectorAll('svg [fill], svg [stroke]'))) {
      assert.doesNotMatch(`${element.getAttribute('fill') ?? ''} ${element.getAttribute('stroke') ?? ''}`, /(^|\s)#[0-9a-fA-F]{3,8}\b|rgb|hsl/, 'no colour of its own')
    }
  })

  it('draws the small one for a history entry without the legend and the sentence, and the tiny one for a list row as the picture alone', async () => {
    const small = await draw(modelFor(), { size: 'small', label: 'Before' })
    assert.ok(small.root.querySelector('ul') === null)
    assert.ok(small.root.querySelector('figcaption') === null)
    assert.equal(textOf(small.root.querySelector('svg title')), 'Before')
    assert.ok(small.root.querySelector('table'), 'the table stays for a screen reader')
    await disposeAll()

    const tiny = await draw(stripFromPoints([{ month: '2026-04', balance: 2 }, { month: '2026-05', balance: 4 }]), { size: 'tiny', label: 'Balance through the year for Leave policy' })
    assert.equal(tiny.root.querySelectorAll('rect').length, 2)
    assert.equal(tiny.root.querySelectorAll('text').length, 0, 'no words inside a tiny picture')
    assert.equal(tiny.root.querySelector('svg')!.getAttribute('aria-label'), 'Balance through the year for Leave policy')
  })

  it('says so in words when there is nothing to draw, and draws nothing for a tiny one', async () => {
    const none = await draw(null)
    assert.equal(textOf(none.root), 'No balance to show yet')
    await disposeAll()
    const tiny = await draw(null, { size: 'tiny' })
    assert.ok(tiny.root.querySelector('svg') === null)
  })

  it('gives each strip its own hatch, so two on one page do not share an id', async () => {
    const k = await kit()
    const { YearStrip } = await import('../../components/domain/master-setup/year-strip')
    await k.render(k.h('div', { 'data-test-root': true }, k.h(YearStrip, { model: modelFor(), today: '2026-12-21' }), k.h(YearStrip, { model: modelFor(), today: '2026-12-21' })))
    await k.tick(5)
    const ids = Array.from(k.all('pattern')).map((pattern) => pattern.getAttribute('id'))
    assert.equal(ids.length, 2)
    assert.notEqual(ids[0], ids[1])
    assert.ok(!ids.some((id) => (id ?? '').includes(':')), 'no colon, which a url() reference cannot take everywhere')
  })
})
