import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real Social Posts screen rendered in jsdom with a scripted service: who is offered Approve, and that approval sends the content that was read.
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

const post = {
  id: 5, message: 'Admissions are open.', link_url: null, image_url: null, status: 'pending_approval', content_hash: 'hash-1', decision_note: null,
  created_by: 9, created_by_name: 'Writer', approved_by_name: null, approved_at: null, scheduled_for: null, created_at: null,
  targets: [{ id: 1, connector_id: 3, platform: 'facebook_page', account_name: 'Acme', status: 'pending', permalink: null, published_at: null, error: null }],
  events: [],
}

async function open(canDecide: boolean) {
  window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: 1, user_id: 1 }))
  const { socialService } = await import('@/services/social')
  const { SocialPostsView } = await import('@/components/domain/crm/social-posts-view')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const acted: unknown[][] = []
  const svc = socialService as unknown as Record<string, unknown>
  svc.accounts = async () => ({ status: 1, user_id: 1, can_decide: canDecide, require_second_approver: false, data: [{ id: 3, platform: 'facebook_page', name: 'Acme', account_name: 'Acme', ready: true, publish_status: 'granted', publish_error: null }] })
  svc.posts = async () => ({ status: 1, data: { items: [post], total: 1, page: 1, last_page: 1 } })
  svc.post = async () => ({ status: 1, data: post })
  svc.act = async (...args: unknown[]) => { acted.push(args.slice(1)); return { status: 1, data: { ...post, status: 'approved' } } }

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  await React.act(async () => { root.render(React.createElement(SocialPostsView)) })
  await settle()
  const button = (label: string) => [...document.querySelectorAll('button')].find((b) => (label.endsWith('.') ? b.textContent?.trim().startsWith(label) : b.textContent?.trim() === label))
  const click = async (el: Element | undefined) => { assert.ok(el, document.body.textContent ?? ''); await React.act(async () => { (el as HTMLElement).click() }); await settle() }
  await click(button('Admissions are open.'))
  return { button, click, acted, close: async () => { await React.act(async () => root.unmount()); host.remove() } }
}

describe('Social Posts screen', () => {
  it('offers no decision to someone who may not decide', async () => {
    const screen = await open(false)
    assert.ok(!screen.button('Approve'))
    assert.ok(!screen.button('Publish now'))
    await screen.close()
  })

  it('approves exactly the content that was opened', async () => {
    const screen = await open(true)
    await screen.click(screen.button('Approve'))
    assert.deepEqual(screen.acted, [[5, 'approve', { content_hash: 'hash-1' }]])
    await screen.close()
  })
})
