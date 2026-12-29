import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real composer, drawn inside a stand-in for the shell's ONE scrolling content area (<main data-page-context-root class="g2g-page-scroll">, components/shell/gtg-app-shell.tsx), with
// `socialService` replaced by a script. jsdom has no layout and does not clamp a scroll position, so the content area is given the sizes a browser would report and is scrolled by hand, the
// way a person's scrolling would: the person is far down a long form when they press the big button, and what the next screen does with that position is what is asserted.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
const domGlobals = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML\w*Element|SVG\w*Element|Element|Node|Document|DocumentFragment|ShadowRoot|\w*Event|MutationObserver|DOMRect|CSSStyleDeclaration|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|getSelection|NodeFilter|TreeWalker|Range|Selection|DOMParser|XMLSerializer|AbortController|AbortSignal|Text|Comment|Attr|NodeList|HTMLCollection|DOMTokenList|localStorage|sessionStorage)$/.test(n))
for (const name of domGlobals) {
  const v = (dom.window as unknown as Record<string, unknown>)[name]
  if (v !== undefined) Object.defineProperty(globalThis, name, { value: v, configurable: true, writable: true })
}
class NoopObserver { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { ResizeObserver: NoopObserver })
;(globalThis as { self?: unknown }).self ??= globalThis   // next/link reads `self` when it mounts
// What a browser would do for `scrollIntoView`, recorded: which element, and with what.
const intoView: { element: Element; options: unknown }[] = []
dom.window.Element.prototype.scrollIntoView = function (this: Element, options?: unknown) { intoView.push({ element: this, options }) }
let objectUrls = 0
Object.assign(URL, { createObjectURL: () => `blob:test/${++objectUrls}`, revokeObjectURL: () => {} })

import type { SocialAccount, SocialPost, SocialPostInput, SocialTarget, SocialViewer } from '@/services/social'

const inDays = (days: number, hour: number) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0, 0) }
const caps = { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: 2400, max_video_mb: null }
const account = (id: number, name: string): SocialAccount => ({
  id, platform: 'facebook_page', name, account_name: name, ready: true, publish_status: 'granted', publish_error: null, publish_expires_at: null, needs_reconnect: false, capabilities: caps,
})
const accounts = [account(1, 'Triz Academy')]
const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }
const limits = { max_image_mb: 8, max_video_mb: 200, max_accounts: 10, max_chars: 3000 }
const context = { token: 't', subInstituteId: '1', syear: '2026', userId: '7', organizationId: '1', orgType: 'school', profileId: '1' }

const target = (patch: Partial<SocialTarget> = {}): SocialTarget => ({
  id: 10, connector_id: 1, platform: 'facebook_page', account_name: 'Triz Academy', status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null, ...patch,
})
const basePost = (patch: Partial<SocialPost> = {}): SocialPost => ({
  id: 41, message: 'Open day on Saturday', link_url: null, image_url: null, media: null, title: null, made_for_kids: false, status: 'draft', content_hash: 'h', decision_note: null, created_by: 9, created_by_name: 'Maya', approved_by_name: null,
  approved_at: null, scheduled_for: null, planned_for: null, created_at: null, updated_at: null, targets: [target()], deletable: true, locked: false, ...patch,
})

/** A person who has scrolled a long form to its bottom button. */
const FAR_DOWN = 3200

// A composer left mounted by a failing test would keep its 30 second clock running and the test process would never end: every screen is closed after its test, pass or fail.
const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => {
  for (const screen of mounted.splice(0)) await screen.close().catch(() => {})
  intoView.length = 0
})

interface Options {
  viewer?: SocialViewer
  /** Where the content area is scrolled to before the composer opens (the calendar the person came from). */
  startAt?: number
  /** What the server says about each account of a post that was sent: a "failed" account makes the result an error. */
  sent?: Partial<SocialTarget>
  failRelease?: Error
}

async function mount(options: Options = {}) {
  window.localStorage.clear()
  const { socialService } = await import('@/services/social')
  const { SocialComposer } = await import('@/components/domain/crm/social/social-composer')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')

  const calls: string[] = []
  let closed = 0
  const svc = socialService as unknown as Record<string, unknown>
  const built = (id: number, input: SocialPostInput) => basePost({ id, message: input.message, planned_for: input.plannedFor, created_by: options.viewer?.userId ?? 7, targets: input.connectorIds.map(() => target()) })
  svc.create = async (_c: unknown, input: SocialPostInput) => { calls.push('create'); return { status: 1, data: built(77, input) } }
  svc.update = async (_c: unknown, id: number, input: SocialPostInput) => { calls.push('update'); return { status: 1, data: built(id, input) } }
  svc.release = async (_c: unknown, id: number, when: string) => {
    calls.push('release')
    if (options.failRelease) throw options.failRelease
    const live = options.sent === undefined
    const status = live ? (when === 'now' ? 'published' : 'scheduled') : 'failed'
    return { status: 1, data: basePost({ id, status, scheduled_for: when === 'now' ? null : when, targets: [target(!live ? options.sent : when === 'now' ? { status: 'published', permalink: 'https://facebook.com/p/1' } : {})] }) }
  }
  svc.act = async (_c: unknown, id: number) => { calls.push('act'); return { status: 1, data: basePost({ id, status: 'pending_approval' }) } }
  svc.post = async (_c: unknown, id: number) => ({ status: 1, data: basePost({ id }) })

  // the shell's content area: the one element that scrolls, with the sizes a browser would report for a long page
  const main = document.createElement('main')
  main.setAttribute('data-page-context-root', '')
  main.className = 'g2g-page-scroll g2g-scrollbar flex-1 overflow-auto'
  main.setAttribute('style', 'overflow-y:auto')
  Object.defineProperty(main, 'scrollHeight', { value: 5000, configurable: true })
  Object.defineProperty(main, 'clientHeight', { value: 800, configurable: true })
  main.scrollTop = options.startAt ?? 0
  document.body.appendChild(main)
  const host = document.createElement('div')
  main.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 25)) })

  // What the workspace does: shows the composer, and shows the calendar (here a stand-in) when the composer says to close.
  function Workspace() {
    const [open, setOpen] = React.useState(true)
    if (!open) return React.createElement('div', { id: 'calendar' }, 'Calendar')
    return React.createElement(SocialComposer, {
      post: null, accounts, viewer: options.viewer ?? admin, limits, context, onSaved: () => {}, onClose: () => { closed += 1; setOpen(false) },
    })
  }
  await React.act(async () => { root.render(React.createElement(Workspace)) })
  await settle()

  const button = (label: string, within: ParentNode = document) => [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  const click = async (el: Element | null | undefined, what = 'element') => { assert.ok(el, `${what} not found in: ${(document.body.textContent ?? '').slice(0, 600)}`); await React.act(async () => { (el as HTMLElement).click() }); await settle() }
  const setValue = async (el: HTMLTextAreaElement, value: string) => {
    await React.act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const chooseAccount = () => [...document.querySelectorAll('label')].find((l) => l.textContent?.includes('Triz Academy'))?.querySelector('input[type="checkbox"]')
  const dialog = () => document.querySelector('[role="alertdialog"]')
  let ended = false
  const screen = {
    main, calls, closed: () => closed, button, click, dialog, settle, text: () => document.body.textContent ?? '',
    textarea: () => document.querySelector('textarea') as HTMLTextAreaElement,
    /** Writes a post for the one account and picks a way to send it, as the person would before scrolling down to the big button. */
    write: async (how: 'now' | 'tomorrow') => {
      // a sole account is already chosen when the composer opens (composer-state.ts), so it is only ticked when it is not
      if (!(chooseAccount() as HTMLInputElement | undefined)?.checked) await click(chooseAccount(), 'the account')
      await setValue(document.querySelector('textarea') as HTMLTextAreaElement, 'Open day on Saturday')
      if (how === 'now') await click([...document.querySelectorAll('input[type="radio"]')].find((r) => (r as HTMLInputElement).value === 'now'), 'the Publish now choice')
      else await click(button('Tomorrow 9:00 am'), 'a quick time')
    },
    close: async () => {
      if (ended) return
      ended = true
      await React.act(async () => root.unmount())
      main.remove()
    },
  }
  mounted.push(screen)
  return screen
}

describe('the composer and the scroll position of the content area', () => {
  it('opens at its top, not where the calendar it came from was scrolled', async () => {
    const screen = await mount({ startAt: 1200 })
    assert.ok(screen.textarea(), 'the composer is on screen')
    assert.equal(screen.main.scrollTop, 0)
  })

  it('Publish now: after the question, the result opens at its TOP and has the focus, not at the bottom button that was pressed', async () => {
    const screen = await mount()
    await screen.write('now')
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Publish now'), 'the big button')
    assert.ok(screen.dialog(), 'the question about going live is asked first')
    assert.equal(screen.main.scrollTop, FAR_DOWN, 'asking the question moves nothing')
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode), 'confirm')
    assert.deepEqual(screen.calls, ['create', 'release'])
    assert.match(screen.text(), /Published/)
    assert.equal(screen.main.scrollTop, 0)
    assert.equal(document.activeElement?.id, 'social-composer-result-title', 'the result\'s heading keeps the focus it takes')
  })

  it('Schedule post: the result opens at its top', async () => {
    const screen = await mount()
    await screen.write('tomorrow')
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Schedule post'), 'the big button')
    assert.match(screen.text(), /Scheduled for/)
    assert.equal(screen.main.scrollTop, 0)
    assert.equal(document.activeElement?.id, 'social-composer-result-title')
  })

  it('Submit for approval (a writer): the result opens at its top', async () => {
    const screen = await mount({ viewer: writer })
    await screen.write('tomorrow')
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Submit for approval'), 'the big button')
    assert.match(screen.text(), /Sent for approval/)
    assert.equal(screen.main.scrollTop, 0)
  })

  it('an error result (the server answered, and the account says it failed) opens at its top too', async () => {
    const screen = await mount({ sent: { status: 'failed', error_code: 'token_expired', error: 'The token expired.' } })
    await screen.write('now')
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Publish now'))
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode))
    assert.match(screen.text(), /It did not go out/)
    assert.equal(screen.main.scrollTop, 0)
    assert.equal(document.activeElement?.id, 'social-composer-result-title')
  })

  it('a refusal keeps the person in the form where they were, and brings the error into view with the least movement and no change of focus', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ failRelease: new ApiError('Triz Academy cannot publish right now. Renew publishing on the Connectors screen.', 422) })
    await screen.write('tomorrow')
    screen.main.scrollTop = FAR_DOWN
    const focused = document.activeElement
    intoView.length = 0
    await screen.click(screen.button('Schedule post'), 'the big button')
    const alert = document.querySelector('[role="alert"]')
    assert.ok(alert, 'the error is shown')
    assert.match(alert?.textContent ?? '', /Your changes are saved, but it was not sent\./)
    assert.ok(screen.textarea(), 'still in the form')
    assert.equal(screen.main.scrollTop, FAR_DOWN, 'the form is not thrown to its top: the person is in the middle of writing')
    assert.ok(intoView.some((entry) => entry.element === alert && (entry.options as { block?: string } | undefined)?.block === 'nearest'), 'the error is brought into view, by the least movement')
    assert.equal(document.activeElement, focused, 'focus was not moved')
  })

  it('Save draft keeps the person where they are', async () => {
    const screen = await mount()
    await screen.write('tomorrow')
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Save draft'))
    assert.match(screen.text(), /Saved \d{1,2}:\d{2}/)
    assert.equal(screen.main.scrollTop, FAR_DOWN)
  })

  it('"Write another post" opens the new form at its top', async () => {
    const screen = await mount()
    await screen.write('tomorrow')
    await screen.click(screen.button('Schedule post'))
    screen.main.scrollTop = 900
    await screen.click(screen.button('Write another post'))
    assert.ok(screen.textarea(), 'a new form')
    assert.equal(screen.main.scrollTop, 0)
  })

  it('Done: the screen that takes over (the calendar) starts at the top', async () => {
    const screen = await mount()
    await screen.write('tomorrow')
    await screen.click(screen.button('Schedule post'))
    screen.main.scrollTop = 1400
    await screen.click(screen.button('Done'))
    assert.equal(screen.closed(), 1)
    assert.ok(document.getElementById('calendar'), 'the calendar is shown')
    assert.equal(screen.main.scrollTop, 0)
  })

  it('Back from the form: the calendar starts at the top', async () => {
    const screen = await mount()
    screen.main.scrollTop = FAR_DOWN
    await screen.click(screen.button('Back'))
    assert.equal(screen.closed(), 1)
    assert.ok(document.getElementById('calendar'))
    assert.equal(screen.main.scrollTop, 0)
  })
})
