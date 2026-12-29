import { strict as assert } from 'node:assert'
import { after, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The calendar re-fits when its CONTAINER changes width (the app shell's side panel opening or closing), which FullCalendar does not notice by itself: it only listens to the window.
// `useRefitOnResize` is what the calendar uses (social-calendar.tsx passes it `() => calendarRef.current?.getApi().updateSize()`); here it is proved on a plain box with an observer the test fires by hand.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
for (const name of ['HTMLElement', 'Node', 'Element', 'Event', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, name, { value: (dom.window as unknown as Record<string, unknown>)[name], configurable: true, writable: true })
}

/** A ResizeObserver the test can fire by hand, remembering what it watches and whether it was let go. */
class FakeObserver {
  static all: FakeObserver[] = []
  watched: Element[] = []
  disconnected = false
  constructor(private readonly callback: (entries: { contentRect: { width: number } }[]) => void) { FakeObserver.all.push(this) }
  observe(element: Element) { this.watched.push(element) }
  unobserve() {}
  disconnect() { this.disconnected = true }
  fire(width: number) { this.callback([{ contentRect: { width } }]) }
}
Object.assign(globalThis, { ResizeObserver: FakeObserver })

after(() => { dom.window.close() })

async function mountBox() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { useRefitOnResize } = await import('@/components/domain/crm/social/social-workspace-browser')
  FakeObserver.all = []
  const refits: string[] = []
  let label = 'first'
  function Box() {
    const ref = React.useRef<HTMLDivElement>(null)
    useRefitOnResize(ref, () => { refits.push(label) })
    return React.createElement('div', { ref, 'data-testid': 'box' })
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await React.act(async () => { root.render(React.createElement(Box)) })
  const frame = () => React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
  return {
    React, host, refits, frame, observer: () => FakeObserver.all[FakeObserver.all.length - 1],
    useLabel: (next: string) => { label = next },
    close: async () => { await React.act(async () => root.unmount()); host.remove() },
  }
}

describe('a box that is re-fitted when its width changes', () => {
  it('watches its own box and re-fits when it gets wider or narrower, once per change', async () => {
    const screen = await mountBox()
    const observer = screen.observer()
    assert.ok(observer, 'an observer was made')
    assert.ok(observer.watched[0] === screen.host.querySelector('[data-testid="box"]'), 'it watches the box')
    await screen.React.act(async () => { observer.fire(840) })
    await screen.frame()
    assert.equal(screen.refits.length, 1, 'the side panel closed: wider')
    await screen.React.act(async () => { observer.fire(600) })
    await screen.frame()
    assert.equal(screen.refits.length, 2, 'the side panel opened: narrower')
    await screen.close()
  })

  it('does not re-fit when the width did not change (a change of height alone is not a reason)', async () => {
    const screen = await mountBox()
    const observer = screen.observer()
    await screen.React.act(async () => { observer.fire(840) })
    await screen.frame()
    await screen.React.act(async () => { observer.fire(840.4) })
    await screen.frame()
    assert.equal(screen.refits.length, 1)
    await screen.close()
  })

  it('asks once for a burst of changes in one frame, and calls the latest function it was given', async () => {
    const screen = await mountBox()
    const observer = screen.observer()
    screen.useLabel('latest')
    await screen.React.act(async () => { observer.fire(700); observer.fire(710); observer.fire(720) })
    await screen.frame()
    assert.deepEqual(screen.refits, ['latest'])
    await screen.close()
  })

  it('lets the observer go when the box goes away, and re-fits nothing that was still waiting', async () => {
    const screen = await mountBox()
    const observer = screen.observer()
    await screen.React.act(async () => { observer.fire(840) })
    await screen.close()
    assert.equal(observer.disconnected, true)
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.equal(screen.refits.length, 0, 'the frame that was waiting was cancelled')
  })
})
