import type { ReactElement } from 'react'
import { kit } from '../scaffolds/dom-test-kit'
import { h } from '../scaffolds/h'
import { routerHarness } from '../signals/router-harness'

/**
 * The fixtures and the fake browser for the "My Talent" / "My onboarding" / "My exit" tests.
 *
 * A whole screen in a fake browser: the real component, the real hooks and service and API client, a signed-in session, a stand-in router, the sidebar menu the
 * person is allowed (the sidebar hook reads it from the tab's storage first), and `fetch` replaced by `respond`. The shapes below are the ones in
 * hp_erp Docs/talent-management/EMPLOYEE-SCREENS-CONTRACT.md, and nothing else is invented. Import after dom-test-kit (it needs the fake DOM) and from inside the test.
 */

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  search: string
  body: unknown
  headers: Record<string, string>
}

/** What a responder returns: a body (answered 200), or `failure(...)` for an error status. `undefined` means "not mine": a 200 with an empty list. */
export type Responder = (call: Call) => unknown | Promise<unknown>

export const ok = <T>(data: T, message = 'Success') => ({ status: true, message, data })

/** An error answer exactly as Laravel sends one: `{ status: false, message }` (+ `errors` for a 422), with its HTTP status. */
export const failure = (status: number, message: string, errors?: Record<string, string[]>) => ({ __status: status, status: false, message, ...(errors ? { errors } : {}) })

export const TENANT = 6
export const PROFILE = 4

/** Talent Management with the screens the person may open, at the access links the real menu holds. */
export function menuWith(links: string[]) {
  return [{
    id: 40, label: 'Talent Management', icon: null, access_link: '/module/talent-management', page_type: null, sort_order: 1, parent_id: null,
    children: links.map((link, index) => ({ id: 41 + index, label: link.split('/').pop() ?? link, icon: null, access_link: link, page_type: 'page', sort_order: index + 1, parent_id: 40, children: [] })),
  }]
}

export const ALL_LINKS = [
  '/module/talent-management/talent-dashboard',
  '/module/talent-management/onboarding',
  '/module/talent-management/offboarding',
  '/module/talent-management/mobility-and-succession',
  '/module/talent-management/performance-reviews-and-appraisals',
]

export async function myTalentScreen(opts: { role?: string; respond?: Responder; links?: string[]; pathname?: string; search?: string; userId?: number } = {}) {
  const k = await kit()
  // `search` is the address's query ("tab=candidates"): a screen that reads ?tab= or ?action= is opened the way a link opens it. Empty unless a test says otherwise.
  const router = await routerHarness(opts.search ?? '', opts.pathname ?? '/module/talent-management/onboarding')
  // `require`, not `import()`: the screens load these through the same loader, and a dynamic import would give this file a second copy of each module.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: TENANT, user_id: opts.userId ?? 28, user_profile_id: PROFILE, syear: 2026 }))
  k.w.sessionStorage.clear()
  k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data: menuWith(opts.links ?? ALL_LINKS) }))
  // next/link reads `self` while it renders; the fake browser does not define it. The sidebar hook's bare `sessionStorage` is the same story.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: k.w.localStorage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: k.w.sessionStorage, configurable: true, writable: true })

  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      search: url.search,
      body: init?.body ? JSON.parse(init.body) : undefined,
      headers: init?.headers ?? {},
    }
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
  const userOf = (role: string) => ({ id: String(opts.userId ?? 28), email: 'priya@example.test', name: 'Priya Nair', role })
  /** `role` defaults to the one the screen was opened with; passing another is how a test changes who is signed in mid-visit. */
  const wrap = (element: ReactElement, role: string = opts.role ?? 'employee') =>
    router.wrap(h(QueryClientProvider, { client }, h(AuthContext.Provider, { value: { user: userOf(role) } as never }, element)))

  /** Every `/me/talent` call so far, as "METHOD path-after-/api". */
  const mine = () => calls.filter((call) => call.path.includes('/me/talent')).map((call) => `${call.method} ${call.path.slice(call.path.indexOf('/me/talent'))}`)

  return {
    k,
    router,
    calls,
    wrap,
    mine,
    mount: async (element: ReactElement, settle = 60, role?: string) => { await k.render(wrap(element, role)); await k.tick(settle) },
    /** Calls to one endpoint, by the end of its path. */
    to: (suffix: string, method?: string) => calls.filter((c) => c.path.endsWith(suffix) && (!method || c.method === method)),
    restore: () => { globalThis.fetch = original; client.clear() },
  }
}

/* ------------------------------------------------------------------ *
 * Fixtures, in the contract's shapes
 * ------------------------------------------------------------------ */

export const SUMMARY = {
  onboarding: { has_journey: true, status: 'in-progress', stage: 'first_day', progress_percent: 40, tasks_open: 3, tasks_total: 5, joining_date: '2027-01-12' },
  exit: null,
  internal_jobs_open: 2,
}

export const ONBOARDING = {
  journey: {
    id: 77, status: 'in-progress', stage: 'first_day', joining_date: '2027-01-12', probation_start: '2027-01-12', probation_end: '2027-07-12', confirmation_status: 'pending',
    progress_percent: 40, position: 'Mathematics Teacher', department: 'Science', location: 'Surat Campus',
    manager: { id: 9, name: 'Meera Shah' }, buddy: { id: 15, name: 'Dev Patel' },
  },
  stages: [
    { id: 501, key: 'preboarding', label: 'Preboarding', status: 'completed', due_date: '2027-01-05', completed_on: '2027-01-03' },
    { id: 502, key: 'first_day', label: 'First day', status: 'in-progress', due_date: '2027-01-12', completed_on: null },
    { id: 503, key: 'orientation', label: 'Orientation', status: 'pending', due_date: '2027-01-19', completed_on: null },
  ],
  tasks: [
    { id: 4101, title: 'Upload your bank details', workstream: 'payroll', due_date: '2027-01-10', status: 'pending', is_overdue: true, mine: true, can_complete: true },
    { id: 4102, title: 'Read the staff handbook', workstream: 'compliance', due_date: '2027-01-14', status: 'in_progress', is_overdue: false, mine: true, can_complete: true },
    { id: 4103, title: 'Sign the code of conduct', workstream: 'compliance', due_date: null, status: 'completed', is_overdue: false, mine: true, can_complete: false },
    { id: 4104, title: 'Prepare your laptop', workstream: 'it', due_date: '2027-01-11', status: 'pending', is_overdue: false, mine: false, can_complete: false },
    { id: 4105, title: 'Create your payroll record', workstream: 'payroll', due_date: '2027-01-11', status: 'pending', is_overdue: false, mine: false, can_complete: false },
  ],
  documents: [
    { id: 801, name: 'Address proof', type: 'Identity', status: 'pending', required: true, submitted_on: null },
    { id: 802, name: 'Passport photo', type: 'Photo', status: 'verified', required: false, submitted_on: '2027-01-02' },
  ],
}

export const EXIT_INITIATED = {
  id: 9001, status: 'initiated', exit_type: 'resignation', notice_date: '2026-12-21', last_working_day: '2027-01-31', exit_reason: 'Relocation',
  can_withdraw: true, exit_interview_done: false, clearances: [],
}

export const EXIT_UNDER_WAY = {
  ...EXIT_INITIATED, status: 'clearance', can_withdraw: false,
  clearances: [{ department: 'IT', status: 'Pending' }, { department: 'Finance', status: 'Cleared' }],
}

export const EXIT_CANCELLED = { ...EXIT_INITIATED, status: 'cancelled', can_withdraw: false }
