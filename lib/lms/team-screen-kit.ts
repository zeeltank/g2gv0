import type { ReactElement } from 'react'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { h } from '../scaffolds/h'

/**
 * A whole LMS screen in a fake browser: the real component, the real sidebar hook (fed a small menu from the browser's own storage, which is where the hook looks
 * first), a stand-in router, a signed-in session, and `fetch` replaced by `respond`. So a test sees exactly what the screen asked of the server and draws exactly
 * what a server answer says. The method is the CRM screens' (lib/leads/screen-kit.ts), copied on purpose so the tracks' files stay apart.
 * Import after dom-test-kit (it needs the fake DOM) and from inside the test.
 */
export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

export type Responder = (call: Call) => unknown | Promise<unknown>

const PROFILE = 16
const TENANT = 1

/** The slice of the LMS menu these screens link between, at the access links the database holds after the restructure. */
export const LMS_MENU = [{
  id: 4, label: 'LMS', icon: null, access_link: '/module/lms', page_type: null, sort_order: 1, parent_id: null,
  children: [
    {
      id: 74, label: 'Learn', icon: null, access_link: '/module/lms/learning', page_type: null, sort_order: 1, parent_id: 4,
      children: [
        { id: 209, label: 'My Learning', icon: null, access_link: '/module/lms/learning/my-learning', page_type: 'page', sort_order: 2, parent_id: 74, children: [] },
        { id: 82, label: 'Sessions & Calendar', icon: null, access_link: '/module/lms/training-and-records/sessions-and-calendar', page_type: 'page', sort_order: 4, parent_id: 74, children: [] },
      ],
    },
    {
      id: 90, label: 'Team Learning', icon: null, access_link: '/module/lms/team-learning', page_type: null, sort_order: 2, parent_id: 4,
      children: [{ id: 91, label: 'Team Progress', icon: null, access_link: '/module/lms/team-learning/team-progress', page_type: 'page', sort_order: 1, parent_id: 90, children: [] }],
    },
  ],
}]

export async function lmsScreenKit(opts: { respond?: Responder; role?: string } = {}) {
  const k = await kit()
  const router = await routerHarness('', '/module/lms/team-learning/team-progress')
  // `require`, not `import()`: the screens load these through the same loader, and a dynamic import would give this file a second copy of each module.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: TENANT, user_id: 2, user_profile_id: PROFILE }))
  k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data: LMS_MENU }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    try {
      const answer = opts.respond ? await opts.respond(call) : undefined
      const body = answer === undefined ? { status: true, message: 'ok', data: [] } : answer
      const status = (body as { __status?: number }).__status ?? 200
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    } catch (cause) {
      return new Response(JSON.stringify({ status: false, message: cause instanceof Error ? cause.message : 'failed' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
    }
  }) as typeof fetch

  // gcTime 0: React Query otherwise keeps a five-minute timer per cached query, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const user = { id: '2', email: 'm@example.test', name: 'Mira Shah', role: opts.role ?? 'reporting_manager' }
  const wrap = (element: ReactElement) => router.wrap(h(QueryClientProvider, { client }, h(AuthContext.Provider, { value: { user } as never }, element)))

  return {
    k,
    router,
    calls,
    mount: async (element: ReactElement, settle = 60) => { await k.render(wrap(element)); await k.tick(settle) },
    /** Calls to one endpoint, by the end of its path. */
    to: (suffix: string) => calls.filter((c) => c.path.endsWith(suffix)),
    restore: () => { globalThis.fetch = original; client.clear() },
  }
}
