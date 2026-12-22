import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { absent } from './gantt-test-kit'

/**
 * The Expand toggle of a timeline and the room the page gives it, in the repo's fake browser. The fake has no layout, so a box's size is whatever the test says it is (a stub on the element), and what
 * is proved is the behaviour that does not need pixels: the chart is MOVED between the page and the cover and not drawn twice (the same node, with its React state), what goes with the move (focus on
 * the button, the chart's scroll offsets, the page behind made inert, the body not scrolling, Escape) and the arithmetic of "all the height that is left". Where it actually looks right at 1440 x 900 and
 * at 390 px is not something this file can say.
 */

afterEach(disposeAll)

type Box = { top: number; left: number; width: number; height: number }

/** A page the way the shell draws one: a scroller (`main[data-page-context-root]`) with a padded box inside it, the frame in that box. */
async function page(options: { box?: Box; fill?: boolean } = {}) {
  const k = await kit()
  const { ExpandFrame, ExpandButton } = await import('../../components/domain/gantt/expand-frame')
  const { useState } = k.React
  const writes: Array<[string, number]> = []

  // The thing inside the frame: it has state of its own, a scroller that remembers what it was told, and a section a drag would mark.
  function Chart({ api }: { api: { expanded: boolean; toggle: () => void; attachButton: unknown } }) {
    const [count, setCount] = useState(0)
    return k.h('section', { 'data-gantt': '', 'data-mounted': 'chart' },
      k.h(ExpandButton, { api }),
      k.h('button', { id: 'count', type: 'button', onClick: () => setCount((value) => value + 1) }, `count ${count}`),
      k.h('div', { 'data-gantt-scroller': '', id: 'scroller' }),
    )
  }
  const tree = () => k.h('main', { 'data-page-context-root': '', id: 'main' },
    k.h('div', { id: 'padded', style: { paddingBottom: '24px' } },
      k.h(ExpandFrame, { fill: options.fill ?? true }, (api: never) => k.h(Chart, { api }))))
  await k.render(tree())
  await k.tick(5)

  const main = k.one('#main') as HTMLElement
  const box = options.box ?? { top: 48, left: 260, width: 1180, height: 852 }
  main.getBoundingClientRect = () => ({ ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON() {} }) as DOMRect
  Object.defineProperty(main, 'clientHeight', { value: box.height, configurable: true })
  Object.defineProperty(main, 'clientWidth', { value: box.width, configurable: true })
  // The chart's scroller remembers what it is told and reports every write, as the browser would reset it when the node moves.
  const scroller = k.one('#scroller') as HTMLElement
  let left = 120
  let top = 40
  Object.defineProperty(scroller, 'scrollLeft', { get: () => left, set: (value: number) => { writes.push(['left', value]); left = value }, configurable: true })
  Object.defineProperty(scroller, 'scrollTop', { get: () => top, set: (value: number) => { writes.push(['top', value]); top = value }, configurable: true })

  // The person has scrolled the chart: it says so with a scroll event, which does not bubble.
  await k.act(async () => { scroller.dispatchEvent(new k.w.Event('scroll')) })

  const button = () => k.withText('Expand') as HTMLButtonElement
  const section = () => k.one('[data-mounted="chart"]') as HTMLElement
  const cover = () => k.one('[data-gantt-cover]')
  return { k, main, scroller, writes, button, section, cover, resetScroll: () => { left = 0; top = 0 } }
}

describe('Expand', () => {
  it('starts in the page: a button that says Expand and is not pressed, the chart in its slot, no cover, the page free', async () => {
    const p = await page()
    assert.equal(p.button().getAttribute('aria-pressed'), 'false')
    assert.ok(p.section().closest('#padded'), 'the chart is in the page')
    absent(p.cover())
    assert.equal(p.main.hasAttribute('inert'), false)
    assert.notEqual(p.k.w.document.body.style.overflow, 'hidden')
  })

  it('moves the SAME chart into a cover over the content area: its state is kept, the button is pressed, the page behind is inert and the body does not scroll', async () => {
    const p = await page()
    await p.k.click(p.k.one('#count')!)
    await p.k.click(p.k.one('#count')!)
    assert.equal(p.k.one('#count')?.textContent, 'count 2')
    const before = p.section()
    await p.k.click(p.button())
    await p.k.tick(5)
    const cover = p.cover()
    assert.ok(cover, 'the cover is there')
    assert.equal(cover.getAttribute('role'), 'region')
    assert.equal(cover.getAttribute('aria-label'), 'Timeline, expanded')
    assert.ok(cover.contains(p.section()), 'the chart is in the cover')
    assert.ok(p.section() === before, 'the very same node: moved, not drawn a second time')
    assert.equal(p.k.one('#count')?.textContent, 'count 2', 'what the chart was holding is still held')
    assert.equal(p.k.all('[data-mounted="chart"]').length, 1, 'one chart')
    assert.equal(p.button().getAttribute('aria-pressed'), 'true')
    assert.equal(p.main.hasAttribute('inert'), true, 'the page behind is out of reach')
    assert.equal(p.k.w.document.body.style.overflow, 'hidden')
    assert.equal(p.k.w.document.activeElement, p.button(), 'focus is on the button after the move')
  })

  it('covers exactly the content area: the box of the shell\'s scroller, whatever the header, the banners and the sidebar make it', async () => {
    const p = await page({ box: { top: 112, left: 72, width: 900, height: 640 } })
    await p.k.click(p.button())
    await p.k.tick(5)
    const style = (p.cover() as HTMLElement).style
    assert.deepEqual([style.top, style.left, style.width, style.height], ['112px', '72px', '900px', '640px'])
    assert.match(p.cover()!.className, /\bfixed\b/)
    assert.match(p.cover()!.className, /\bz-40\b/, 'under the popovers and the task panel, which are z-50')
  })

  it('puts the chart\'s scroll offsets back after the move, because the browser forgets them', async () => {
    const p = await page()
    await p.k.click(p.button())
    await p.k.tick(5)
    assert.deepEqual(p.writes, [['left', 120], ['top', 40]])
  })

  it('goes back with the same button: the chart returns to the page, the page is free again, the body scrolls, focus is on the button', async () => {
    const p = await page()
    await p.k.click(p.button())
    await p.k.tick(5)
    await p.k.click(p.button())
    await p.k.tick(5)
    absent(p.cover())
    assert.ok(p.section().closest('#padded'))
    assert.equal(p.button().getAttribute('aria-pressed'), 'false')
    assert.equal(p.main.hasAttribute('inert'), false)
    assert.notEqual(p.k.w.document.body.style.overflow, 'hidden')
    assert.equal(p.k.w.document.activeElement, p.button())
  })

  it('goes back with Escape, from anywhere in the page', async () => {
    const p = await page()
    await p.k.click(p.button())
    await p.k.tick(5)
    await p.k.press('Escape', p.k.w.document.body)
    await p.k.tick(5)
    absent(p.cover())
    assert.ok(p.section().closest('#padded'))
    assert.equal(p.k.w.document.activeElement, p.button())
  })

  it('leaves Escape alone when a popover or a dialog already took it, or a drag is under way: both ask for it first', async () => {
    const p = await page()
    await p.k.click(p.button())
    await p.k.tick(5)
    const taken = (event: Event) => event.preventDefault()
    p.k.w.document.addEventListener('keydown', taken, true)
    await p.k.press('Escape', p.k.w.document.body)
    p.k.w.document.removeEventListener('keydown', taken, true)
    assert.ok(p.cover(), 'a popover took the key: still expanded')
    p.section().setAttribute('data-dragging', 'true')
    await p.k.press('Escape', p.k.w.document.body)
    assert.ok(p.cover(), 'a drag is under way: still expanded')
    p.section().setAttribute('data-dragging', 'false')
    await p.k.press('Escape', p.k.w.document.body)
    await p.k.tick(5)
    absent(p.cover())
  })

  it('cleans up after itself when the page goes away while expanded: no cover left in the body, the body scrolls, the page is not inert', async () => {
    const p = await page()
    await p.k.click(p.button())
    await p.k.tick(5)
    await p.k.unmount()
    absent(p.cover())
    assert.notEqual(p.k.w.document.body.style.overflow, 'hidden')
    assert.equal(p.k.all('[data-mounted="chart"]').length, 0)
  })

  it('covers the whole window when there is no shell around it to ask', async () => {
    const k = await kit()
    const { ExpandFrame, ExpandButton } = await import('../../components/domain/gantt/expand-frame')
    await k.render(k.h(ExpandFrame, { fill: false }, (api: never) => k.h('section', { 'data-mounted': 'bare' }, k.h(ExpandButton, { api }))))
    await k.tick(5)
    await k.click(k.withText('Expand')!)
    await k.tick(5)
    const cover = k.one('[data-gantt-cover]') as HTMLElement
    assert.ok(cover.contains(k.one('[data-mounted="bare"]')))
    assert.match(cover.style.inset, /^0(px)?$/)
  })
})

describe('the room a timeline gets', () => {
  it('is what the shell\'s scroller shows, less where the block starts and the padding left under it', async () => {
    const { roomLeft, fillHeightFor } = await import('../../components/domain/gantt/content-area')
    assert.equal(roomLeft({ visible: 852, offset: 60, below: 24 }), 768)
    assert.equal(roomLeft({ visible: 852.9, offset: 60.4, below: 24 }), 768, 'whole pixels, never more than there is')
    assert.equal(roomLeft({ visible: 100, offset: 90, below: 24 }), null, 'no room is no answer, so the CSS height stays')
    assert.equal(roomLeft({ visible: Number.NaN, offset: 0, below: 0 }), null)

    const p = await page({ box: { top: 48, left: 0, width: 1440, height: 852 } })
    const padded = p.k.one('#padded') as HTMLElement
    // The block sits under a 24 px page padding, 36 px of breadcrumb and the rest of the shell's top: 108 px from the top of the screen, 60 inside the scroller.
    const block = p.k.w.document.createElement('div')
    padded.appendChild(block)
    block.getBoundingClientRect = () => ({ top: 108, left: 0, width: 100, height: 10, x: 0, y: 108, right: 100, bottom: 118, toJSON() {} }) as DOMRect
    assert.equal(fillHeightFor(block), 852 - 60 - 24)
    // The page is scrolled 20 px: the block is 20 px higher on the screen and the answer must not change.
    Object.defineProperty(p.main, 'scrollTop', { value: 20, configurable: true })
    block.getBoundingClientRect = () => ({ top: 88, left: 0, width: 100, height: 10, x: 0, y: 88, right: 100, bottom: 98, toJSON() {} }) as DOMRect
    assert.equal(fillHeightFor(block), 768)
    // Outside any shell there is nothing to ask.
    const loose = p.k.w.document.createElement('div')
    p.k.w.document.body.appendChild(loose)
    assert.equal(fillHeightFor(loose), null)
    loose.remove()
  })

  it('is given to the block as its height once measured, and withdrawn when the tab is left', async () => {
    const k = await kit()
    const { useFillHeight } = await import('../../components/domain/gantt/content-area')
    const { useState } = k.React
    function Block({ enabled }: { enabled: boolean }) {
      const fit = useFillHeight(enabled)
      const [, set] = useState(0)
      void set
      return k.h('div', { id: 'block', ref: fit.attach, style: fit.style })
    }
    const tree = (enabled: boolean) => k.h('main', { 'data-page-context-root': '', id: 'main' }, k.h(Block, { enabled }))
    await k.render(tree(false))
    const main = k.one('#main') as HTMLElement
    main.getBoundingClientRect = () => ({ top: 48, left: 0, width: 1440, height: 852, x: 0, y: 48, right: 1440, bottom: 900, toJSON() {} }) as DOMRect
    Object.defineProperty(main, 'clientHeight', { value: 852, configurable: true })
    const block = k.one('#block') as HTMLElement
    block.getBoundingClientRect = () => ({ top: 150, left: 0, width: 100, height: 10, x: 0, y: 150, right: 100, bottom: 160, toJSON() {} }) as DOMRect
    assert.equal(block.style.height, '', 'not asked for: left to its own CSS')
    await k.render(tree(true))
    await k.tick(60)
    assert.equal(k.one('#block')?.style.height, `${852 - 102}px`)
    await k.render(tree(false))
    await k.tick(5)
    assert.equal(k.one('#block')?.style.height, '', 'withdrawn')
  })
})
