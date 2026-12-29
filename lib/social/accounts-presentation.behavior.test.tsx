import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The strip above the calendar and the composer's "Post to" rendered on their own in jsdom: which accounts are laid out, what is kept behind the quiet line, what is said when an account
// that cannot publish is pressed, and that every card is built the same (so the grid stays equal).
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
const domGlobals = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML\w*Element|SVG\w*Element|Element|Node|Document|DocumentFragment|ShadowRoot|\w*Event|MutationObserver|DOMRect|CSSStyleDeclaration|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|getSelection|NodeFilter|TreeWalker|Range|Selection|DOMParser|XMLSerializer|AbortController|AbortSignal|Text|Comment|Attr|NodeList|HTMLCollection|DOMTokenList|localStorage|sessionStorage)$/.test(n))
for (const name of domGlobals) {
  const v = (dom.window as unknown as Record<string, unknown>)[name]
  if (v !== undefined) Object.defineProperty(globalThis, name, { value: v, configurable: true, writable: true })
}
;(globalThis as { self?: unknown }).self ??= globalThis   // next/link reads `self` when it mounts

import type { SocialAccount } from '@/services/social'
import { makeAccount } from './workspace-test-kit'

const NOW = new Date(2027, 0, 8, 10, 0)
const URL_NAME = 'https://www.linkedin.com/in/kalpesh-sheth-3882234/'
const video = { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null }
const READY_FB = makeAccount({ id: 1, platform: 'facebook_page', account_name: 'ScholarClone' })
const READY_IG = makeAccount({ id: 2, platform: 'instagram_business', account_name: 'scholarclone' })
const READY_YT = makeAccount({ id: 3, platform: 'youtube', account_name: 'Scholar clone', capabilities: { ...makeAccount().capabilities, ...video } })
const OFF_LI = makeAccount({ id: 4, platform: 'linkedin', account_name: URL_NAME, ready: false, publish_status: null })
const OFF_YT = makeAccount({ id: 5, platform: 'youtube', account_name: 'YouTube Channel Stream', ready: false, publish_status: 'expired', needs_reconnect: true })

const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => { for (const screen of mounted.splice(0)) await screen.close().catch(() => {}); document.body.innerHTML = '' })

async function render(kind: 'strip' | 'picker', props: Record<string, unknown>) {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { SocialAccountStrip } = await import('@/components/domain/crm/social/social-account-strip')
  const { SocialAccountPicker } = await import('@/components/domain/crm/social/social-account-picker')
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const calls: number[] = []
  const common = { now: NOW, canDecide: true, onToggle: (id: number) => { calls.push(id) }, ...props }
  const element = kind === 'strip'
    ? React.createElement(SocialAccountStrip, { selectedIds: [], onClear: () => {}, ...common } as never)
    : React.createElement(SocialAccountPicker, { selected: [], max: 10, ...common } as never)
  await React.act(async () => { root.render(element) })
  const click = async (el: Element | null | undefined) => { assert.ok(el, 'control not found'); await React.act(async () => { (el as HTMLElement).click() }) }
  const screen = { host, calls, click, close: async () => { await React.act(async () => root.unmount()); host.remove() } }
  mounted.push(screen)
  return screen
}

const toggle = () => document.querySelector('button[aria-expanded]') as HTMLButtonElement | null
const noticeText = () => document.querySelector('[data-accounts-notice]')?.textContent?.replace('Open Connectors', '') ?? null

describe('the strip above the calendar', () => {
  it('lays out only the accounts that can publish, in tiles built the same, and says nothing about the others', async () => {
    const screen = await render('strip', { accounts: [OFF_LI, READY_FB, READY_IG, OFF_YT] })
    const tiles = [...screen.host.querySelectorAll('li button')]
    assert.deepEqual(tiles.map((tile) => tile.getAttribute('aria-label')), ['Facebook ScholarClone: Ready', 'Instagram scholarclone: Ready'])
    assert.equal(new Set(tiles.map((tile) => tile.className.replace(/border-primary.*|border-border.*/, ''))).size, 1, 'the same classes, so the same height and width')
    assert.ok(!screen.host.querySelector('[data-accounts-notice]') && !/linkedin|YouTube|Renew|publish/i.test(screen.host.textContent ?? ''), 'no notice row, no paragraph')
  })

  it('shows a long address as a short label, with the whole address kept in the account\'s name for assistive technology and the tooltip', async () => {
    const screen = await render('strip', { accounts: [makeAccount({ id: 7, platform: 'linkedin', account_name: URL_NAME })] })
    const tile = screen.host.querySelector('li button') as HTMLButtonElement
    assert.equal(tile.querySelector('[translate="no"]')?.textContent, 'linkedin.com/in/kalpesh-sheth-3882234')
    assert.equal(tile.getAttribute('aria-label'), `LinkedIn ${URL_NAME}: Ready`)
    assert.match(tile.title, new RegExp(URL_NAME.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')), 'the tooltip names the whole address')
  })

  it('shows one calm line instead of the tiles when no account can publish, with the way to Connectors for an administrator only', async () => {
    const admin = await render('strip', { accounts: [OFF_LI, OFF_YT] })
    assert.equal(noticeText(), 'No account can publish yet.')
    assert.ok(admin.host.querySelector('a[href="/ingestion"]'))
    assert.equal(admin.host.querySelectorAll('li button').length, 0)
    await admin.close()
    await render('strip', { accounts: [OFF_LI, OFF_YT], canDecide: false })
    assert.equal(noticeText(), 'No account can publish yet. Ask an administrator to switch publishing on.')
    assert.ok(!document.querySelector('a'))
  })

  it('says "Showing 1 of 2 accounts" with a way back while a tile narrows the screen', async () => {
    const screen = await render('strip', { accounts: [READY_FB, READY_IG, OFF_LI], selectedIds: [2] })
    assert.match(screen.host.textContent ?? '', /Showing 1 of 2 accounts/)
    assert.equal((screen.host.querySelector('li button[aria-pressed="true"]') as HTMLElement).getAttribute('aria-label'), 'Instagram scholarclone: Ready')
  })
})

describe('the composer\'s "Post to"', () => {
  const accounts = [OFF_LI, READY_FB, READY_IG, READY_YT, OFF_YT]
  const labels = () => [...document.querySelectorAll('label')].filter((label) => label.querySelector('input[type="checkbox"]'))

  it('lays out the accounts that can publish as cards built the same, and keeps the others behind ONE quiet line', async () => {
    await render('picker', { accounts })
    assert.equal(labels().length, 3)
    assert.equal(new Set(labels().map((label) => label.className.replace(/border-border.*/, ''))).size, 1, 'one class list: every card has the same size')
    assert.match(toggle()?.textContent ?? '', /^2 more accounts are not enabled for publishingShow$/)
    assert.equal(toggle()?.getAttribute('aria-expanded'), 'false')
    assert.ok(!document.querySelector('[data-accounts-notice]') && !document.querySelector('a[href="/ingestion"]'), 'no permanent notice, no link')
    for (const box of document.querySelectorAll('input[type="checkbox"]')) assert.equal((box as HTMLInputElement).disabled, false)
  })

  it('offers no button at all when every account can publish', async () => {
    await render('picker', { accounts: [READY_FB, READY_IG] })
    assert.equal(toggle(), null)
  })

  it('"Show" lays the others out as muted cards that can never be chosen, and pressing one says why in one line, until the person presses elsewhere', async () => {
    const screen = await render('picker', { accounts })
    await screen.click(toggle())
    assert.equal(toggle()?.getAttribute('aria-expanded'), 'true')
    const muted = [...document.querySelectorAll('[data-muted-card]')]
    assert.equal(muted.length, 2)
    for (const card of muted) {
      const box = card.querySelector('input[type="checkbox"]') as HTMLInputElement
      assert.deepEqual([box.disabled, box.checked], [true, false])
    }
    assert.match(muted[0].textContent ?? '', /Not enabled/)
    assert.match(muted[1].textContent ?? '', /Renew/)
    await screen.click(muted[0])
    assert.equal(noticeText(), 'Publishing is off for linkedin.com/in/kalpesh-sheth-3882234. Switch it on in Connectors.')
    assert.ok(document.querySelector('[data-accounts-notice] a[href="/ingestion"]'), 'an administrator is given the link')
    assert.deepEqual(screen.calls, [], 'pressing it chooses nothing')
    await screen.click(muted[1])
    assert.equal(noticeText(), 'Publishing is off for YouTube Channel Stream. Renew it in Connectors.')
    await screen.click(muted[1])
    assert.equal(noticeText(), null, 'pressing the same card again takes the line away')
    await screen.click(muted[0])
    await screen.click(toggle())
    assert.ok(document.querySelectorAll('[data-muted-card]').length === 0 && noticeText() === null, 'collapsing the list takes the cards and the line away')
  })

  it('tells a person who cannot fix it whom to ask, with no link', async () => {
    const screen = await render('picker', { accounts, canDecide: false })
    await screen.click(toggle())
    await screen.click(document.querySelector('[data-muted-card]'))
    assert.equal(noticeText(), 'Publishing is off for linkedin.com/in/kalpesh-sheth-3882234. Ask an administrator to switch it on.')
    assert.ok(!document.querySelector('a'))
  })

  it('keeps a chosen account that can no longer publish among the cards, so it can always be taken off', async () => {
    const screen = await render('picker', { accounts: [READY_FB, OFF_YT], selected: [5] })
    assert.equal(toggle(), null, 'nothing is kept aside')
    const box = labels()[1].querySelector('input') as HTMLInputElement
    assert.deepEqual([box.checked, box.disabled], [true, false])
    assert.match(labels()[1].textContent ?? '', /Renew/)
    await screen.click(box)
    assert.deepEqual(screen.calls, [5])
  })

  it('shortens a long address on its card and keeps the whole address in the title', async () => {
    await render('picker', { accounts: [makeAccount({ id: 7, platform: 'linkedin', account_name: URL_NAME })] })
    const name = document.querySelector('label [translate="no"]') as HTMLElement
    assert.equal(name.textContent, 'linkedin.com/in/kalpesh-sheth-3882234')
    assert.equal(name.title, URL_NAME)
    assert.match(labels()[0].textContent ?? '', /LinkedIn company page/, 'the network is named in lower case under the name')
  })

  it('says "Needs a video" on a ready video-only account only when told the post has no video', async () => {
    const withNote = async (hasVideo?: boolean) => {
      const screen = await render('picker', { accounts: [READY_FB, READY_YT], ...(hasVideo === undefined ? {} : { hasVideo }) })
      const text = labels().map((label) => label.textContent ?? '')
      await screen.close()
      return text
    }
    const none = await withNote(undefined)
    assert.ok(none.every((text) => !text.includes('Needs a video')), 'not told: no note')
    assert.ok((await withNote(true)).every((text) => !text.includes('Needs a video')), 'the post has a video: no note')
    const without = await withNote(false)
    assert.ok(!without[0].includes('Needs a video') && without[1].includes('Needs a video'), 'only the YouTube card carries it')
  })

  it('stops choosing at the limit and says so on the cards that are left', async () => {
    await render('picker', { accounts: [READY_FB, READY_IG, READY_YT], selected: [1, 2], max: 2 })
    const last = labels()[2]
    assert.equal((last.querySelector('input') as HTMLInputElement).disabled, true)
    assert.match(last.textContent ?? '', /Limit reached/)
  })
})

describe('the accounts an administrator is told about', () => {
  it('is typed as the real account shape', () => {
    const typed: SocialAccount[] = [READY_FB, OFF_LI]
    assert.equal(typed.filter((account) => account.ready).length, 1)
  })
})
