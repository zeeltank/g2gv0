/**
 * What the shell tests share: the fake browser, a signed-in session, the fake back end behind `fetch`, and the providers a hook or a screen needs - everything but
 * the thing being tested.
 *
 * The code under test comes in through `require`, not `import()`, in the test files: it must share one copy of the auth context and of the query library with the
 * harness, and a dynamic import would give each of them a second copy (see lib/role-permissions/role-permissions-screen.test.tsx, which this follows).
 *
 * Elements are compared with assert.ok(a === b) everywhere, never assert.equal(a, b): a failing equal on two jsdom nodes tries to print both object graphs and runs
 * the whole test process out of memory instead of reporting the failure.
 */
import assert from 'node:assert/strict'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { fakeScreenAccessServer, type Call, type FakeScreenAccessServer, type Reply } from './fake-server'

export interface Session {
  token: string
  sub_institute_id: number | string
  user_id: number | string
  user_profile_id: number | string
}

/** Role 1 of organisation 6, as the login bundle stores it. */
export const SESSION: Session = { token: 'test-token', sub_institute_id: 6, user_id: 2, user_profile_id: 1 }

const cleanups: Array<() => void> = []

/** Call from afterEach: unmounts what the test mounted, releases held requests, puts `fetch` back. */
export async function cleanup() {
  await disposeAll()
  for (const fn of cleanups.splice(0)) fn()
}

/** Asserts that a lookup found nothing (see the note above on why this is not assert.equal(element, null)). */
export function absent(found: unknown, message?: string) {
  assert.ok(found === null || found === undefined, message)
}

type Kit = Awaited<ReturnType<typeof kit>>

/** Lets pending promises and timers run until `ready()` is true (a lazy import, a request answered), failing with `what` if it never is. */
export async function waitFor(k: Kit, ready: () => boolean, what: string, attempts = 60) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (ready()) return
    await k.tick(10)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

export interface HarnessOptions {
  /** The stored session; `null` for nobody signed in. */
  session?: Session | null
  /** Answers for everything the fake does not know, so a hook that talks to other endpoints can run against it too. */
  delegate?: (call: Call) => Reply | null
  /** The address the router reports. */
  pathname?: string
  /** Let the fake server be changed before the first request. */
  configure?: (server: FakeScreenAccessServer) => void
  /** Entries put in the tab's sessionStorage before anything mounts (the sidebar menu is cached there, per organisation and role). */
  tabStorage?: Record<string, string>
}

export async function harness(options: HarnessOptions = {}) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const router = await routerHarness('', options.pathname ?? '/module/organizational-management/user-management/role-and-permissions')

  const signIn = (session: Session | null) => {
    if (session) k.w.localStorage.setItem('userData', JSON.stringify(session))
    else k.w.localStorage.removeItem('userData')
  }
  // The menu is cached per tab in sessionStorage; a test must not read what the one before it stored.
  k.w.sessionStorage.clear()
  for (const [key, value] of Object.entries(options.tabStorage ?? {})) k.w.sessionStorage.setItem(key, value)
  signIn(options.session === undefined ? SESSION : options.session)
  // next/link reads `self` while it renders, and the shell reads the bare `localStorage`; the fake browser defines neither as a global.
  for (const name of ['self', 'localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, name, { value: name === 'self' ? k.w : k.w[name], configurable: true, writable: true })
  }

  const server = fakeScreenAccessServer(options.delegate)
  options.configure?.(server)

  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      headers: init?.headers ?? {},
      body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    }
    server.log.push(call)
    const gate = server.takeHold(call)
    if (gate) await gate
    const answer = server.handle(call)
    if (answer.dropped) throw new TypeError('Failed to fetch')
    const text = typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body)
    const type = typeof answer.body === 'string' ? 'text/html' : 'application/json'
    return new Response(text, { status: answer.status, headers: { 'Content-Type': type } })
  }) as typeof fetch

  // gcTime 0 for mutations: clear() empties the caches but does not cancel a mutation's five-minute garbage-collection timer, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { gcTime: 0 } } })
  cleanups.push(() => {
    server.releaseAll()
    globalThis.fetch = original
    client.clear()
  })

  const mount = (element: ReturnType<typeof k.h>) =>
    k.render(router.wrap(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: { user: null } as never }, element))))

  return { k, server, client, mount, signIn, router }
}
