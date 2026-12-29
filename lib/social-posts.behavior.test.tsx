import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
import { after, afterEach, beforeEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real Social Media Publishing screen rendered in jsdom with a scripted service: who is offered what, that an approval sends the content that was read, that a refusal shows
// the server's own sentence, that a video "Publish now" that comes back queued is a success, and how the calendar asks the server.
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
Object.assign(dom.window, { ResizeObserver: NoopObserver })
// next/link asks for `self` when it schedules a prefetch.
Object.defineProperty(globalThis, 'self', { value: dom.window, configurable: true, writable: true })
// The calendar's style sheet cannot be loaded by the test runner: any .css that is required is answered with an empty module.
createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => { module.exports = {} }

import type { SocialAccount, SocialCalendarItem, SocialPost, SocialTarget } from '@/services/social'
import { ApiError } from '@/services/core'

const NOW = Date.now()
const iso = (offsetMinutes: number) => new Date(NOW + offsetMinutes * 60_000).toISOString()

function target(overrides: Partial<SocialTarget> = {}): SocialTarget {
  return { id: 1, connector_id: 3, platform: 'facebook_page', account_name: 'Acme', status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null, ...overrides }
}

function post(overrides: Partial<SocialPost> = {}): SocialPost {
  return {
    id: 5, message: 'Admissions are open.', title: null, made_for_kids: false, link_url: null, image_url: null, media: null, status: 'pending_approval', content_hash: null, decision_note: null, created_by: 9, created_by_name: 'Writer',
    approved_by_name: null, approved_at: null, scheduled_for: null, planned_for: null, created_at: null, updated_at: null, targets: [target()], deletable: true, locked: false, ...overrides,
  }
}

const VIDEO = { kind: 'video' as const, url: 'https://x/v.mp4', mime: 'video/mp4', size: 1000, width: 1280, height: 720, duration_ms: 20_000 }

const ACCOUNTS: SocialAccount[] = [{
  id: 3, platform: 'facebook_page', name: 'Acme', account_name: 'Acme', ready: true, publish_status: 'granted', publish_error: null, publish_expires_at: null, needs_reconnect: false,
  capabilities: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg'], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null },
}]

const YOUTUBE_ACCOUNT: SocialAccount = {
  id: 8, platform: 'youtube', name: 'Acme Channel', account_name: 'Acme Channel', ready: true, publish_status: 'granted', publish_error: null, publish_expires_at: null, needs_reconnect: false,
  capabilities: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null, title: { required: true, max_chars: 100 }, made_for_kids: true },
}

const COUNTS = { all: 3, draft: 1, pending_approval: 1, approved: 1, scheduled: 0, publishing: 0, published: 0, failed: 0, needs_check: 0 }

interface World {
  canDecide?: boolean
  list?: SocialPost[]
  /** What `socialService.post` answers for each id (the post as the server holds it now). */
  detail?: Record<number, SocialPost>
  calendar?: SocialCalendarItem[]
  accountsFail?: unknown
  secondApprover?: boolean
  userId?: number
  /** Answers the posts list itself (to make one answer slow). */
  postsAnswer?: (query: { status?: string; page?: number }) => Promise<unknown> | undefined
  /** The connected accounts (the one Facebook Page by default). */
  accounts?: SocialAccount[]
  /** The post as the server holds it at the n-th read (to make a post change by itself while the drawer is open). */
  postAnswer?: (id: number, reads: number) => SocialPost
}

type Call = [string, ...unknown[]]

async function open(world: World = {}, options: { mode?: 'calendar' | 'posts'; withComposer?: boolean } = {}) {
  window.localStorage.clear()
  window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: 1, user_id: world.userId ?? 1 }))
  window.localStorage.setItem('g2g.social.mode', options.mode ?? 'posts')
  const { socialService } = await import('@/services/social')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const calls: Call[] = []
  const list = world.list ?? [post({ id: 5, status: 'pending_approval' })]
  const detail = world.detail ?? Object.fromEntries(list.map((p) => [p.id, { ...p, content_hash: `hash-of-${p.id}`, events: [] }]))
  const svc = socialService as unknown as Record<string, (...args: unknown[]) => unknown>
  svc.accounts = async () => {
    if (world.accountsFail) throw world.accountsFail
    return { status: 1, user_id: world.userId ?? 1, can_decide: world.canDecide ?? false, require_second_approver: world.secondApprover ?? false, data: world.accounts ?? ACCOUNTS,
      limits: { max_image_mb: 8, max_video_mb: 200, max_accounts: 10, max_chars: 3000 }, timezone: 'Asia/Kolkata', server_time: iso(0) }
  }
  svc.posts = async (...args: unknown[]) => {
    calls.push(['posts', args[1]])
    const query = (args[1] ?? {}) as { status?: string; q?: string; page?: number }
    const scripted = world.postsAnswer?.(query)
    if (scripted) return scripted
    const rows = list.filter((p) => (!query.status || p.status === query.status) && (!query.q || p.message.toLowerCase().includes(query.q.toLowerCase())))
    return { status: 1, data: { items: rows, total: rows.length, page: 1, last_page: 1, counts: COUNTS } }
  }
  svc.calendar = async (...args: unknown[]) => {
    calls.push(['calendar', args[1]])
    return { status: 1, data: { items: world.calendar ?? [], unplanned_count: 0, from: '', to: '', truncated: false } }
  }
  svc.post = async (...args: unknown[]) => {
    calls.push(['post', args[1]])
    const reads = calls.filter((c) => c[0] === 'post').length
    return { status: 1, data: world.postAnswer ? world.postAnswer(args[1] as number, reads) : detail[args[1] as number] }
  }
  for (const action of ['act', 'release', 'plan', 'duplicate', 'retry', 'resolve', 'remove']) {
    svc[action] = async (...args: unknown[]) => {
      calls.push([action, ...args.slice(1)])
      return { status: 1, data: { ...detail[args[1] as number] } }
    }
  }

  const composerProps: unknown[] = []
  const Stand = (props: unknown) => {
    composerProps.push(props)
    const { onClose } = props as { onClose: () => void }
    return React.createElement('div', { 'data-testid': 'composer' }, React.createElement('button', { type: 'button', onClick: onClose }, 'Back'))
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 40)) })
  if (options.withComposer) {
    const { SocialWorkspace } = await import('@/components/domain/crm/social/social-workspace')
    await React.act(async () => { root.render(React.createElement(SocialWorkspace, { composerComponent: Stand as never })) })
  } else {
    const { SocialPostsView } = await import('@/components/domain/crm/social-posts-view')
    await React.act(async () => { root.render(React.createElement(SocialPostsView)) })
  }
  for (let i = 0; i < 4; i += 1) await settle()

  const buttons = () => [...document.querySelectorAll('button')]
  const button = (label: string) => buttons().find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)
  const click = async (el: Element | undefined | null, what = 'the control') => {
    assert.ok(el, `${what} was not on the screen: ${(document.body.textContent ?? '').slice(0, 600)}`)
    await React.act(async () => { (el as HTMLElement).click() })
    await settle()
  }
  const text = () => document.body.textContent ?? ''
  const dialog = () => document.querySelector('[role="dialog"]')
  return {
    calls, composerProps, button, click, text, dialog, settle,
    close: async () => { await React.act(async () => root.unmount()); host.remove() },
    React,
  }
}

type Opened = Awaited<ReturnType<typeof open>>
let current: Opened | null = null
const track = async (world?: World, options?: Parameters<typeof open>[1]) => (current = await open(world, options))

afterEach(async () => { if (current) { await current.close(); current = null } })
beforeEach(() => { document.body.innerHTML = '' })
after(() => { dom.window.close() })

describe('who is offered what in the post drawer', () => {
  it('offers no decision to someone who may not decide, and says the post is waiting', async () => {
    const screen = await track({ canDecide: false })
    await screen.click(screen.button('Admissions are open.') ?? [...document.querySelectorAll('[data-social-post-id]')][0], 'the post row')
    assert.ok(screen.dialog(), 'the drawer opened')
    for (const label of ['Approve', 'Send back…', 'Publish now', 'Schedule', 'Submit for approval']) assert.ok(!screen.button(label), `${label} is not offered`)
    assert.match(screen.text(), /Waiting for an administrator to approve it/)
    assert.ok(screen.button('Edit'), 'a writer can still edit')
  })

  it('offers approve, send back and the one-step schedule to an administrator', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    for (const label of ['Approve', 'Send back…', 'Schedule', 'Publish now']) assert.ok(screen.button(label), `${label} is offered`)
  })

  it('reads the post fresh when it is opened, because the list carries no content hash', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    assert.deepEqual(screen.calls.filter((c) => c[0] === 'post'), [['post', 5]])
  })
})

describe('approving', () => {
  it('approves exactly the content that was read when the drawer opened', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    await screen.click(screen.button('Approve'), 'Approve')
    const approve = screen.calls.find((c) => c[0] === 'act')
    assert.deepEqual(approve?.slice(1), [5, 'approve', { content_hash: 'hash-of-5' }])
  })

  it('holds back an administrator\'s own post when a second approver is required, and says why', async () => {
    const screen = await track({ canDecide: true, secondApprover: true, userId: 9 })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    assert.ok(!screen.button('Approve'), 'no Approve for the writer of the post')
    assert.match(screen.text(), /Another administrator must approve a post you wrote/)
  })

  it('shows the server\'s own sentence when it refuses, and reads the post again', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    const { socialService } = await import('@/services/social')
    ;(socialService as unknown as Record<string, unknown>).act = async () => { throw new ApiError('This post changed since you opened it. Read it again before approving.', 409) }
    await screen.click(screen.button('Approve'), 'Approve')
    assert.match(screen.text(), /This post changed since you opened it\. Read it again before approving\./)
    assert.equal(screen.calls.filter((c) => c[0] === 'post').length, 2, 'the post was read again after the refusal')
  })
})

describe('sending a post', () => {
  const approvedVideo = post({ id: 7, status: 'approved', media: VIDEO, targets: [target({ id: 70 })] })

  it('treats a video that comes back queued as a success, in plain words', async () => {
    const queued = { ...approvedVideo, status: 'scheduled' as const, scheduled_for: iso(0), content_hash: 'h', events: [] }
    const screen = await track({ canDecide: true, list: [approvedVideo], detail: { 7: { ...approvedVideo, content_hash: 'h', events: [] } } })
    await screen.click(document.querySelector('[data-social-post-id="7"]'), 'the post row')
    const { socialService } = await import('@/services/social')
    ;(socialService as unknown as Record<string, unknown>).act = async (...args: unknown[]) => { screen.calls.push(['act', ...args.slice(1)]); return { status: 1, data: queued } }
    await screen.click(screen.button('Publish now'), 'Publish now')
    await screen.click([...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'Publish now'), 'the confirm button')
    assert.match(screen.text(), /Queued: it goes out within a minute\./)
    assert.ok(!document.querySelector('[role="dialog"] [role="alert"]'), 'no error is shown')
    assert.deepEqual(screen.calls.find((c) => c[0] === 'act')?.slice(1), [7, 'publish'])
  })

  it('keeps watching a post that was handed to the server\'s clock, and shows it live by itself, and tells the list', async () => {
    const due = post({ id: 8, status: 'scheduled', scheduled_for: iso(0), media: VIDEO, targets: [target({ id: 80 })] })
    const live = { ...due, status: 'published' as const, locked: true, targets: [target({ id: 80, status: 'published', published_at: iso(0), permalink: 'https://example.test/live-8' })] }
    const screen = await track({ canDecide: true, list: [due], postAnswer: (id, reads) => ({ ...(reads < 2 ? due : live), content_hash: 'h', events: [] }) })
    await screen.click(document.querySelector('[data-social-post-id="8"]'), 'the post row')
    assert.match(screen.text(), /Queued: it goes out within a minute\./, 'the track says it is queued')
    const listReadsBefore = screen.calls.filter((c) => c[0] === 'posts').length
    await new Promise((resolve) => setTimeout(resolve, 4400))
    await screen.settle()
    assert.ok(document.querySelector('[role="dialog"] a[href="https://example.test/live-8"]'), 'the link to the live post appeared without a click')
    assert.ok(screen.calls.filter((c) => c[0] === 'posts').length > listReadsBefore, 'the list was asked again because the post changed')
  })

  it('names the accounts in the question before anything goes public', async () => {
    const screen = await track({ canDecide: true, list: [approvedVideo], detail: { 7: { ...approvedVideo, content_hash: 'h', events: [] } } })
    await screen.click(document.querySelector('[data-social-post-id="7"]'), 'the post row')
    await screen.click(screen.button('Publish now'), 'Publish now')
    const question = document.querySelector('[role="alertdialog"]')?.textContent ?? ''
    assert.match(question, /It will be public straight away on: Facebook Acme/)
    assert.ok(!screen.calls.some((c) => c[0] === 'act' || c[0] === 'release'), 'nothing was sent yet')
  })
})

describe('an account that did not take the post', () => {
  const failed = post({
    id: 9, status: 'failed', locked: true,
    targets: [target({ id: 1, status: 'published', published_at: iso(-60), permalink: 'https://example.test/p' }), target({ id: 2, platform: 'linkedin', account_name: 'Learning', status: 'failed', error: 'The permission to publish ended.', error_code: 'token_expired' })],
  })

  it('offers an administrator Retry on the failed account only, never on the one that is live', async () => {
    const screen = await track({ canDecide: true, list: [failed] })
    await screen.click(document.querySelector('[data-social-post-id="9"]'), 'the post row')
    assert.equal([...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Retry').length, 1)
    assert.match(screen.text(), /An administrator must renew publishing for this account on the Connectors screen\./)
    assert.ok(document.querySelector('a[href="/ingestion"]'), 'a way to the Connectors screen')
    await screen.click(screen.button('Retry'), 'Retry')
    assert.deepEqual(screen.calls.find((c) => c[0] === 'retry')?.slice(1), [9, 2])
  })

  it('offers a writer no Retry and no link, and says an administrator does it', async () => {
    const screen = await track({ canDecide: false, list: [failed] })
    await screen.click(document.querySelector('[data-social-post-id="9"]'), 'the post row')
    assert.ok(!screen.button('Retry'))
    assert.ok(!document.querySelector('a[href="/ingestion"]'))
    assert.match(screen.text(), /An administrator must renew publishing/)
  })

  it('asks for a link before it believes a doubtful post is live, and asks again before it believes it is not', async () => {
    const doubtful = post({ id: 11, status: 'needs_check', locked: true, targets: [target({ id: 4, status: 'needs_check', error: 'The network did not confirm the post.', error_code: 'interrupted' })] })
    const screen = await track({ canDecide: true, list: [doubtful] })
    await screen.click(document.querySelector('[data-social-post-id="11"]'), 'the post row')
    assert.ok(screen.button('Yes, it is there')?.hasAttribute('disabled'), 'no link yet, so no "yes"')
    await screen.click(screen.button('No, it is not there'), 'the no button')
    assert.match(document.querySelector('[role="alertdialog"]')?.textContent ?? '', /trying again will post it a second time/)
    assert.ok(!screen.calls.some((c) => c[0] === 'resolve'), 'nothing is said until it is confirmed')
    await screen.click([...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'I checked, it is not there'), 'the confirm button')
    assert.deepEqual(screen.calls.find((c) => c[0] === 'resolve')?.slice(1), [11, 4, { result: 'not_published', confirm: true }])
  })
})

describe('the states of the screen', () => {
  it('shows a screen of its own, not a broken one, to a role that has no access', async () => {
    const screen = await track({ accountsFail: new ApiError('This action is unauthorized.', 403) })
    assert.match(screen.text(), /Your role does not have access to Social Media Publishing/)
    assert.ok(!screen.button('New post'))
  })

  it('offers Try again when the screen could not load, and does not show a status code', async () => {
    const screen = await track({ accountsFail: new ApiError('API Error: 500 Internal Server Error', 500) })
    assert.match(screen.text(), /Social Media Publishing could not be loaded/)
    assert.match(screen.text(), /The server had a problem/)
    assert.doesNotMatch(screen.text(), /500/)
    assert.ok(screen.button('Try again'))
  })

  it('says there are no posts yet, and offers to write one', async () => {
    const screen = await track({ list: [] })
    assert.match(screen.text(), /No posts yet/)
    assert.ok([...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'New post').length >= 2, 'one in the header and one in the empty state')
  })
})

describe('the posts list', () => {
  const rows = [post({ id: 5, status: 'draft', message: 'Open day on Saturday' }), post({ id: 6, status: 'approved', message: 'Webinar tomorrow' }), post({ id: 7, status: 'failed', message: 'Alumni meet', targets: [target({ status: 'failed', error: 'The permission to publish ended.', error_code: 'token_expired' })] })]

  it('shows the server\'s count on every status tab', async () => {
    const screen = await track({ list: rows })
    const tab = (label: string) => [...document.querySelectorAll('[aria-label="Filter by status"] button')].find((b) => b.textContent?.startsWith(label))?.textContent
    assert.equal(tab('All'), 'All3')
    assert.equal(tab('Drafts'), 'Drafts1')
    assert.equal(tab('Waiting for approval'), 'Waiting for approval1')
    assert.ok(screen.text().includes('Open day on Saturday'))
  })

  it('asks the server for one status when a tab is chosen, and for the words typed in the search box', async () => {
    const screen = await track({ list: rows })
    const failedTab = [...document.querySelectorAll('[aria-label="Filter by status"] button')].find((b) => b.textContent?.startsWith('Failed'))
    await screen.click(failedTab, 'the Failed tab')
    const asked = screen.calls.filter((c) => c[0] === 'posts').map((c) => c[1] as { status: string })
    assert.equal(asked[asked.length - 1].status, 'failed')
    assert.ok(screen.text().includes('Alumni meet') && !screen.text().includes('Open day on Saturday'))
  })

  it('shows a failed post\'s first reason in the row, and offers Clear filters when nothing matches', async () => {
    const screen = await track({ list: rows })
    assert.match(screen.text(), /Facebook: The permission to publish ended\./)
    const search = document.querySelector('input[type="search"]') as HTMLInputElement
    const React = screen.React
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(search, 'zzzz')
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await new Promise((r) => setTimeout(r, 450))
    await screen.settle()
    assert.match(screen.text(), /Nothing matches these filters/)
    await screen.click(screen.button('Clear filters'), 'Clear filters')
    assert.ok(screen.text().includes('Open day on Saturday'))
  })
})

describe('starting and leaving the composer', () => {
  it('opens the composer in place of the screen, hands it the post being edited, and comes back to the drawer', async () => {
    const screen = await track({ canDecide: true, list: [post({ id: 5, status: 'draft' })] }, { withComposer: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    await screen.click(screen.button('Edit'), 'Edit')
    assert.ok(document.querySelector('[data-testid="composer"]'), 'the composer is on screen')
    assert.ok(!document.querySelector('h1'), 'the screen\'s own header is gone while a post is written')
    assert.equal((screen.composerProps[0] as { post: { id: number } }).post.id, 5)
    await screen.click(screen.button('Back'), 'Back')
    assert.ok(!document.querySelector('[data-testid="composer"]'))
    assert.ok(dialogTitle(screen), 'the drawer of the post is open again')
  })

  it('starts a new post with no post and no date from the header button', async () => {
    const screen = await track({ canDecide: true }, { withComposer: true })
    await screen.click(document.querySelector('header button'), 'New post')
    const props = screen.composerProps[0] as { post: unknown; initialPlannedFor: unknown; accounts: unknown[] }
    assert.equal(props.post, null)
    assert.equal(props.initialPlannedFor, null)
    assert.equal(props.accounts.length, 1)
  })
})

function dialogTitle(screen: Opened) {
  return screen.dialog()?.textContent?.includes('Written by')
}

describe('the calendar', () => {
  const item = (overrides: Partial<SocialCalendarItem> = {}): SocialCalendarItem => {
    const { events: _events, ...base } = post({ id: 21, status: 'scheduled', scheduled_for: iso(60 * 24 * 3) })
    void _events
    return { ...base, at: iso(60 * 24 * 3), at_kind: 'scheduled', ...overrides }
  }

  it('asks the server for the six weeks on screen and sends the chosen network', async () => {
    const screen = await track({ canDecide: true, calendar: [item()] }, { mode: 'calendar' })
    const first = screen.calls.find((c) => c[0] === 'calendar')?.[1] as { from: string; to: string; platforms?: string[] }
    assert.ok(first, 'the calendar was asked for')
    const days = (new Date(first.to).getTime() - new Date(first.from).getTime()) / 86_400_000
    assert.ok(days > 41 && days < 43, `six weeks, got ${days} days`)
    assert.equal(first.platforms, undefined, 'no filter yet')
  })

  it('draws a post as a chip with its words, and opens the drawer when the chip is clicked', async () => {
    const screen = await track({ canDecide: true, calendar: [item({ message: 'Webinar on careers' })], list: [post({ id: 21, status: 'scheduled', scheduled_for: iso(60 * 24 * 3) })] }, { mode: 'calendar' })
    const chip = document.querySelector('[data-social-post-id="21"]')
    assert.ok(chip, `the chip is on the calendar: ${screen.text().slice(0, 300)}`)
    assert.match(chip?.textContent ?? '', /Webinar on careers/)
    await screen.click(chip, 'the chip')
    assert.ok(screen.dialog(), 'the drawer opened')
  })

  it('asks again when the window regains focus, so a published or failed result appears without a reload', async () => {
    const screen = await track({ canDecide: true, calendar: [] }, { mode: 'calendar' })
    const asked = () => screen.calls.filter((c) => c[0] === 'calendar').length
    const before = asked()
    await new Promise((resolve) => setTimeout(resolve, 1100)) // two refreshes less than a second apart count as one
    await screen.React.act(async () => { window.dispatchEvent(new dom.window.Event('focus')) })
    await screen.settle()
    assert.equal(asked(), before + 1)
  })
})

describe('a page that is no longer there', () => {
  it('goes back to the last page that exists when the page being read has been emptied (the last post of it was deleted)', async () => {
    const only = post({ id: 41, message: 'The one post left', status: 'draft' })
    const answer = (items: SocialPost[], total: number, page: number, lastPage: number) => ({ status: 1, data: { items, total, page, last_page: lastPage, counts: COUNTS } })
    const asked: number[] = []
    const screen = await track({
      list: [only],
      postsAnswer: (query) => { asked.push(query.page ?? 1); return Promise.resolve(query.page === 2 ? answer([], 1, 2, 1) : answer([only], 21, 1, 2)) },
    })
    await screen.click(screen.button('Next'), 'Next')
    await screen.settle()
    assert.deepEqual(asked.slice(-3), [1, 2, 1], 'page 2 came back empty, so page 1 was asked for again')
    assert.ok(screen.text().includes('The one post left'), 'the list shows the post, not an empty state')
    assert.doesNotMatch(screen.text(), /No posts yet|Nothing matches/)
  })
})

describe('only the newest answer fills the list', () => {
  it('drops a slow answer to an earlier question that arrives after the answer to a later one', async () => {
    const slow = post({ id: 31, message: 'Slow answer to All', status: 'draft' })
    const fast = post({ id: 32, message: 'Fast answer to Failed', status: 'failed', targets: [target({ status: 'failed', error: 'Nope', error_code: 'other' })] })
    const answer = (items: SocialPost[]) => ({ status: 1, data: { items, total: items.length, page: 1, last_page: 1, counts: COUNTS } })
    let releaseSlow: () => void = () => undefined
    const screen = await track({
      list: [slow, fast],
      postsAnswer: (query) => (query.status ? Promise.resolve(answer([fast])) : new Promise((resolve) => { releaseSlow = () => resolve(answer([slow])) })),
    })
    const failedTab = [...document.querySelectorAll('[aria-label="Filter by status"] button')].find((b) => b.textContent?.startsWith('Failed'))
    await screen.click(failedTab, 'the Failed tab')
    assert.ok(screen.text().includes('Fast answer to Failed'), 'the newer answer is on screen')
    await screen.React.act(async () => { releaseSlow() })
    await screen.settle()
    assert.ok(screen.text().includes('Fast answer to Failed'), 'still the newer answer')
    assert.ok(!screen.text().includes('Slow answer to All'), 'the late answer to the old question was dropped')
  })
})

describe('a YouTube post', () => {
  const youtubeTarget = (overrides: Partial<SocialTarget> = {}) => target({ id: 90, connector_id: 8, platform: 'youtube', account_name: 'Acme Channel', ...overrides })
  const video = (overrides: Partial<SocialPost> = {}) => post({
    id: 12, status: 'pending_approval', title: 'Meet our faculty: Dr. Rao', message: 'A short film about teaching with projects.', made_for_kids: false, media: VIDEO, targets: [youtubeTarget()], ...overrides,
  })

  it('starts with its title in the list, with the description under it', async () => {
    await track({ list: [video()], accounts: [...ACCOUNTS, YOUTUBE_ACCOUNT] })
    const row = document.querySelector('[data-social-post-id="12"]')
    const first = row?.querySelector('.line-clamp-2')?.textContent
    assert.equal(first, 'Meet our faculty: Dr. Rao', 'the first words of the row are the title')
    const text = row?.textContent ?? ''
    assert.ok(text.indexOf('A short film about teaching with projects.') > text.indexOf('Meet our faculty: Dr. Rao'), 'the description follows it')
  })

  it('shows the title above the description, the kids answer, and says once that the upload is public', async () => {
    const screen = await track({ canDecide: true, list: [video({ made_for_kids: true })], accounts: [...ACCOUNTS, YOUTUBE_ACCOUNT] })
    await screen.click(document.querySelector('[data-social-post-id="12"]'), 'the post row')
    const drawer = screen.dialog()?.textContent ?? ''
    assert.ok(drawer.indexOf('Meet our faculty: Dr. Rao') >= 0 && drawer.indexOf('Meet our faculty: Dr. Rao') < drawer.indexOf('A short film about teaching'), 'the title comes first')
    assert.match(drawer, /Made for kids: Yes/)
    assert.equal(drawer.split('The video is uploaded as public').length - 1, 1, 'said once')
  })

  it('names the link to a live video "View on YouTube", and a link to any other post "View post"', async () => {
    const live = video({ id: 13, status: 'published', locked: true, targets: [youtubeTarget({ status: 'published', published_at: iso(-30), permalink: 'https://www.youtube.com/watch?v=abc' }), target({ id: 91, status: 'published', published_at: iso(-30), permalink: 'https://example.test/fb' })] })
    const screen = await track({ list: [live], accounts: [...ACCOUNTS, YOUTUBE_ACCOUNT] })
    await screen.click(document.querySelector('[data-social-post-id="13"]'), 'the post row')
    const link = (href: string) => document.querySelector(`[role="dialog"] a[href="${href}"]`)?.textContent ?? ''
    assert.match(link('https://www.youtube.com/watch?v=abc'), /View on YouTube/)
    assert.match(link('https://example.test/fb'), /View post/)
  })

  it('offers the YouTube logo as a filter, and asks the server for YouTube only when it is chosen', async () => {
    const screen = await track({ canDecide: true, accounts: [...ACCOUNTS, YOUTUBE_ACCOUNT], calendar: [] }, { mode: 'calendar' })
    const toggle = document.querySelector('[role="group"][aria-label="Show only one network"] button[title="Show only YouTube"]')
    await screen.click(toggle, 'the YouTube toggle')
    const asked = screen.calls.filter((c) => c[0] === 'calendar').map((c) => c[1] as { platforms?: string[] })
    assert.deepEqual(asked[asked.length - 1].platforms, ['youtube'])
  })

  it('keeps a YouTube channel that needs renewing out of the strip, and says nothing about it', async () => {
    const expired: SocialAccount = { ...YOUTUBE_ACCOUNT, ready: false, publish_status: 'expired', publish_error: 'The permission to publish ended.', needs_reconnect: true }
    await track({ canDecide: true, accounts: [...ACCOUNTS, expired] })
    const strip = document.querySelector('section[aria-label="Connected accounts"]')
    assert.ok(strip, 'the strip is there')
    assert.equal(strip.querySelectorAll('li button').length, 1, 'only the account that can publish is a tile')
    assert.ok(!/Channel|Renew|publish/i.test(strip.textContent ?? ''), 'and nothing is said about the other one')
    assert.ok(!strip.querySelector('[data-accounts-notice]'), 'no notice row')
  })

  it('speaks about connectors in the strip only when no account can publish at all', async () => {
    const off: SocialAccount = { ...YOUTUBE_ACCOUNT, ready: false, publish_status: null }
    await track({ canDecide: true, accounts: [off] })
    const line = document.querySelector('section[aria-label="Connected accounts"] [data-accounts-notice]')
    assert.equal(line?.textContent?.replace('Open Connectors', ''), 'No account can publish yet.')
    assert.ok(line?.querySelector('a[href="/ingestion"]'), 'an administrator is given the way to the Connectors screen')
    assert.equal(document.querySelectorAll('section[aria-label="Connected accounts"] li button').length, 0, 'the line takes the place of the tiles')
    await current?.close()
    current = null
    await track({ canDecide: false, accounts: [off] })
    const writerLine = document.querySelector('section[aria-label="Connected accounts"] [data-accounts-notice]')
    assert.equal(writerLine?.textContent, 'No account can publish yet. Ask an administrator to switch publishing on.')
    assert.ok(!writerLine?.querySelector('a'), 'a writer cannot fix it, so no link')
  })
})

describe('approving and sending in one step', () => {
  it('sends the hash of the content that was read with the one-step schedule', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    const when = document.querySelector('#social-send-at') as HTMLInputElement
    const React = screen.React
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')?.set?.call(when, '2099-01-12T10:30')
      when.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await screen.click(screen.button('Schedule'), 'Schedule')
    const release = screen.calls.find((c) => c[0] === 'release')
    assert.equal(release?.[1], 5)
    assert.equal(release?.[3], 'hash-of-5', 'the hash the approver read travels with it')
  })

  it('sends the same hash with Publish now', async () => {
    const screen = await track({ canDecide: true })
    await screen.click(document.querySelector('[data-social-post-id="5"]'), 'the post row')
    await screen.click(screen.button('Publish now'), 'Publish now')
    await screen.click([...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'Publish now'), 'the confirm button')
    const release = screen.calls.find((c) => c[0] === 'release')
    assert.deepEqual([release?.[1], release?.[2], release?.[3]], [5, 'now', 'hash-of-5'])
  })
})
