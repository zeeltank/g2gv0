import { strict as assert } from 'node:assert'
import { after, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// Dragging a post on the calendar, without the calendar: the real hook that decides what a drop MEANS. The post is shown at its new time at once and frozen, the server is asked
// (`plan` for a post nobody scheduled, `schedule` for a scheduled one), a refusal puts the post back and says the server's own sentence, and Undo moves it back with the same call.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
for (const name of ['HTMLElement', 'Node', 'Element', 'Event']) {
  Object.defineProperty(globalThis, name, { value: (dom.window as unknown as Record<string, unknown>)[name], configurable: true, writable: true })
}

import type { SocialCalendarItem, SocialPost } from '@/services/social'
import { ApiError } from '@/services/core'
import { makePost, makeTarget } from './workspace-test-kit'

const START = new Date(Date.now() + 3 * 86_400_000)
const TARGET = new Date(START.getTime() + 2 * 86_400_000)

const itemOf = (post: SocialPost, at: Date, kind: SocialCalendarItem['at_kind']): SocialCalendarItem => {
  const { events: _events, ...rest } = post
  void _events
  return { ...rest, at: at.toISOString(), at_kind: kind }
}

interface Toast { message: string; tone?: string; action?: { label: string; run: () => void } }

async function harness(behaviour: { plan?: (id: number, plannedFor: string | null) => Promise<unknown>; act?: (id: number, action: string, body: unknown) => Promise<unknown> }) {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { socialService } = await import('@/services/social')
  const { useCalendarMoves } = await import('@/components/domain/crm/social/social-workspace-moves')
  const svc = socialService as unknown as Record<string, unknown>
  const serverCalls: unknown[][] = []
  svc.plan = async (_context: unknown, id: number, plannedFor: string | null) => {
    serverCalls.push(['plan', id, plannedFor])
    return (behaviour.plan ?? (async () => ({ data: makePost({ id, status: 'draft', planned_for: plannedFor }) })))(id, plannedFor)
  }
  svc.act = async (_context: unknown, id: number, action: string, body: unknown) => {
    serverCalls.push(['act', id, action, body])
    return (behaviour.act ?? (async () => ({ data: makePost({ id, status: 'scheduled', scheduled_for: (body as { scheduled_for: string }).scheduled_for }) })))(id, action, body)
  }

  const original = itemOf(makePost({ id: 21, status: 'draft', planned_for: START.toISOString(), targets: [makeTarget()] }), START, 'planned')
  const seen: { items: SocialCalendarItem[]; moving: number | null; toasts: Toast[] } = { items: [original], moving: null, toasts: [] }
  let drop: (via: 'plan' | 'schedule') => void = () => undefined

  function Probe() {
    const [items, setItems] = React.useState<SocialCalendarItem[]>([original])
    const { movingId, move } = useCalendarMoves({
      context: { token: 't', subInstituteId: '1', syear: '', userId: '1', organizationId: '', orgType: '', profileId: '' },
      items,
      replaceItem: (id, next) => setItems((current) => current.map((entry) => (entry.id === id ? next : entry))),
      reload: () => undefined,
      notify: (message, tone, action) => { seen.toasts.push({ message, tone, action }) },
    })
    seen.items = items
    seen.moving = movingId
    drop = (via) => { void move({ postId: 21, to: TARGET, via }) }
    return null
  }

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await React.act(async () => { root.render(React.createElement(Probe)) })
  return {
    seen, serverCalls, original, React,
    drop: (via: 'plan' | 'schedule') => React.act(async () => { drop(via) }),
    settle: () => React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) }),
    close: async () => { await React.act(async () => root.unmount()); host.remove() },
  }
}

after(() => { dom.window.close() })

describe('dragging a post on the calendar', () => {
  it('shows the post at its new time and frozen while the server is asked, then says where it is, with an Undo', async () => {
    let answer: () => void = () => undefined
    const h = await harness({ plan: (id, plannedFor) => new Promise((resolve) => { answer = () => resolve({ data: makePost({ id, status: 'draft', planned_for: plannedFor }) }) }) })
    await h.drop('plan')
    assert.equal(h.seen.items[0].at, TARGET.toISOString(), 'moved at once')
    assert.equal(h.seen.moving, 21, 'frozen while it is saved')
    await h.React.act(async () => { answer() })
    await h.settle()
    assert.equal(h.seen.moving, null)
    assert.equal(h.seen.items[0].at, TARGET.toISOString(), 'what the server answered is what shows')
    const message = h.seen.toasts[h.seen.toasts.length - 1]
    assert.match(message.message, /^Moved to /)
    assert.equal(message.action?.label, 'Undo')
    assert.deepEqual(h.serverCalls, [['plan', 21, TARGET.toISOString()]])
    await h.close()
  })

  it('puts the post back and shows the server\'s own sentence when the server refuses', async () => {
    const h = await harness({ plan: async () => { throw new ApiError('Choose a time in the future.', 422) } })
    await h.drop('plan')
    await h.settle()
    assert.equal(h.seen.items[0].at, h.original.at, 'back where it was')
    assert.equal(h.seen.moving, null)
    assert.deepEqual(h.seen.toasts.map((toast) => [toast.message, toast.tone]), [['Choose a time in the future.', 'error']])
    await h.close()
  })

  it('moves a scheduled post with the schedule call, and Undo moves it back with the same call', async () => {
    const h = await harness({})
    await h.drop('schedule')
    await h.settle()
    assert.deepEqual(h.serverCalls[0], ['act', 21, 'schedule', { scheduled_for: TARGET.toISOString() }])
    await h.React.act(async () => { h.seen.toasts[h.seen.toasts.length - 1].action?.run() })
    await h.settle()
    assert.deepEqual(h.serverCalls[1], ['act', 21, 'schedule', { scheduled_for: h.original.at }])
    assert.equal(h.seen.items[0].at, h.original.at)
    assert.match(h.seen.toasts[h.seen.toasts.length - 1].message, /^Moved back to /)
    await h.close()
  })

  it('shows the move again, and the server\'s sentence, when an Undo is refused', async () => {
    let calls = 0
    const h = await harness({ plan: async (id, plannedFor) => { calls += 1; if (calls > 1) throw new ApiError('Choose a time in the future.', 422); return { data: makePost({ id, status: 'draft', planned_for: plannedFor }) } } })
    await h.drop('plan')
    await h.settle()
    await h.React.act(async () => { h.seen.toasts[h.seen.toasts.length - 1].action?.run() })
    await h.settle()
    assert.equal(h.seen.items[0].at, TARGET.toISOString(), 'the post stays where the server last put it')
    assert.deepEqual([h.seen.toasts[h.seen.toasts.length - 1].message, h.seen.toasts[h.seen.toasts.length - 1].tone], ['Choose a time in the future.', 'error'])
    await h.close()
  })
})
