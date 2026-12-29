import { strict as assert } from 'node:assert'
import { after, afterEach, before, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'
import { scrollMainToTop } from './scroll-top'

// The helper only reads `window` and `document` when it is called, so the first suite runs with no DOM at all (server rendering) and the page is built after it.
describe('scrollMainToTop: with no DOM (server rendering)', () => {
  it('does nothing and does not throw', () => {
    assert.equal(typeof window, 'undefined', 'the premise: this process has no window yet')
    assert.doesNotThrow(() => scrollMainToTop())
    assert.doesNotThrow(() => scrollMainToTop(null, { smooth: true }))
  })
})

describe('scrollMainToTop: in a page', () => {
  let dom: JSDOM
  before(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
    Object.assign(globalThis, { window: dom.window, document: dom.window.document })
  })
  after(() => {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
    dom.window.close()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    Reflect.deleteProperty(window, 'matchMedia')
    Reflect.deleteProperty(window, 'scrollTo')
    Reflect.deleteProperty(window, 'scrollY')
  })

  interface Spec { tag?: string; style?: string; content?: number; room?: number; top?: number; attrs?: Record<string, string> }
  /** jsdom has no layout, so a scroller is given the sizes a browser would report for it: `content` is its scrollHeight and `room` its clientHeight. */
  function box(parent: Element, { tag = 'div', style = '', content = 0, room = 0, top = 0, attrs = {} }: Spec = {}): HTMLElement {
    const element = document.createElement(tag)
    if (style) element.setAttribute('style', style)
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value)
    Object.defineProperty(element, 'scrollHeight', { value: content, configurable: true })
    Object.defineProperty(element, 'clientHeight', { value: room, configurable: true })
    element.scrollTop = top
    parent.appendChild(element)
    return element
  }
  const scrolling = (parent: Element, top: number, attrs: Record<string, string> = {}, tag = 'main') =>
    box(parent, { tag, style: 'overflow-y:auto', content: 4000, room: 800, top, attrs })

  it('sets the nearest ancestor that really scrolls back to 0', () => {
    const main = scrolling(document.body, 1500)
    const from = box(box(main, {}), {})
    scrollMainToTop(from)
    assert.equal(main.scrollTop, 0)
  })

  it('the element itself counts when it is the one that scrolls', () => {
    const main = scrolling(document.body, 900)
    scrollMainToTop(main)
    assert.equal(main.scrollTop, 0)
  })

  it('passes by an ancestor that has no more content than room, and by one that cannot be scrolled by hand', () => {
    const main = scrolling(document.body, 1100)
    const fits = box(main, { style: 'overflow-y:auto', content: 500, room: 500 })
    const hidden = box(fits, { style: 'overflow-y:hidden', content: 2000, room: 500, top: 300 })
    scrollMainToTop(box(hidden, {}))
    assert.equal(main.scrollTop, 0, 'the real scroller above them is the one that moves')
    assert.equal(hidden.scrollTop, 300, 'a box that clips is not a scroller')
  })

  it('moves only the NEAREST scroller: the page behind a dialog\'s own list keeps its place', () => {
    const main = scrolling(document.body, 900)
    const list = box(box(main, {}), { style: 'overflow-y:scroll', content: 1000, room: 300, top: 400 })
    scrollMainToTop(box(list, {}))
    assert.equal(list.scrollTop, 0)
    assert.equal(main.scrollTop, 900)
  })

  it('an element that is on the page but has no scroller above it leaves every other scroller alone', () => {
    const behind = scrolling(document.body, 900)
    const modal = box(document.body, { style: 'overflow-y:auto', content: 300, room: 300 })
    scrollMainToTop(box(modal, {}))
    assert.equal(behind.scrollTop, 900)
  })

  it('with no element it finds the shell\'s content area by its marker, and not the sidebar\'s own scroller', () => {
    const sidebar = scrolling(document.body, 60, { class: 'g2g-page-scroll' }, 'nav')
    const main = scrolling(document.body, 700, { 'data-page-context-root': '', class: 'g2g-page-scroll' })
    scrollMainToTop()
    assert.equal(main.scrollTop, 0)
    assert.equal(sidebar.scrollTop, 60)
  })

  it('finds a `main.g2g-page-scroll` that has no marker (the other shell), and takes null like no element', () => {
    const main = scrolling(document.body, 520, { class: 'g2g-page-scroll' })
    scrollMainToTop(null)
    assert.equal(main.scrollTop, 0)
  })

  it('an element that has already left the page hands over to the shell too (a cleanup has no screen left to ask)', () => {
    const main = scrolling(document.body, 1300, { 'data-page-context-root': '' })
    const gone = box(document.createElement('div'), {})
    assert.equal(gone.isConnected, false)
    scrollMainToTop(gone)
    assert.equal(main.scrollTop, 0)
  })

  it('does nothing, and does not throw, when nothing on the page scrolls', () => {
    box(document.body, { tag: 'main' })
    assert.doesNotThrow(() => scrollMainToTop())
    assert.doesNotThrow(() => scrollMainToTop(box(document.body, {})))
  })

  it('moves only the vertical position and no focus', () => {
    const main = scrolling(document.body, 1500, { 'data-page-context-root': '' })
    main.scrollLeft = 40
    const field = document.createElement('input')
    main.appendChild(field)
    field.focus()
    scrollMainToTop(field)
    assert.equal(main.scrollTop, 0)
    assert.equal(main.scrollLeft, 40)
    assert.equal(document.activeElement, field, 'the field still has focus')
  })

  describe('how it moves', () => {
    type Move = ScrollToOptions
    /** A scroller whose `scrollTo` is recorded, and applied like a browser would. */
    function recorded(top = 1000) {
      const moves: Move[] = []
      const main = scrolling(document.body, top, { 'data-page-context-root': '' })
      Object.defineProperty(main, 'scrollTo', { value: (move: Move) => { moves.push(move); if (move.behavior !== 'smooth') main.scrollTop = move.top ?? 0 }, configurable: true })
      return { main, moves }
    }
    const reducedMotion = (reduced: boolean) => Object.defineProperty(window, 'matchMedia', { value: (query: string) => ({ matches: reduced && query.includes('prefers-reduced-motion'), media: query }), configurable: true })

    it('jumps at once by default, so a page style of `scroll-behavior: smooth` cannot make it glide', () => {
      const { main, moves } = recorded()
      scrollMainToTop()
      assert.deepEqual(moves, [{ top: 0, behavior: 'instant' }])
      assert.equal(main.scrollTop, 0)
    })

    it('glides only when asked to', () => {
      const { moves } = recorded()
      reducedMotion(false)
      scrollMainToTop(null, { smooth: true })
      assert.deepEqual(moves, [{ top: 0, behavior: 'smooth' }])
    })

    it('never glides for a person who asked for reduced motion', () => {
      const { main, moves } = recorded()
      reducedMotion(true)
      scrollMainToTop(null, { smooth: true })
      assert.deepEqual(moves, [{ top: 0, behavior: 'instant' }])
      assert.equal(main.scrollTop, 0)
    })

    it('an element already at the top is not touched', () => {
      const { moves } = recorded(0)
      scrollMainToTop()
      assert.deepEqual(moves, [])
    })

    it('a browser that refuses `scrollTo` with "instant" still jumps, by setting the position', () => {
      const main = scrolling(document.body, 1000, { 'data-page-context-root': '' })
      Object.defineProperty(main, 'scrollTo', { value: () => { throw new TypeError('The provided value \'instant\' is not a valid enum value of type ScrollBehavior.') }, configurable: true })
      scrollMainToTop()
      assert.equal(main.scrollTop, 0)
    })
  })

  describe('the window', () => {
    function windowAt(y: number) {
      const moves: unknown[][] = []
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
      Object.defineProperty(window, 'scrollTo', { value: (...args: unknown[]) => { moves.push(args) }, configurable: true })
      return moves
    }

    it('is sent to 0 as well when it is itself scrolled', () => {
      const moves = windowAt(250)
      scrollMainToTop()
      assert.deepEqual(moves, [[{ top: 0, behavior: 'instant' }]])
    })

    it('is left alone when it is not scrolled (the shell\'s page never is)', () => {
      const moves = windowAt(0)
      scrollMainToTop(scrolling(document.body, 600))
      assert.deepEqual(moves, [])
    })
  })
})
