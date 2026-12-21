/**
 * Leave configuration, the door to Leave policy: the page and its tabs in a fake browser with a fake server.
 *
 * The real components, a signed-in HR administrator, a stand-in router that keeps the address, and `fetch` replaced by a responder that answers the leave API
 * (`/api/leave/*`, with the additive `engine` beside `year`) and the Master setup API (`/api/platform/master-setup/*`) from fixtures shaped like the contract. Every call is
 * recorded. A test imports `../scaffolds/dom-test-kit` first (it installs the fake browser), then this file, and loads the components from inside the test.
 */

import type { ReactElement } from 'react'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { h } from '../scaffolds/h'
import { choose, settle, textOf, typeInto } from '../fields/dom-helpers'
import { areaFixture, areasFixture, detailFixture, historyFixture, livePreviewFixture, previewFor } from '../master-setup/fake-client'

export { choose, settle, textOf, typeInto }

export const SERVER_SENTENCE = 'Leave days are set in Master Setup > Leave policy while it is on.'

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
}

export interface Engine {
  on: boolean
  from: string | null
}

export interface World {
  /** What `engine` is on the leave answers; `undefined` leaves it out, as an older server does. */
  engine: Engine | undefined
  /** Does the Master setup list name the leave policy for this person? */
  areaListed: boolean
  /** The Master setup list cannot be read. */
  areasFail: boolean
  /** The leave API refuses a save of the quota, the flag or the grid (409) while this is true, whatever `engine` says: the race. */
  refuseSaves: boolean
  /** A refusal with no sentence of its own. */
  refuseWithoutSentence: boolean
  /** The leave API cannot be read at all. */
  leaveReadFails: boolean
}

export const LEAVE_TYPES = [
  { id: 1, leave_type_id: 'LTY001', leave_type: 'Casual Leave', sort_order: 1, carry_forward: true, status: 1, annual_quota: 12, annual_quota_varies: false, allocations: [] },
  { id: 2, leave_type_id: 'LTY002', leave_type: 'Sick Leave', sort_order: 2, carry_forward: false, status: 1, annual_quota: null, annual_quota_varies: false, allocations: [] },
]

export const ALLOCATIONS = {
  leave_types: [{ value: '1', label: 'Casual Leave' }, { value: '2', label: 'Sick Leave' }],
  departments: [{ value: '5', label: 'Sales' }, { value: '6', label: 'Support' }],
  grid: { '5': { '1': 12, '2': 7 }, '6': { '1': 10 } },
  overrides: [],
  headcount: { '5': 12, '6': 8 },
  configured: 3,
}

const ok = (body: object) => body
const platform = <T>(data: T) => ({ success: true, message: 'ok', data })

export async function leaveDoorKit(opts: { search?: string; world?: Partial<World> } = {}) {
  const k = await kit()
  const router = await routerHarness(opts.search ?? '', '/module/hrit-solutions/leave-configuration')
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */

  const world: World = { engine: { on: false, from: null }, areaListed: true, areasFail: false, refuseSaves: false, refuseWithoutSentence: false, leaveReadFails: false, ...opts.world }

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 3, user_id: 2, user_profile_id: 1 }))
  // next/link reads `self` while it renders; the fake browser does not define it. The rules screen asks the width of the window.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const media = (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  k.w.matchMedia = media
  ;(globalThis as unknown as { matchMedia: unknown }).matchMedia = media

  const calls: Call[] = []
  const original = globalThis.fetch

  const refusal = () => ({ __status: 409, status: 0, message: world.refuseWithoutSentence ? '' : SERVER_SENTENCE })

  const respond = (call: Call): unknown => {
    const { method, path } = call
    const engine = world.engine ? { engine: world.engine } : {}

    if (path.endsWith('/leave/leave-types')) {
      if (method === 'GET') return world.leaveReadFails ? { __status: 500, status: 0, message: 'The server failed.' } : ok({ status: 1, message: 'ok', year: 2026, ...engine, data: LEAVE_TYPES })
      return world.refuseSaves ? refusal() : ok({ status: 1, message: 'Leave type saved.', data: { id: 1 } })
    }
    if (/\/leave\/leave-types\/\d+$/.test(path)) return world.refuseSaves ? refusal() : ok({ status: 1, message: 'Leave type saved.', data: { id: 1 } })
    if (path.endsWith('/leave/allocations')) {
      if (method === 'GET') return ok({ status: 1, message: 'ok', year: 2026, ...engine, data: ALLOCATIONS })
      return world.refuseSaves ? refusal() : ok({ status: 1, message: 'Entitlements saved.', data: null })
    }
    if (path.endsWith('/leave/options')) return ok({ status: 1, message: 'ok', data: { departments: [{ value: '5', label: 'Sales' }] } })
    if (path.includes('/field-settings/')) return { success: true, message: 'ok', data: { entity: 'hrms_leave_types', surface: 'create', can_manage: false, fields: [] } }

    if (path.includes('/platform/master-setup/')) {
      if (path.endsWith('/master-setup/areas')) {
        if (world.areasFail) return { __status: 500, success: false, message: 'The server failed.' }
        return platform(areasFixture({ areas: world.areaListed ? [areaFixture()] : [] }))
      }
      if (path.endsWith('/areas/leave.policy')) return platform(detailFixture())
      if (path.endsWith('/impact')) return platform({ people: 124, names: ['Anita Joshi', 'Ravi Menon'], total_people: 124, applies_to: 'everyone' })
      if (path.endsWith('/history')) return platform(historyFixture())
      if (path.endsWith('/live-preview')) return platform(livePreviewFixture())
      if (path.endsWith('/preview')) return platform(previewFor(call.body as Parameters<typeof previewFor>[0]))
      return { __status: 404, success: false, message: 'Not found.' }
    }

    return undefined
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const answer = respond(call)
    const body = answer === undefined ? { status: 1, message: 'ok', data: [] } : answer
    const status = (body as { __status?: number }).__status ?? 200

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  // gcTime 0: React Query otherwise keeps a five-minute timer per cached query, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const user = { id: '2', email: 'hr@example.test', name: 'Anita Joshi', role: 'administrator' }
  const wrap = (element: ReactElement) => router.wrap(h(QueryClientProvider, { client }, h(AuthContext.Provider, { value: { user, isAuthenticated: true, isLoading: false } as never }, element)))

  const mount = async (element: ReactElement, rounds = 10) => {
    await k.render(wrap(element))
    await settle(k, rounds, 15)
  }

  /** A tab of the page by its name. */
  const tab = (name: string) => k.all('[role="tab"]').find((element) => textOf(element) === name) ?? null
  // The host's own tab bar is the first tablist on the page; the Leave policy screen has a tablist of its own (one tab for each leave type) that must not be counted as the host's.
  const hostTabs = () => Array.from(k.one('[role="tablist"]')?.querySelectorAll('[role="tab"]') ?? [])
  const tabNames = () => hostTabs().map(textOf)
  const selected = () => hostTabs().filter((element) => element.getAttribute('aria-selected') === 'true').map(textOf)
  const button = (name: string) => k.all('button').find((element) => (element.getAttribute('aria-label') ?? textOf(element)) === name) ?? null
  const notes = () => k.all('[data-managed-note]')
  const to = (suffix: string, method?: string) => calls.filter((call) => call.path.endsWith(suffix) && (method === undefined || call.method === method))

  return { k, router, world, calls, mount, tab, tabNames, selected, button, notes, to, restore: () => { globalThis.fetch = original; client.clear() } }
}

export type DoorKit = Awaited<ReturnType<typeof leaveDoorKit>>
