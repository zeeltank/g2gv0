import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ReactElement } from 'react'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/** The navbar dropdown and the banner, rendered for real with `fetch` replaced: who sees them, what the list shows, and what a pick does. */

interface Reply { status?: number; body: unknown }
interface Call { method: string; path: string; body: unknown }

const BRANCH_BODY = { status: 1, message: 'Entered Branch A', data: { id: 99, status: 0 }, sessionData: { user_id: 99, sub_institute_id: 21, token: 'branch-token' } }

const institutes = {
  status: 1,
  parent: { id: 10, name: 'Parent Group', short_code: 'PG', logo: null, is_parent: true, is_current: true, term_open: true },
  current_sub_institute_id: 10,
  institutes: [
    { id: 21, name: 'Branch A', short_code: 'BA', logo: null, is_parent: false, is_current: false, term_open: true },
    { id: 22, name: 'Branch B', short_code: 'BB', logo: null, is_parent: false, is_current: false, term_open: false },
  ],
}

const meBody = (over: Record<string, unknown> = {}) => ({ status: 1, data: { is_group_admin: true, is_inside_branch: false, parent_sub_institute_id: 10, acting_sub_institute_id: null, home_user_id: 1, ...over } })

const cleanups: Array<() => void> = []
afterEach(async () => {
  for (const fn of cleanups.splice(0)) fn()
  await disposeAll()
})

async function mount(which: 'switcher' | 'banner', routes: Record<string, Reply>, orgName = 'Parent Group') {
  const k = await kit()
  const router = await routerHarness('', '/dashboard')
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the components load these through the same loader, and a dynamic import would give this file a second copy of each module.
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { TenantSwitcher } = require('../../components/shell/tenant-switcher') as typeof import('../../components/shell/tenant-switcher')
  const { GroupBanner } = require('../../components/shell/group-banner') as typeof import('../../components/shell/group-banner')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 10, user_id: 1, org_name: orgName }))

  const calls: Call[] = []
  const applied: unknown[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, body: init?.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const reply = Object.entries(routes).find(([suffix]) => call.path.endsWith(suffix))?.[1] ?? { status: 404, body: { status: 0, message: 'Not found.' } }
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  // gcTime 0: React Query otherwise keeps a five-minute timer per cached query, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  cleanups.push(() => { globalThis.fetch = original; client.clear() })

  const auth = { user: null, applySwitchedSession: (response: unknown) => { applied.push(response) } }
  const element = (which === 'switcher' ? k.h(TenantSwitcher) : k.h(GroupBanner)) as ReactElement
  await k.render(router.wrap(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: auth as never }, element))))
  await k.tick(40)

  return {
    k,
    router,
    calls,
    applied,
    trigger: () => k.one('[aria-label^="Switch institute. Current"]'),
    row: (name: string) => k.all('[role="dialog"] button').find((b) => b.textContent?.includes(name)) ?? null,
    posts: () => calls.filter((c) => c.method === 'POST'),
  }
}

describe('TenantSwitcher', () => {
  it('renders nothing, and never asks for the institutes, for somebody who is not a group admin', async () => {
    const t = await mount('switcher', { '/group/me': { body: meBody({ is_group_admin: false, parent_sub_institute_id: null, home_user_id: null }) } })
    assert.equal(t.trigger(), null)
    assert.equal(t.k.bodyText().trim(), '')
    assert.equal(t.calls.filter((c) => c.path.endsWith('/group/institutes')).length, 0, 'everybody else would get a 404 from it')
  })

  it('a failed /group/me hides it and breaks nothing', async () => {
    const t = await mount('switcher', { '/group/me': { status: 500, body: { message: 'Server Error' } } })
    assert.equal(t.trigger(), null)
    assert.equal(t.k.bodyText().trim(), '')
  })

  it('for a group admin shows the current institute, and lists the parent first, marks the current one, and greys out a branch whose term has ended', async () => {
    const t = await mount('switcher', { '/group/me': { body: meBody() }, '/group/institutes': { body: institutes } })
    assert.ok(t.trigger(), 'the button is there')
    assert.match(t.trigger()!.textContent ?? '', /Parent Group/)
    assert.equal(t.calls.filter((c) => c.path.endsWith('/group/institutes')).length, 0, 'the list is only fetched once it is opened')

    await t.k.click(t.trigger()!)
    await t.k.tick(40)

    const names = t.k.all('[role="dialog"] ul li').map((li) => li.querySelector('button')!.textContent ?? '')
    assert.equal(names.length, 3)
    assert.match(names[0], /Parent Group.*Group HQ/, 'the parent first')
    assert.match(names[1], /Branch A/)
    assert.match(names[2], /Branch B.*Term ended/)
    assert.equal(t.row('Parent Group')!.getAttribute('aria-current'), 'true', 'the current one is marked')
    assert.equal((t.row('Branch A') as HTMLButtonElement).disabled, false)
    const closed = t.row('Branch B') as HTMLButtonElement
    assert.equal(closed.disabled, true)
    assert.equal(closed.closest('li')!.getAttribute('title'), 'Academic term has ended')
  })

  it('has a Group overview link to /group at the top, which is only a link: choosing it closes the popover and starts no switch', async () => {
    const t = await mount('switcher', { '/group/me': { body: meBody() }, '/group/institutes': { body: institutes } })
    await t.k.click(t.trigger()!)
    await t.k.tick(40)

    const link = t.k.one('[role="dialog"] a') as HTMLAnchorElement
    assert.equal(link.textContent?.trim(), 'Group overview')
    assert.equal(link.getAttribute('href'), '/group')
    assert.equal(t.k.one('[role="dialog"] ul')!.querySelector('a'), null, 'it is outside the list of institutes')
    assert.equal(t.k.w.document.activeElement, link, 'focus lands on it when the popover opens')

    await t.k.click(link)
    await t.k.tick(40)

    assert.equal(t.k.one('[role="dialog"]'), null, 'the popover closes')
    assert.deepEqual(t.posts(), [], 'nothing was switched')
    assert.deepEqual(t.applied, [])
  })

  it('picking a branch POSTs the switch and hands the server\'s body to applySwitchedSession', async () => {
    const t = await mount('switcher', { '/group/me': { body: meBody() }, '/group/institutes': { body: institutes }, '/group/switch': { body: BRANCH_BODY } })
    await t.k.click(t.trigger()!)
    await t.k.tick(40)
    await t.k.click(t.row('Branch A')!)
    await t.k.tick(40)

    assert.deepEqual(t.posts().map((c) => [c.path.split('/').slice(-2).join('/'), c.body]), [['group/switch', { sub_institute_id: 21, type: 'API' }]])
    assert.deepEqual(t.applied, [BRANCH_BODY])
  })

  it('a refusal is shown inside the popover in the server\'s words, and nothing is applied', async () => {
    const t = await mount('switcher', { '/group/me': { body: meBody() }, '/group/institutes': { body: institutes }, '/group/switch': { body: { status: 0, message: 'Academic Term Date Expired' } } })
    await t.k.click(t.trigger()!)
    await t.k.tick(40)
    await t.k.click(t.row('Branch A')!)
    await t.k.tick(40)

    assert.equal(t.k.one('[role="dialog"] [role="alert"]')?.textContent, 'Academic Term Date Expired')
    assert.deepEqual(t.applied, [])
    assert.equal((t.row('Branch A') as HTMLButtonElement).disabled, false, 'and the list is usable again')
  })

  it('inside a branch, picking the parent is a return, not a switch', async () => {
    const inBranch = { ...institutes, current_sub_institute_id: 21, parent: { ...institutes.parent, is_current: false }, institutes: [{ ...institutes.institutes[0], is_current: true }, institutes.institutes[1]] }
    const t = await mount('switcher', { '/group/me': { body: meBody({ is_inside_branch: true, acting_sub_institute_id: 21 }) }, '/group/institutes': { body: inBranch }, '/group/return': { body: { ...BRANCH_BODY, sessionData: { ...BRANCH_BODY.sessionData, token: 'group-token' } } } }, 'Branch A')
    await t.k.click(t.trigger()!)
    await t.k.tick(40)
    await t.k.click(t.row('Parent Group')!)
    await t.k.tick(40)

    assert.deepEqual(t.posts().map((c) => [c.path.split('/').slice(-2).join('/'), c.body]), [['group/return', { type: 'API' }]])
    assert.equal(t.applied.length, 1)
  })
})

describe('GroupBanner', () => {
  it('takes no space at all for a group admin who is at the parent', async () => {
    const t = await mount('banner', { '/group/me': { body: meBody() } })
    assert.equal(t.k.bodyText().trim(), '')
    assert.equal(t.k.one('[role="status"]'), null)
  })

  it('takes no space at all for somebody who is not a group admin', async () => {
    const t = await mount('banner', { '/group/me': { body: meBody({ is_group_admin: false, is_inside_branch: false }) } })
    assert.equal(t.k.one('[role="status"]'), null)
  })

  it('inside a branch says so, and Return to group POSTs the return and applies the parent\'s session', async () => {
    const t = await mount('banner', { '/group/me': { body: meBody({ is_inside_branch: true, acting_sub_institute_id: 21 }) }, '/group/return': { body: BRANCH_BODY } }, 'Branch A')
    assert.match(t.k.one('[role="status"]')!.textContent ?? '', /Viewing\s*Branch A\s*as group admin/)

    await t.k.click(t.k.withText('Return to group')!)
    await t.k.tick(40)

    assert.deepEqual(t.posts().map((c) => c.body), [{ type: 'API' }])
    assert.deepEqual(t.applied, [BRANCH_BODY])
  })

  it('a failed return is shown on the bar and the button comes back', async () => {
    const t = await mount('banner', { '/group/me': { body: meBody({ is_inside_branch: true }) }, '/group/return': { status: 422, body: { status: 0, message: 'You are not inside a branch.' } } }, 'Branch A')
    await t.k.click(t.k.withText('Return to group')!)
    await t.k.tick(40)

    assert.equal(t.k.one('[role="status"] [role="alert"]')?.textContent, 'You are not inside a branch.')
    assert.ok(t.k.withText('Return to group'), 'it can be tried again')
    assert.deepEqual(t.applied, [])
  })
})
