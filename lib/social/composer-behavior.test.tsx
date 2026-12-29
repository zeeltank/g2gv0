import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real composer rendered in jsdom with `socialService` replaced by a script: who is offered what, in which order the calls go, and what the person is told when the server says no.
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
dom.window.Element.prototype.scrollIntoView = () => {}
let objectUrls = 0
Object.assign(URL, { createObjectURL: () => `blob:test/${++objectUrls}`, revokeObjectURL: () => {} })

import type { SocialAccount, SocialPost, SocialPostInput, SocialTarget, SocialViewer } from '@/services/social'

const inDays = (days: number, hour: number) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0, 0) }

// what the accounts answer carries (SocialPlatforms::capabilities on the server)
const caps = {
  facebook_page: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: ['video/mp4', 'video/quicktime'], min_video_seconds: null, max_video_seconds: 2400, max_video_mb: null },
  instagram_business: { text: false, image: true, video: true, link: false, max_chars: 2200, image_types: ['image/jpeg'], video_types: ['video/mp4', 'video/quicktime'], min_video_seconds: 3, max_video_seconds: 900, max_video_mb: 300 },
  linkedin: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: ['video/mp4'], min_video_seconds: 3, max_video_seconds: 1800, max_video_mb: 500 },
  youtube: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null, max_video_mb: null, title: { required: true, max_chars: 100 }, made_for_kids: true },
}
const account = (id: number, platform: SocialAccount['platform'], name: string, patch: Partial<SocialAccount> = {}): SocialAccount => ({
  id, platform, name, account_name: name, ready: true, publish_status: 'granted', publish_error: null, publish_expires_at: null, needs_reconnect: false, capabilities: caps[platform], ...patch,
})
const accounts = [account(1, 'facebook_page', 'Triz Academy'), account(2, 'instagram_business', 'trizacademy'), account(3, 'linkedin', 'Triz Ltd', { ready: false, publish_status: 'expired', needs_reconnect: true })]
const channel = account(5, 'youtube', 'Triz Channel')
const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }
const limits = { max_image_mb: 8, max_video_mb: 200, max_accounts: 10, max_chars: 3000 }
const context = { token: 't', subInstituteId: '1', syear: '2026', userId: '7', organizationId: '1', orgType: 'school', profileId: '1' }

const target = (id: number, connector: number, platform: SocialTarget['platform'], name: string, patch: Partial<SocialTarget> = {}): SocialTarget => ({
  id, connector_id: connector, platform, account_name: name, status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null, ...patch,
})
const basePost = (patch: Partial<SocialPost> = {}): SocialPost => ({
  id: 41, message: 'Open day on Saturday', link_url: null, image_url: null, media: null, title: null, made_for_kids: false, status: 'draft', content_hash: 'h', decision_note: null, created_by: 9, created_by_name: 'Maya', approved_by_name: null,
  approved_at: null, scheduled_for: null, planned_for: null, created_at: null, updated_at: null, targets: [target(1, 1, 'facebook_page', 'Triz Academy')], deletable: true, locked: false, ...patch,
})

type Call = [string, ...unknown[]]

// A composer left mounted by a failing test would keep its 30 second clock running and the test process would never end: every screen is closed after its test, pass or fail.
const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => {
  for (const screen of mounted.splice(0)) await screen.close().catch(() => {})
})

async function mount(options: { viewer?: SocialViewer; post?: SocialPost | null; accounts?: SocialAccount[]; failRelease?: Error; failCreate?: Error; releaseStatus?: SocialPost['status'] } = {}) {
  window.localStorage.clear()
  const { socialService } = await import('@/services/social')
  const { SocialComposer } = await import('@/components/domain/crm/social/social-composer')
  const { mediaProbe } = await import('@/components/domain/crm/social/social-media-probe')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')

  const calls: Call[] = []
  const saved: (SocialPost | null)[] = []
  let closed = 0
  const svc = socialService as unknown as Record<string, unknown>
  const built = (id: number, input: SocialPostInput, status: SocialPost['status'] = 'draft'): SocialPost => basePost({
    id, message: input.message, link_url: input.linkUrl || null, status, planned_for: input.plannedFor, created_by: options.viewer?.userId ?? 7, title: input.title ? input.title : null, made_for_kids: input.madeForKids ?? false,
    targets: input.connectorIds.map((connector) => { const a = (options.accounts ?? accounts).find((x) => x.id === connector)!; return target(connector * 10, connector, a.platform, a.name) }),
    media: input.image ? { kind: 'image', url: 'https://cdn.example/new.jpg', mime: input.image.type, size: input.image.size, width: 100, height: 100, duration_ms: null } : null,
  })
  svc.create = async (_c: unknown, input: SocialPostInput) => { calls.push(['create', input]); if (options.failCreate) throw options.failCreate; return { status: 1, data: built(77, input) } }
  svc.update = async (_c: unknown, id: number, input: SocialPostInput) => { calls.push(['update', id, input]); return { status: 1, data: built(id, input) } }
  svc.release = async (_c: unknown, id: number, when: string, approverHash?: string | null) => {
    calls.push(approverHash ? ['release', id, when, approverHash] : ['release', id, when])
    if (options.failRelease) throw options.failRelease
    const status = options.releaseStatus ?? (when === 'now' ? 'published' : 'scheduled')
    return { status: 1, data: basePost({ id, status, scheduled_for: when === 'now' ? null : when, targets: [target(1, 1, 'facebook_page', 'Triz Academy', { status: status === 'published' ? 'published' : 'pending', permalink: status === 'published' ? 'https://facebook.com/p/1' : null })] }) }
  }
  svc.act = async (_c: unknown, id: number, action: string) => { calls.push(['act', id, action]); return { status: 1, data: basePost({ id, status: 'pending_approval' }) } }
  svc.remove = async (_c: unknown, id: number) => { calls.push(['remove', id]); return { status: 1 } }
  svc.post = async (_c: unknown, id: number) => ({ status: 1, data: basePost({ id }) })
  ;(mediaProbe as { read: unknown }).read = async (kind: string) => ({ ok: true, width: 100, height: 100, durationMs: kind === 'video' ? 12_000 : null })

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 25)) })
  let props = {
    post: options.post === undefined ? null : options.post, accounts: options.accounts ?? accounts, viewer: options.viewer ?? admin, limits, context,
    onSaved: (post: SocialPost | null) => { saved.push(post) }, onClose: () => { closed += 1 },
  }
  const show = async () => { await React.act(async () => { root.render(React.createElement(SocialComposer, props)) }) }
  await show()
  await settle()

  const buttons = () => [...document.querySelectorAll('button')]
  const button = (label: string, within: ParentNode = document) => [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  const click = async (el: Element | null | undefined, what = 'element') => { assert.ok(el, `${what} not found in: ${(document.body.textContent ?? '').slice(0, 600)}`); await React.act(async () => { (el as HTMLElement).click() }); await settle() }
  const setValue = async (el: HTMLTextAreaElement | HTMLInputElement, value: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    await React.act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const chooseAccount = (label: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(label))?.querySelector('input[type="checkbox"]') as HTMLInputElement | undefined
  const text = () => document.body.textContent ?? ''
  const dialog = () => document.querySelector('[role="alertdialog"]')
  let ended = false
  const screen = {
    calls, saved, closed: () => closed, button, buttons, click, setValue, chooseAccount, text, dialog, settle,
    textarea: () => document.querySelector('textarea') as HTMLTextAreaElement,
    link: () => document.querySelector('input[type="url"]') as HTMLInputElement,
    fileInput: () => document.querySelector('input[type="file"]') as HTMLInputElement,
    act: React.act,
    /** What the workspace does: hands the composer another `post` (or the same one again). */
    rerender: async (patch: { post: SocialPost | null }) => { props = { ...props, ...patch }; await show(); await settle() },
    close: async () => {
      if (ended) return
      ended = true
      await React.act(async () => root.unmount())
      host.remove()
    },
  }
  mounted.push(screen)
  return screen
}

const tomorrow9 = () => inDays(1, 9)

describe('the composer: an administrator', () => {
  it('schedules a new post in one step: save, then release with the chosen time', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'), 'Facebook account')
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'), 'quick choice')
    await screen.click(screen.button('Schedule post'), 'Schedule post')

    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'release'])
    const input = screen.calls[0][1] as SocialPostInput
    assert.equal(input.message, 'Open day on Saturday')
    assert.deepEqual(input.connectorIds, [1])
    assert.equal(input.plannedFor, tomorrow9().toISOString())
    assert.deepEqual(screen.calls[1], ['release', 77, tomorrow9().toISOString()])
    assert.equal(screen.saved.length, 2, 'the workspace is told after the save and after the release')
    assert.match(screen.text(), /Scheduled for/)
    assert.ok(screen.button('Done') && screen.button('Write another post'))
    await screen.click(screen.button('Done'))
    assert.equal(screen.closed(), 1)
    await screen.close()
  })

  it('"Write another post" starts an empty post with the same accounts chosen, and the old one stays as it was saved', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Save draft'))
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.click(screen.button('Schedule post'))
    await screen.click(screen.button('Write another post'))
    assert.equal(screen.textarea().value, '', 'an empty text box')
    assert.equal(screen.chooseAccount('Triz Academy')?.checked, true, 'the account of the last post is chosen again')
    assert.ok(!screen.button('Delete post'), 'and it is a new post, not an edit')
    await screen.setValue(screen.textarea(), 'A second post')
    await screen.click(screen.button('Save draft'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'update', 'release', 'create'], 'a second post is a second create, not an update of the first')
    await screen.close()
  })

  it('publishes now only after a question that names the accounts', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Hello')
    await screen.click([...document.querySelectorAll('input[type="radio"]')].find((r) => (r as HTMLInputElement).value === 'now'), 'Publish now option')
    await screen.click(screen.button('Publish now'), 'big button')
    assert.equal(screen.calls.length, 0, 'nothing is sent before the question is answered')
    assert.match(screen.dialog()?.textContent ?? '', /This goes live at once on Facebook Triz Academy\./)
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode), 'confirm')
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'release'])
    assert.deepEqual(screen.calls[1], ['release', 77, 'now'])
    assert.match(screen.text(), /Published/)
    assert.ok(document.querySelector('a[href="https://facebook.com/p/1"]'), 'the live account has its View post link')
    await screen.close()
  })

  it('a video sent "now" is queued, not published: the server answers scheduled and the panel says it goes out within a minute', async () => {
    const screen = await mount({ releaseStatus: 'scheduled' })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Hello')
    Object.defineProperty(screen.fileInput(), 'files', { value: [new File([new Uint8Array(4096)], 'clip.mp4', { type: 'video/mp4' })], configurable: true })
    await screen.act(async () => { screen.fileInput().dispatchEvent(new Event('change', { bubbles: true })) })
    await screen.settle()
    await screen.click([...document.querySelectorAll('input[type="radio"]')].find((r) => (r as HTMLInputElement).value === 'now'))
    await screen.click(screen.button('Publish now'))
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode))
    assert.deepEqual(screen.calls[1], ['release', 77, 'now'])
    assert.match(screen.text(), /Queued/)
    assert.match(screen.text(), /It goes out within a minute\. You can leave this page/)
    assert.ok(!/Published/.test(screen.text()), 'nothing is called published yet')
    assert.ok(screen.button('Done') && screen.button('Write another post'), 'the same next steps as for a schedule')
    await screen.close()
  })

  it('cancelling the question sends nothing', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Hello')
    await screen.click([...document.querySelectorAll('input[type="radio"]')].find((r) => (r as HTMLInputElement).value === 'now'))
    await screen.click(screen.button('Publish now'))
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    assert.equal(screen.calls.length, 0)
    assert.equal(screen.dialog(), null)
    await screen.close()
  })

  it('is stopped by a second approver rule: only Submit for approval, with the reason', async () => {
    const screen = await mount({ viewer: { ...admin, requireSecondApprover: true } })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Hello')
    assert.ok(screen.button('Submit for approval'))
    assert.ok(!screen.button('Schedule post') && !screen.button('Publish now'))
    assert.ok(![...document.querySelectorAll('input[type="radio"]')].length, 'the Schedule / Publish now choice is not theirs')
    assert.match(screen.text(), /Another administrator must approve this\./)
    assert.match(screen.text(), /Preferred date \(optional\)/)
    assert.equal((screen.button('Submit for approval') as HTMLButtonElement).disabled, false, 'no date is needed to submit')
    await screen.click(screen.button('Submit for approval'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'act'])
    assert.deepEqual(screen.calls[1], ['act', 77, 'submit'])
    await screen.close()
  })

  it('offers Update schedule for a scheduled post and says that a change needs approval again', async () => {
    const when = tomorrow9().toISOString()
    const post = basePost({ status: 'scheduled', scheduled_for: when, created_by: 9 })
    const screen = await mount({ post })
    assert.ok(screen.button('Update schedule'))
    assert.equal((screen.button('Update schedule') as HTMLButtonElement).disabled, true, 'nothing has changed yet')
    assert.match(screen.text(), /Change the time, or something in the post, to update the schedule\./)
    assert.match(screen.text(), /Changing a scheduled post needs approval again/)
    await screen.setValue(screen.textarea(), 'Open day is moved to Sunday')
    await screen.click(screen.button('Update schedule'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['update', 'release'])
    assert.deepEqual(screen.calls[1], ['release', 41, when], 'released with the same time')
    await screen.close()
  })

  it('moving only the time of a scheduled post does not rewrite the post: it goes straight to release', async () => {
    const post = basePost({ status: 'scheduled', scheduled_for: tomorrow9().toISOString(), created_by: 9 })
    const screen = await mount({ post })
    await screen.click(screen.button('Next Monday 9:00 am'))
    await screen.click(screen.button('Update schedule'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['release'])
    await screen.close()
  })
})

describe('the composer: a writer', () => {
  it('submits for approval, and is never offered to schedule or publish', async () => {
    const screen = await mount({ viewer: writer })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    assert.ok(screen.button('Submit for approval'))
    assert.ok(!screen.button('Schedule post') && !screen.button('Publish now'))
    assert.ok(![...document.querySelectorAll('input[type="radio"]')].length, 'no Schedule / Publish now choice')
    await screen.click(screen.button('Submit for approval'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'act'])
    assert.deepEqual(screen.calls[1], ['act', 77, 'submit'])
    assert.match(screen.text(), /Sent for approval/)
    await screen.close()
  })

  it('suggests a date that is saved with the post', async () => {
    const screen = await mount({ viewer: writer })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.button('Submit for approval'))
    assert.equal((screen.calls[0][1] as SocialPostInput).plannedFor, tomorrow9().toISOString())
    await screen.close()
  })
})

describe('the composer: what stops the big button', () => {
  it('Instagram with no photo or video: the button is disabled and the line to fix is named', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    const big = screen.button('Schedule post') as HTMLButtonElement
    assert.equal(big.disabled, true)
    assert.match(screen.text(), /Instagram needs an image or a video\./)
    assert.match(screen.text(), /1 thing to fix before you can send it\./)
    assert.ok(screen.button('Show me'))
    await screen.close()
  })

  it('words over a limit: the exact sentence, and the button waits', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'a'.repeat(2400))
    assert.match(screen.text(), /Instagram allows 2,200 characters; this is 2,400\./)
    assert.match(screen.text(), /2,400 \/ 2,200/)
    assert.equal((screen.button('Schedule post') as HTMLButtonElement).disabled, true)
    await screen.close()
  })

  it('a time that has passed is said plainly, and stops the draft as well as the send', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.setValue(document.querySelector('input[type="date"]') as HTMLInputElement, '2020-01-01')
    assert.match(screen.text(), /has already passed\. Choose a time in the future\./)
    assert.equal((screen.button('Schedule post') as HTMLButtonElement).disabled, true)
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, true, 'a draft waits for a date that makes sense')
    await screen.click(screen.button('Clear'))
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, false, 'clearing the date frees the draft')
  })

  it('"Show me" takes the person to the first thing to fix', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.button('Show me'))
    await screen.act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
    const section = document.querySelector('[data-section="media"]')
    assert.ok(section && section.contains(document.activeElement), 'focus is now in the file section')
    await screen.close()
  })

  it('no account and no words: Save draft waits for words, not for an account', async () => {
    const screen = await mount()
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, true)
    await screen.setValue(screen.textarea(), 'A first thought')
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, false)
    assert.equal((screen.button('Schedule post') as HTMLButtonElement).disabled, true)
    await screen.close()
  })

  it('an account that cannot publish is kept behind one quiet line, is never chosen, and says why in one line when it is pressed', async () => {
    const screen = await mount()
    assert.equal(screen.chooseAccount('Triz Ltd'), undefined, 'not laid out among the cards')
    const toggle = () => document.querySelector('button[aria-expanded]') as HTMLButtonElement
    assert.match(toggle().textContent ?? '', /1 more account is not enabled for publishing/)
    assert.ok(!document.querySelector('[data-accounts-notice]') && !document.querySelector('a[href="/ingestion"]'), 'nothing is said, and there is no link, until someone presses it')
    await screen.click(toggle(), 'the quiet line')
    const box = screen.chooseAccount('Triz Ltd')
    assert.equal(box?.disabled, true)
    assert.equal(box?.checked, false)
    await screen.click(document.querySelector('[data-muted-card]'), 'the muted card')
    assert.equal(screen.chooseAccount('Triz Ltd')?.checked, false, 'pressing it does not choose it')
    assert.equal(document.querySelector('[data-accounts-notice]')?.textContent?.replace('Open Connectors', ''), 'Publishing is off for Triz Ltd. Renew it in Connectors.')
    assert.ok(document.querySelector('[data-accounts-notice] a[href="/ingestion"]'), 'an administrator is given the link')
    await screen.act(async () => { document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true })) })
    assert.ok(!document.querySelector('[data-accounts-notice]'), 'pressing anywhere else takes the line away')
    await screen.click(document.querySelector('[data-muted-card]'), 'the muted card again')
    await screen.click(toggle(), 'Hide')
    assert.ok(!document.querySelector('[data-accounts-notice]') && !screen.chooseAccount('Triz Ltd'), 'hiding the list takes the line and the cards away')
    await screen.close()
    const asWriter = await mount({ viewer: writer })
    await asWriter.click(document.querySelector('button[aria-expanded]'), 'the quiet line')
    await asWriter.click(document.querySelector('[data-muted-card]'), 'the muted card')
    assert.equal(document.querySelector('[data-accounts-notice]')?.textContent, 'Publishing is off for Triz Ltd. Ask an administrator to renew it.')
    assert.ok(!document.querySelector('a[href="/ingestion"]'), 'a writer cannot fix it, so no link')
    await asWriter.close()
  })
})

describe('the composer: Save draft, refusals and leaving', () => {
  it('Save draft keeps the person in the composer and says when it was saved', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Save draft'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create'])
    assert.equal(screen.saved.length, 1)
    assert.equal(screen.closed(), 0)
    assert.match(screen.text(), /Saved \d{1,2}:\d{2}/)
    assert.match(screen.text(), /1 thing to fix before you can send it\./, 'saving does not hide why the big button is still not available (no time was chosen)')
    assert.ok(screen.textarea(), 'the form is still there')
    // a second save of an unchanged post has nothing to do
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, true)
    // and typing again saves with an update, not a second post
    await screen.setValue(screen.textarea(), 'Open day on Sunday')
    await screen.click(screen.button('Save draft'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'update'])
    assert.equal(screen.calls[1][1], 77)
    await screen.close()
  })

  it('Ctrl+S saves the draft', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.act(async () => { screen.textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })) })
    await screen.settle()
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create'])
    await screen.close()
  })

  it('shows the server\'s own sentence when it refuses the send, and says the changes are saved', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ failRelease: new ApiError('Triz Academy cannot publish right now. Renew publishing on the Connectors screen.', 422) })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.button('Schedule post'))
    const alert = document.querySelector('[role="alert"]')
    assert.ok(alert, 'an alert is shown')
    assert.match(alert?.textContent ?? '', /Your changes are saved, but it was not sent\. Triz Academy cannot publish right now\. Renew publishing on the Connectors screen\./)
    assert.equal(screen.saved.length, 1, 'only the save reached the workspace')
    assert.equal(screen.closed(), 0)
    assert.ok(screen.textarea(), 'still in the composer')
    await screen.close()
  })

  it('shows every rule the server lists when it refuses the send, not only the first, and clears them when the person changes something', async () => {
    const { ApiError } = await import('@/services/core')
    const facebook = 'Facebook takes videos up to 40 minutes. This one is 40 minutes 30 seconds.'
    const instagram = 'Instagram takes videos up to 15 minutes. This one is 40 minutes 30 seconds.'
    const linkedin = 'LinkedIn takes videos up to 30 minutes. This one is 40 minutes 30 seconds.'
    const refusal = new ApiError(facebook, 422, undefined, undefined, false, 'facebook_video_long', [
      { code: 'facebook_video_long', platform: 'facebook_page', message: facebook },
      { code: 'instagram_video_long', platform: 'instagram_business', message: instagram },
      { code: 'linkedin_video_long', platform: 'linkedin', message: linkedin },
    ])
    const screen = await mount({ failRelease: refusal })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.button('Schedule post'))
    const alert = document.querySelector('[role="alert"]')
    assert.ok(alert, 'an alert is shown')
    assert.match(alert?.textContent ?? '', /^Your changes are saved, but it was not sent\. 3 things stop it:/)
    assert.deepEqual(Array.from(alert?.querySelectorAll('li') ?? []).map((item) => item.textContent), [facebook, instagram, linkedin], 'every sentence, in the server\'s order')
    await screen.setValue(screen.textarea(), 'Open day on Saturday, 10 am')
    assert.equal(document.querySelector('[role="alert"]'), null, 'changing the post takes the refusal away')
    await screen.close()

    const single = await mount({ failRelease: new ApiError(facebook, 422, undefined, undefined, false, 'facebook_video_long', [{ code: 'facebook_video_long', platform: 'facebook_page', message: facebook }]) })
    await single.click(single.chooseAccount('Triz Academy'))
    await single.setValue(single.textarea(), 'Open day on Saturday')
    await single.click(single.button('Tomorrow 9:00 am'))
    await single.click(single.button('Schedule post'))
    assert.equal(document.querySelector('[role="alert"]')?.textContent, `Your changes are saved, but it was not sent. ${facebook}`, 'one rule: the sentence alone')
    assert.equal(document.querySelectorAll('[role="alert"] li').length, 0)
    await single.close()
  })

  it('shows the server\'s sentence when the save itself is refused (for example a file that is too large)', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ failCreate: new ApiError('The file is larger than this server accepts. Choose a smaller file.', 413) })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Save draft'))
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /The file is larger than this server accepts\. Choose a smaller file\./)
    assert.equal(screen.saved.length, 0)
    await screen.close()
  })

  it('asks before leaving with unsaved changes, and not otherwise', async () => {
    const clean = await mount()
    await clean.click(clean.button('Back'))
    assert.equal(clean.closed(), 1, 'nothing typed: leaves at once')
    await clean.close()

    const screen = await mount()
    await screen.setValue(screen.textarea(), 'Something I wrote')
    await screen.click(screen.button('Back'))
    assert.equal(screen.closed(), 0)
    assert.match(screen.dialog()?.textContent ?? '', /Leave without saving\?/)
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    assert.equal(screen.closed(), 0)
    await screen.click(screen.button('Back'))
    await screen.click(screen.button('Leave without saving', screen.dialog() as ParentNode))
    assert.equal(screen.closed(), 1)
    await screen.close()
  })

  it('guards the browser\'s own "leave this page?" question only while there is something to lose', async () => {
    const question = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
    const screen = await mount()
    assert.equal(question(), false, 'nothing typed')
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Something I wrote')
    assert.equal(question(), true, 'unsaved words')
    await screen.click(screen.button('Save draft'))
    assert.equal(question(), false, 'saved')
    await screen.close()
    assert.equal(question(), false, 'and the guard is removed when the composer goes')
  })

  it('deletes a post after a question, tells the workspace and leaves', async () => {
    const screen = await mount({ post: basePost() })
    await screen.click(screen.button('Delete post'))
    assert.match(screen.dialog()?.textContent ?? '', /Delete this post\?/)
    assert.equal(screen.calls.length, 0)
    await screen.click(screen.button('Delete post', screen.dialog() as ParentNode))
    assert.deepEqual(screen.calls, [['remove', 41]])
    assert.deepEqual(screen.saved, [null])
    assert.equal(screen.closed(), 1)
    await screen.close()
  })

  it('a post that has reached an account is shown read-only with the reason, and no way to send', async () => {
    const screen = await mount({ post: basePost({ status: 'publishing', locked: true }) })
    assert.match(screen.text(), /already on an account, so it can no longer be changed/)
    assert.ok(!screen.button('Save draft') && !screen.button('Schedule post') && !screen.button('Delete post'))
    assert.equal(screen.textarea().disabled, true)
    await screen.close()
  })
})

describe('the composer: YouTube', () => {
  const withChannel = [accounts[0], channel]
  const pickClip = async (screen: Awaited<ReturnType<typeof mount>>, file = new File([new Uint8Array(4096)], 'tour.mp4', { type: 'video/mp4' })) => {
    Object.defineProperty(screen.fileInput(), 'files', { value: [file], configurable: true })
    await screen.act(async () => { screen.fileInput().dispatchEvent(new Event('change', { bubbles: true })) })
    await screen.settle()
  }
  const section = () => document.querySelector('[data-section="youtube"]')
  const titleBox = () => section()?.querySelector('input[type="text"]') as HTMLInputElement
  const radio = (label: string) => [...(section()?.querySelectorAll('input[type="radio"]') ?? [])].find((input) => (input as HTMLInputElement).value === label) as HTMLInputElement

  it('names the account type a channel, and shows YouTube details only while a channel is chosen', async () => {
    const screen = await mount({ accounts: withChannel })
    assert.match(screen.text(), /YouTube channel/, 'the account type is named in sentence case under the name')
    assert.equal(section(), null, 'no channel chosen: no YouTube section')
    await screen.click(screen.chooseAccount('Triz Academy'))
    assert.equal(section(), null, 'a Facebook page alone does not ask for a title')
    await screen.click(screen.chooseAccount('Triz Channel'))
    assert.ok(section(), 'a channel is chosen: the section is here')
    assert.match(section()?.textContent ?? '', /YouTube details/)
    assert.match(section()?.textContent ?? '', /Title \(required\)/)
    assert.match(section()?.textContent ?? '', /0 \/ 100/)
    assert.match(section()?.textContent ?? '', /The video is uploaded as public\. Check it on YouTube afterwards: your channel's own settings can keep it private\./)
    assert.match(section()?.textContent ?? '', /YouTube asks this of every video and may limit comments and ads on videos made for kids\./)
    await screen.click(screen.chooseAccount('Triz Channel'))
    assert.equal(section(), null, 'the channel is taken off: the section goes')
    await screen.close()
  })

  it('"Is this video made for kids?" starts on No and is answered with two radio choices', async () => {
    const screen = await mount({ accounts: withChannel })
    await screen.click(screen.chooseAccount('Triz Channel'))
    assert.equal(radio('No').checked, true)
    assert.equal(radio('Yes').checked, false)
    assert.match(section()?.textContent ?? '', /Is this video made for kids\?/)
    await screen.click(radio('Yes'))
    assert.equal(radio('Yes').checked, true)
    assert.equal(radio('No').checked, false)
    await screen.close()
  })

  it('counts the title, turns the count red past 100, and says what is wrong with < or >', async () => {
    const screen = await mount({ accounts: withChannel })
    await screen.click(screen.chooseAccount('Triz Channel'))
    await screen.setValue(titleBox(), 'Open day')
    assert.match(section()?.textContent ?? '', /8 \/ 100/)
    await screen.setValue(titleBox(), 'x'.repeat(101))
    assert.match(section()?.textContent ?? '', /101 \/ 100/)
    assert.match(section()?.textContent ?? '', /The title is 101 characters; the most is 100\./)
    assert.equal(titleBox().getAttribute('aria-invalid'), 'true')
    await screen.setValue(titleBox(), 'Open <day>')
    assert.match(section()?.textContent ?? '', /Take out the < and > characters: YouTube does not accept them\./)
    await screen.close()
  })

  it('a video post to a channel: the title and the answer are sent with it, then it is released; the checks name what is missing until then', async () => {
    const screen = await mount({ accounts: withChannel })
    await screen.click(screen.chooseAccount('Triz Channel'))
    await screen.setValue(screen.textarea(), 'A walk through our school.')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    assert.ok(screen.button('Schedule post')?.disabled, 'no video and no title yet')
    assert.match(screen.text(), /YouTube needs a video\./)
    assert.match(screen.text(), /YouTube needs a title\./)
    await pickClip(screen)
    await screen.setValue(titleBox(), 'Open day 2027')
    await screen.click(radio('Yes'))
    assert.equal(screen.button('Schedule post')?.disabled, false)
    await screen.click(screen.button('Schedule post'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create', 'release'])
    const input = screen.calls[0][1] as SocialPostInput
    assert.equal(input.title, 'Open day 2027')
    assert.equal(input.madeForKids, true)
    assert.equal(input.video?.name, 'tour.mp4')
    assert.deepEqual(input.connectorIds, [5])
    await screen.close()
  })

  it('a photo is refused at once when YouTube is the only channel chosen, and accepted again when another network is also chosen (its own check then names YouTube)', async () => {
    const screen = await mount({ accounts: withChannel })
    await screen.click(screen.chooseAccount('Triz Channel'))
    await pickClip(screen, new File([new Uint8Array(2048)], 'poster.jpg', { type: 'image/jpeg' }))
    assert.match(screen.text(), /YouTube needs a video \(MP4\), not a photo\. Choose an MP4 file\./)
    assert.equal(screen.text().includes('poster.jpg'), false, 'the photo was not taken')
    await screen.click(screen.chooseAccount('Triz Academy'))
    await pickClip(screen, new File([new Uint8Array(2048)], 'poster.jpg', { type: 'image/jpeg' }))
    assert.match(screen.text(), /poster\.jpg/)
    assert.match(screen.text(), /YouTube needs a video\./)
    await screen.close()
  })

  it('the title and the answer of a saved YouTube post come back into the form, and are sent again unchanged', async () => {
    const saved = basePost({ title: 'Open day 2027', made_for_kids: true, targets: [target(50, 5, 'youtube', 'Triz Channel')], media: { kind: 'video', url: 'https://cdn.example/tour.mp4', mime: 'video/mp4', size: 4096, width: 1920, height: 1080, duration_ms: 90_000 } })
    const screen = await mount({ accounts: withChannel, post: saved })
    assert.equal(titleBox().value, 'Open day 2027')
    assert.equal(radio('Yes').checked, true)
    assert.equal(screen.button('Save draft')?.disabled, true, 'nothing changed: nothing to save')
    await screen.setValue(titleBox(), 'Open day 2028')
    await screen.click(screen.button('Save draft'))
    const input = screen.calls[0][2] as SocialPostInput
    assert.equal(input.title, 'Open day 2028')
    assert.equal(input.madeForKids, true)
    await screen.close()
  })

  it('a post that is WAITING for approval is released with the approver\'s hash; a draft that was just saved needs none', async () => {
    const waiting = basePost({ id: 44, status: 'pending_approval', content_hash: 'hash-44', created_by: 9 })
    const unchanged = await mount({ post: waiting })
    await unchanged.click(unchanged.button('Tomorrow 9:00 am'))
    await unchanged.click(unchanged.button('Schedule post'))
    assert.deepEqual(unchanged.calls, [['release', 44, tomorrow9().toISOString(), 'hash-44']], 'no save was needed, and the hash of what the approver read goes with the release')
    await unchanged.close()

    const edited = await mount({ post: waiting })
    await edited.setValue(edited.textarea(), 'Open day on Sunday')
    await edited.click(edited.button('Tomorrow 9:00 am'))
    await edited.click(edited.button('Schedule post'))
    assert.deepEqual(edited.calls.map((call) => call[0]), ['update', 'release'])
    assert.deepEqual(edited.calls[1], ['release', 44, tomorrow9().toISOString()], 'the post was saved first, so it is a draft again: no hash')
    await edited.close()
  })
})

describe('the composer: the file', () => {
  const pick = async (screen: Awaited<ReturnType<typeof mount>>, file: File) => {
    Object.defineProperty(screen.fileInput(), 'files', { value: [file], configurable: true })
    await screen.act(async () => { screen.fileInput().dispatchEvent(new Event('change', { bubbles: true })) })
    await screen.settle()
  }

  it('a chosen photo is described, previewed, and sent in `image`', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    const file = new File([new Uint8Array(2048)], 'poster.jpg', { type: 'image/jpeg' })
    await pick(screen, file)
    assert.match(screen.text(), /poster\.jpg/)
    assert.match(screen.text(), /100×100 · 2 KB/)
    assert.ok(document.querySelector('img[src^="blob:test/"]'), 'the preview shows the browser\'s own copy')
    await screen.click(screen.button('Tomorrow 9:00 am'))
    await screen.click(screen.button('Save draft'))
    const input = screen.calls[0][1] as SocialPostInput
    assert.equal(input.image, file)
    assert.equal(input.video, null)
    await screen.close()
  })

  it('a file of the wrong type or over the limit is refused at once, in plain words', async () => {
    const screen = await mount()
    await pick(screen, new File(['x'], 'notes.pdf', { type: 'application/pdf' }))
    assert.match(screen.text(), /Choose a JPEG or PNG photo, or an MP4 or MOV video\./)
    await pick(screen, new File([new Uint8Array(9 * 1024 * 1024)], 'big.jpg', { type: 'image/jpeg' }))
    assert.match(screen.text(), /This photo is 9\.0 MB\. The largest allowed is 8 MB\./)
    assert.ok(!document.querySelector('img[src^="blob:test/"]'))
    await screen.close()
  })

  it('Instagram with a PNG is stopped, and Remove takes the file off again', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await pick(screen, new File([new Uint8Array(500)], 'p.png', { type: 'image/png' }))
    assert.match(screen.text(), /Instagram needs a JPEG image\./)
    await screen.click(screen.button('Remove'))
    assert.match(screen.text(), /Instagram needs an image or a video\./)
    await screen.close()
  })

  it('a video that is too long for a chosen network stops the send and names the length', async () => {
    const { mediaProbe } = await import('@/components/domain/crm/social/social-media-probe')
    const screen = await mount()
    ;(mediaProbe as { read: unknown }).read = async () => ({ ok: true, width: 1280, height: 720, durationMs: 17 * 60_000 })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.click(screen.chooseAccount('trizacademy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await pick(screen, new File([new Uint8Array(4096)], 'long.mp4', { type: 'video/mp4' }))
    await screen.click(screen.button('Tomorrow 9:00 am'))
    assert.match(screen.text(), /17:00 · 1280×720|17:00/)
    assert.match(screen.text(), /Instagram takes videos up to 15 minutes\. This one is 17 minutes\./)
    assert.ok(!/Facebook takes videos/.test(screen.text()), 'Facebook has no such limit')
    assert.equal((screen.button('Schedule post') as HTMLButtonElement).disabled, true)
    await screen.click(screen.chooseAccount('trizacademy'))
    assert.equal((screen.button('Schedule post') as HTMLButtonElement).disabled, false, 'without Instagram it can go')
    await screen.close()
  })

  it('shows a real progress bar while the file is sent, and Cancel stops it without saving anything', async () => {
    const { socialService } = await import('@/services/social')
    const { ApiError } = await import('@/services/core')
    const screen = await mount()
    let signal: AbortSignal | undefined
    ;(socialService as unknown as Record<string, unknown>).create = (_c: unknown, _input: unknown, onProgress?: (fraction: number) => void, abort?: AbortSignal) => new Promise((_resolve, reject) => {
      signal = abort
      onProgress?.(0.4)
      abort?.addEventListener('abort', () => reject(new ApiError('The upload was cancelled.', 0)))
    })
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await pick(screen, new File([new Uint8Array(2048)], 'poster.jpg', { type: 'image/jpeg' }))
    await screen.click(screen.button('Save draft'))
    const bar = document.querySelector('[role="progressbar"]')
    assert.ok(bar, 'a progress bar')
    assert.equal(bar?.getAttribute('aria-valuenow'), '40')
    assert.match(screen.text(), /Sending the file… 40%/)
    assert.equal(screen.textarea().disabled, true, 'the form waits while the file goes')
    await screen.click(screen.button('Cancel upload'))
    assert.equal(signal?.aborted, true, 'the request itself was aborted')
    assert.match(screen.text(), /Upload cancelled\. Nothing was saved\./)
    assert.equal(screen.saved.length, 0)
    assert.equal(screen.textarea().disabled, false, 'and the person can go on')
    await screen.close()
  })

  it('taking the file off a saved post sends removeMedia', async () => {
    const post = basePost({ media: { kind: 'image', url: 'https://cdn.example/a.jpg', mime: 'image/jpeg', size: 1000, width: 10, height: 10, duration_ms: null } })
    const screen = await mount({ post })
    await screen.click(screen.button('Remove'))
    await screen.click(screen.button('Save draft'))
    const input = screen.calls[0][2] as SocialPostInput
    assert.equal(input.removeMedia, true)
    assert.equal(input.image, null)
    await screen.close()
  })
})

describe('the composer: when the workspace hands it a post', () => {
  it('keeps the editor when the post it just created comes back as the `post` prop, and starts a fresh one for any other post', async () => {
    const screen = await mount()
    await screen.click(screen.chooseAccount('Triz Academy'))
    await screen.setValue(screen.textarea(), 'Open day on Saturday')
    await screen.click(screen.button('Save draft'))
    assert.deepEqual(screen.calls.map((call) => call[0]), ['create'])
    // the workspace refreshes and passes the saved post (id 77) back in: nothing is wiped
    await screen.setValue(screen.textarea(), 'Open day on Saturday, 10 am')
    await screen.rerender({ post: basePost({ id: 77, message: 'Open day on Saturday' }) })
    assert.equal(screen.textarea().value, 'Open day on Saturday, 10 am', 'what was typed since is still there')
    // a different post: a fresh editor that shows it
    await screen.rerender({ post: basePost({ id: 5, message: 'Another post' }) })
    assert.equal(screen.textarea().value, 'Another post')
    assert.ok(screen.button('Delete post'), 'and it is an edit of that post')
    await screen.close()
  })
})

describe('the composer: what it remembers and what it shows of an old post', () => {
  it('starts a new post with the accounts of last time, per organisation and person, and never for an edit', async () => {
    const first = await mount()
    await first.click(first.chooseAccount('Triz Academy'))
    await first.click(first.chooseAccount('trizacademy'))
    await first.setValue(first.textarea(), 'Hello')
    await first.click(first.button('Save draft'))
    await first.close()
    const stored = window.localStorage.getItem('g2g-social:last-accounts:1:7')
    assert.equal(stored, '[1,2]')

    const { SocialComposer } = await import('@/components/domain/crm/social/social-composer')
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await React.act(async () => {
      root.render(React.createElement(SocialComposer, { post: null, accounts, viewer: admin, limits, context, onSaved: () => {}, onClose: () => {} }))
    })
    const checked = [...host.querySelectorAll('input[type="checkbox"]')].map((box) => (box as HTMLInputElement).checked)
    assert.deepEqual(checked, [true, true], 'the two accounts that can publish; the one that cannot is behind the quiet line')
    await React.act(async () => root.unmount())
    host.remove()

    const edit = await mount({ post: basePost() })
    window.localStorage.setItem('g2g-social:last-accounts:1:7', '[2]')
    assert.equal(edit.chooseAccount('trizacademy')?.checked, false, 'an edit starts from the post, not from the memory')
    await edit.close()
  })

  it('an account that is no longer connected is named, and counts as something to save', async () => {
    const post = basePost({ targets: [target(1, 1, 'facebook_page', 'Triz Academy'), target(2, 99, 'linkedin', 'Old page')] })
    const screen = await mount({ post })
    assert.match(screen.text(), /No longer connected: LinkedIn Old page\. Choose an account and save\./)
    assert.equal((screen.button('Save draft') as HTMLButtonElement).disabled, false)
    await screen.close()
  })

  it('a rejected draft shows the administrator\'s note', async () => {
    const screen = await mount({ post: basePost({ decision_note: 'Please put the date first.' }) })
    assert.match(screen.text(), /An administrator sent this back: Please put the date first\./)
    assert.match(screen.text(), /Written by Maya/)
    await screen.close()
  })
})
