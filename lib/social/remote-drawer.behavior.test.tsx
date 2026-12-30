import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real post drawer, rendered in jsdom with `socialService` replaced by a script, for a post that is already live: "Delete from <network>" asks first and then shows the post the
// server returned, the reason an account cannot be changed is written next to a link to open it, and "Edit published text" lists what happened on each account. Nothing is sent to a
// network: there is no network in this file.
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

import type { SocialAccount, SocialEditResult, SocialPost, SocialRemote, SocialTarget, SocialViewer } from '@/services/social'
import { ApiError } from '@/services/core'
import { makeAccount, makePost, makeTarget } from './workspace-test-kit'

const CAN: SocialRemote = { can_remove: true, can_edit: true, why_not: null }
const INSTAGRAM_WHY = 'Instagram does not let other apps change or delete a post. Open it in Instagram.'
const CANNOT: SocialRemote = { can_remove: false, can_edit: false, why_not: INSTAGRAM_WHY }

const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }
const context = { token: 't', subInstituteId: '1', syear: '2026', userId: '7', organizationId: '1', orgType: 'school', profileId: '1' }
const accounts: SocialAccount[] = [
  makeAccount({ id: 1, platform: 'facebook_page', name: 'Triz Academy' }),
  makeAccount({ id: 2, platform: 'instagram_business', name: 'trizacademy' }),
  makeAccount({ id: 3, platform: 'linkedin', name: 'Triz Ltd' }),
]

const live = (id: number, connector: number, platform: SocialTarget['platform'], name: string, remote: SocialRemote, permalink: string): SocialTarget =>
  makeTarget({ id, connector_id: connector, platform, account_name: name, status: 'published', published_at: '2027-01-12T05:00:00Z', permalink, remote })
const linkedin = () => live(11, 3, 'linkedin', 'Triz Ltd', CAN, 'https://linkedin.example/p/1')
const facebook = () => live(12, 1, 'facebook_page', 'Triz Academy', CAN, 'https://facebook.example/p/1')
const instagram = () => live(13, 2, 'instagram_business', 'trizacademy', CANNOT, 'https://instagram.example/p/1')
const published = (targets: SocialTarget[], patch: Partial<SocialPost> = {}): SocialPost =>
  makePost({ id: 41, message: 'Open day on Saturday', status: 'published', content_hash: 'h', locked: true, deletable: false, created_by_name: 'Maya', targets, events: [], ...patch })

type Call = [string, ...unknown[]]
const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => {
  for (const screen of mounted.splice(0)) await screen.close().catch(() => {})
})

async function mount(options: { post: SocialPost; viewer?: SocialViewer; removeFails?: ApiError; editFails?: ApiError; editResults?: SocialEditResult[] }) {
  const { socialService } = await import('@/services/social')
  const { SocialPostDrawer } = await import('@/components/domain/crm/social/social-post-drawer')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')

  // What "the server" holds: the actions below change it and answer with it, exactly as the real routes answer with the post.
  let held = options.post
  const calls: Call[] = []
  const changed: (SocialPost | null)[] = []
  const toasts: string[] = []
  const svc = socialService as unknown as Record<string, unknown>
  svc.post = async () => ({ status: 1, data: held })
  svc.removeTarget = async (_c: unknown, id: number, targetId: number) => {
    calls.push(['removeTarget', id, targetId])
    if (options.removeFails) throw options.removeFails
    const targets = held.targets.map((entry) => (entry.id === targetId ? { ...entry, status: 'removed' as const } : entry))
    const everyone = targets.every((entry) => entry.status === 'removed')
    held = { ...held, targets, status: everyone ? 'removed' : 'published', events: [...(held.events ?? []), { action: 'removed', detail: 'Deleted from LinkedIn.', by: 'Dev', at: '2027-01-12T06:00:00Z', target_id: targetId }] }
    return { status: 1, data: held, message: 'Deleted from LinkedIn.' }
  }
  svc.editPublished = async (_c: unknown, id: number, message: string) => {
    calls.push(['editPublished', id, message])
    if (options.editFails) throw options.editFails
    held = { ...held, message }
    return { status: 1, data: held, results: options.editResults ?? [] }
  }

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 25)) })
  await React.act(async () => {
    root.render(React.createElement(SocialPostDrawer, {
      postId: 41, preview: null, context, viewer: options.viewer ?? admin, accounts, now: new Date('2027-01-12T10:00:00Z'),
      onClose: () => {}, onChanged: (post: SocialPost | null) => { changed.push(post) }, onEdit: () => {}, onDuplicate: () => {}, onNotify: (message: string) => { toasts.push(message) }, restoreFocus: () => null,
    }))
  })
  await settle()

  const button = (label: string, within: ParentNode = document.body) => [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  const click = async (el: Element | null | undefined, what = 'element') => { assert.ok(el, `${what} not found in: ${(document.body.textContent ?? '').slice(0, 800)}`); await React.act(async () => { (el as HTMLElement).click() }); await settle() }
  const setValue = async (el: HTMLTextAreaElement, value: string) => {
    await React.act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  let ended = false
  const screen = {
    calls, changed, toasts, button, click, setValue, settle,
    text: () => document.body.textContent ?? '',
    dialog: () => document.querySelector('[role="alertdialog"]'),
    alert: () => document.querySelector('[role="alert"]'),
    textarea: () => document.querySelector('textarea') as HTMLTextAreaElement | null,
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

describe('the drawer of a post that is live: delete from an account', () => {
  it('asks first, then deletes from that account and shows the post the server returned', async () => {
    const screen = await mount({ post: published([linkedin()]) })
    const ask = screen.button('Delete from LinkedIn')
    assert.ok(ask, 'an administrator is offered it on the live account')

    await screen.click(ask)
    assert.deepEqual(screen.calls, [], 'nothing is sent before the question is answered')
    const dialog = screen.dialog()
    assert.ok(dialog, 'the question is open')
    assert.match(dialog.textContent ?? '', /Delete this post from LinkedIn\?/)
    assert.match(dialog.textContent ?? '', /It is removed from Triz Ltd for everyone\. This cannot be undone from here; our history keeps a record\. To post it again, use Duplicate\./)

    await screen.click(screen.button('Delete from LinkedIn', dialog as ParentNode), 'the confirm button')
    assert.deepEqual(screen.calls, [['removeTarget', 41, 11]])
    assert.ok(screen.dialog() === null, 'the question is closed')
    assert.ok(!screen.button('Delete from LinkedIn'), 'the account has nothing left to delete')
    assert.match(screen.text(), /Removed/, 'the post and the account both say Removed')
    assert.match(screen.text(), /Deleted from the account\. The history below keeps a record\./)
    assert.match(screen.text(), /Dev deleted it from LinkedIn/, 'the history shows the line the server wrote')
    assert.equal(screen.changed[screen.changed.length - 1]?.status, 'removed', 'the lists are told what the server returned')
    assert.deepEqual(screen.toasts, ['Deleted from LinkedIn.'])
    assert.ok(!screen.button('Edit published text'), 'a removed post has no words to change')
    await screen.close()
  })

  it('sends nothing when the question is cancelled', async () => {
    const screen = await mount({ post: published([linkedin()]) })
    await screen.click(screen.button('Delete from LinkedIn'))
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode), 'Cancel')
    assert.deepEqual(screen.calls, [])
    assert.ok(screen.button('Delete from LinkedIn'), 'the account is still live and still offers it')
    assert.ok(document.activeElement === screen.button('Delete from LinkedIn'), 'focus is back on the button that asked')
    await screen.close()
  })

  it('shows the network\'s own words when it refuses, and the account stays live', async () => {
    const screen = await mount({ post: published([linkedin()]), removeFails: new ApiError('LinkedIn refused: the post is already gone.', 422) })
    await screen.click(screen.button('Delete from LinkedIn'))
    await screen.click(screen.button('Delete from LinkedIn', screen.dialog() as ParentNode))
    assert.match(screen.alert()?.textContent ?? '', /LinkedIn refused: the post is already gone\./)
    assert.ok(screen.button('Delete from LinkedIn'), 'still live')
    await screen.close()
  })

  it('keeps the post "published" while another account still has it, and says why Instagram cannot be changed with a link to open it', async () => {
    const screen = await mount({ post: published([linkedin(), instagram()]) })
    assert.equal([...document.querySelectorAll('button')].filter((b) => b.textContent?.trim().startsWith('Delete from')).length, 1, 'only the account the network allows')
    assert.match(screen.text(), /Instagram does not let other apps change or delete a post\. Open it in Instagram\./)
    const open = [...document.querySelectorAll('a')].find((a) => a.textContent?.includes('Open it'))
    assert.ok(open, 'the link is named Open it')
    assert.equal(open.getAttribute('href'), 'https://instagram.example/p/1')
    assert.ok(![...document.querySelectorAll('a')].some((a) => a.getAttribute('href') === 'https://instagram.example/p/1' && a !== open), 'one link to the post, not two')

    await screen.click(screen.button('Delete from LinkedIn'))
    await screen.click(screen.button('Delete from LinkedIn', screen.dialog() as ParentNode))
    assert.equal(screen.changed[screen.changed.length - 1]?.status, 'published', 'a mix stays published')
    await screen.close()
  })

  it('offers a writer neither Delete nor Edit published text, but still says why an account cannot be changed', async () => {
    const screen = await mount({ post: published([linkedin(), instagram()]), viewer: writer })
    assert.ok(![...document.querySelectorAll('button')].some((b) => b.textContent?.trim().startsWith('Delete from')))
    assert.ok(!screen.button('Edit published text'))
    assert.match(screen.text(), /Open it in Instagram\./)
    await screen.close()
  })
})

describe('the drawer of a post that is live: edit published text', () => {
  const results: SocialEditResult[] = [
    { target_id: 11, platform: 'linkedin', account_name: 'Triz Ltd', outcome: 'updated', message: null },
    { target_id: 12, platform: 'facebook_page', account_name: 'Triz Academy', outcome: 'failed', message: 'The permission to publish ended.' },
    { target_id: 13, platform: 'instagram_business', account_name: 'trizacademy', outcome: 'skipped', message: INSTAGRAM_WHY },
  ]

  it('names the button after the accounts that take the words, then lists what happened on each account', async () => {
    const screen = await mount({ post: published([linkedin(), facebook(), instagram()]), editResults: results })
    assert.equal(screen.textarea(), null, 'the panel is closed until it is asked for')
    await screen.click(screen.button('Edit published text'))
    const field = screen.textarea()
    assert.ok(field, 'the panel is open')
    assert.equal(field.value, 'Open day on Saturday', 'it starts from the words that are live')
    const send = screen.button('Update on LinkedIn and Facebook')
    assert.ok(send, 'named after the editable accounts, not Instagram')
    assert.equal((send as HTMLButtonElement).disabled, true, 'nothing to send until the words change')
    assert.match(screen.text(), /These are the words that are live now/)

    await screen.setValue(field, 'Open day on Sunday')
    assert.equal((screen.button('Update on LinkedIn and Facebook') as HTMLButtonElement).disabled, false)
    await screen.click(screen.button('Update on LinkedIn and Facebook'))

    assert.deepEqual(screen.calls, [['editPublished', 41, 'Open day on Sunday']])
    assert.equal(screen.textarea(), null, 'the panel closes once the server has answered')
    const list = document.querySelector('[role="status"]')
    assert.ok(list, 'the answer is in a live region')
    const text = list.textContent ?? ''
    assert.match(text, /The new words are live on LinkedIn\. 2 accounts were not changed\./)
    assert.match(text, /LinkedIn Triz Ltd\s*Updated/)
    assert.match(text, /Facebook Triz Academy\s*Not updated\s*The permission to publish ended\./)
    assert.match(text, /Instagram trizacademy\s*Skipped\s*Instagram does not let other apps change or delete a post\./)
    assert.match(screen.text(), /Open day on Sunday/, 'the drawer shows the post the server returned')
    assert.deepEqual(screen.toasts, ['The new words are live on LinkedIn. 2 accounts were not changed.'])
    assert.ok(document.activeElement === screen.button('Edit published text'), 'focus is back on the button that opened the panel')
    await screen.close()
  })

  it('keeps the panel and the typed words open, with the server\'s sentence, when it refuses', async () => {
    const screen = await mount({ post: published([linkedin()]), editFails: new ApiError('The post is still being sent. Wait until it has finished, then change it.', 409) })
    await screen.click(screen.button('Edit published text'))
    await screen.setValue(screen.textarea() as HTMLTextAreaElement, 'Open day on Sunday')
    await screen.click(screen.button('Update on LinkedIn'))
    assert.match(screen.alert()?.textContent ?? '', /still being sent/)
    assert.equal(screen.textarea()?.value, 'Open day on Sunday', 'nothing the person typed is lost')
    await screen.close()
  })

  it('does not offer it for a post where no account can take new words', async () => {
    const screen = await mount({ post: published([instagram()]) })
    assert.ok(!screen.button('Edit published text'))
    await screen.close()
  })
})
