import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real Social Posts screen rendered in jsdom with a scripted service: who is offered which decision, and that approval sends the content that was read or just saved.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
const domGlobals = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML\w*Element|SVG\w*Element|Element|Node|Document|DocumentFragment|ShadowRoot|\w*Event|MutationObserver|DOMRect|CSSStyleDeclaration|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|getSelection|NodeFilter|TreeWalker|Range|Selection|DOMParser|XMLSerializer|AbortController|AbortSignal|Text|Comment|Attr|NodeList|HTMLCollection|DOMTokenList|localStorage|sessionStorage)$/.test(n))
for (const name of domGlobals) {
  const v = (dom.window as unknown as Record<string, unknown>)[name]
  if (v !== undefined) Object.defineProperty(globalThis, name, { value: v, configurable: true, writable: true })
}
class NoopObserver { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { ResizeObserver: NoopObserver, IntersectionObserver: NoopObserver })

const post = {
  id: 5, message: 'Admissions are open.', link_url: null, image_url: null, status: 'pending_approval', content_hash: 'hash-1', decision_note: null,
  created_by: 9, created_by_name: 'Writer', approved_by_name: null, approved_at: null, scheduled_for: null, created_at: null,
  targets: [{ id: 1, connector_id: 3, platform: 'facebook_page', account_name: 'Acme', status: 'pending', permalink: null, published_at: null, error: null }],
  events: [],
}

const accounts = [
  { id: 3, platform: 'facebook_page', name: 'Acme', account_name: 'Acme', ready: true, publish_status: 'granted', publish_error: null },
  { id: 4, platform: 'youtube', name: 'Acme TV', account_name: 'Acme TV', ready: false, publish_status: null, publish_error: null },
]

async function screen(canDecide: boolean, { secondApprover = false, fail }: { secondApprover?: boolean; fail?: 'approveSchedule' } = {}) {
  window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: 1, user_id: 1 }))
  const { socialService } = await import('@/services/social')
  const { SocialPostsView } = await import('@/components/domain/crm/social-posts-view')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const calls: unknown[][] = []
  const svc = socialService as unknown as Record<string, unknown>
  const saved = { ...post, id: 8, message: 'New news', status: 'draft', content_hash: 'hash-new', created_by: 1 }
  svc.accounts = async () => ({ status: 1, user_id: 1, can_decide: canDecide, require_second_approver: secondApprover, max_video_mb: 200, data: accounts })
  svc.posts = async () => ({ status: 1, data: { items: [post], total: 1, page: 1, last_page: 1 } })
  svc.postsBetween = async () => ({ status: 1, data: { items: [{ ...post, scheduled_for: new Date().toISOString() }], total: 1, page: 1, last_page: 1 } })
  svc.post = async (_: unknown, id: number) => ({ status: 1, data: id === 8 ? saved : post })
  svc.create = async (_: unknown, input: unknown) => { calls.push(['create', input]); return { status: 1, data: saved } }
  svc.act = async (...args: unknown[]) => { calls.push(args.slice(1)); return { status: 1, data: { ...post, status: 'approved' } } }
  svc.approveSchedule = async (...args: unknown[]) => {
    calls.push(['approve-schedule', ...args.slice(1)])
    if (fail === 'approveSchedule') throw new Error('The account is not ready.')
    return { status: 1, data: { ...saved, status: 'scheduled', scheduled_for: args[3] } }
  }

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  await React.act(async () => { root.render(React.createElement(SocialPostsView)) })
  await settle()
  const dialog = () => document.querySelector('[role="dialog"]')
  // A label ending in "." matches the start of a list row; otherwise the whole label, inside the dialog when one is open.
  const button = (label: string, scope: ParentNode = dialog() ?? document) =>
    [...scope.querySelectorAll('button')].find((b) => (label.endsWith('.') ? b.textContent?.trim().startsWith(label) : b.textContent?.trim() === label))
  const click = async (el: Element | undefined | null) => { assert.ok(el, document.body.textContent ?? ''); await React.act(async () => { (el as HTMLElement).click() }); await settle() }
  const type = async (el: Element | null, value: string) => {
    assert.ok(el)
    const proto = Object.getPrototypeOf(el)
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
      el.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await settle()
  }
  const account = (name: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(name))?.querySelector('input')
  return { button, click, type, account, calls, dialog, open: () => click(button('Admissions are open.')), close: async () => { await React.act(async () => root.unmount()); host.remove() } }
}

describe('Social Posts screen', () => {
  it('offers no decision to someone who may not decide', async () => {
    const view = await screen(false)
    assert.ok(!view.button('Approve & Publish now'))
    assert.ok(view.button('Submit for approval'))
    assert.ok(view.button('Save draft'))
    await view.open()
    assert.ok(!view.button('Approve'))
    assert.ok(!view.button('Publish now'))
    assert.ok(!view.button('Approve & Publish now'))
    await view.close()
  })

  it('approves exactly the content that was opened', async () => {
    const view = await screen(true)
    await view.open()
    await view.click(view.button('Approve'))
    assert.deepEqual(view.calls, [[5, 'approve', { content_hash: 'hash-1' }]])
    await view.close()
  })

  it('shows each account as ready or not, with a way to connect', async () => {
    const view = await screen(true)
    const chips = document.querySelector('section[aria-label="Connected accounts"]')!
    assert.match(chips.textContent!, /Acme.*Ready.*Acme TV.*Not enabled/)
    assert.equal(chips.querySelector('a')!.getAttribute('href'), '/ingestion')
    await view.close()
  })

  it('saves a new post first, then approves and schedules what was saved', async () => {
    const view = await screen(true)
    await view.click(view.account('Facebook: Acme'))
    await view.type(document.querySelector('textarea'), 'New news')
    await view.type(document.querySelector('input[type="datetime-local"]'), '2099-01-02T10:30')
    await view.click(view.button('Approve & Schedule'))
    assert.equal(view.calls[0][0], 'create')
    assert.deepEqual(view.calls[1], ['approve-schedule', 8, 'hash-new', new Date('2099-01-02T10:30').toISOString()])
    assert.match(document.body.textContent!, /Scheduled for /)
    assert.equal(document.querySelector('textarea')!.value, '')
    await view.close()
  })

  it('asks before publishing at once, and opens the saved post if approval fails', async () => {
    const view = await screen(true, { fail: 'approveSchedule' })
    await view.click(view.account('Facebook: Acme'))
    await view.type(document.querySelector('textarea'), 'New news')
    await view.click(view.button('Approve & Publish now'))
    assert.deepEqual(view.calls, [])
    await view.click(view.button('Publish now', document.querySelector('[role="alertdialog"]')!))
    assert.deepEqual(view.calls.map((c) => c[0]), ['create', 'approve-schedule'])
    assert.equal(view.calls[1][3], null)
    assert.match(view.dialog()!.querySelector('[role="alert"]')!.textContent!, /not ready/)
    await view.close()
  })

  it('does not let a writer approve their own post where a second approver is required', async () => {
    const view = await screen(true, { secondApprover: true })
    assert.ok(!view.button('Approve & Publish now'))
    assert.ok(view.button('Submit for approval'))
    await view.close()
  })

  it('asks for YouTube details only when YouTube is chosen', async () => {
    const view = await screen(true)
    assert.ok(!document.body.textContent!.includes('YouTube title'))
    await view.click(view.account('YouTube: Acme TV'))
    await view.type(document.querySelector('textarea'), 'New news')
    assert.match(document.body.textContent!, /YouTube title/)
    assert.match(document.body.textContent!, /made for kids/)
    assert.match(document.body.textContent!, /YouTube needs a video\./)
    assert.equal(view.button('Approve & Publish now')!.disabled, true)
    assert.equal(view.button('Save draft')!.disabled, false)
    await view.close()
  })

  it('shows the month and opens a post from it', async () => {
    const view = await screen(true)
    await view.click(view.button('Calendar'))
    await view.click(document.querySelector('ol button'))
    assert.ok(view.dialog())
    await view.close()
  })
})
