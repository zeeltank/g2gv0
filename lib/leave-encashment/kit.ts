/**
 * Leave encashment tests: the page in a fake browser with a fake server.
 *
 * The real page and hook, a signed-in employee (user 2), and `fetch` replaced by a responder that answers `/api/leave/encashments/*` from fixtures shaped like the contract
 * (docs/platform-services/master-setup/briefs/track-5-encashment.md): `/options`, the list, the request, the decision and the cancel. Every call is recorded with its body.
 * The responder keeps its rows, so a request that is sent shows up in the next list the way it would on the real server.
 *
 * A test imports `../scaffolds/dom-test-kit` first (it installs the fake browser), then this file, and loads the page from inside the test.
 */

import type { ReactElement } from 'react'
import { kit } from '../scaffolds/dom-test-kit'
import { h } from '../scaffolds/h'
import { choose, settle, textOf, typeInto } from '../fields/dom-helpers'
import { amountFor } from './money'

export { choose, settle, textOf, typeInto }

/** BASIC 30,000 over the 31 days of December: one day is worth 967.7419... */
export const PER_DAY = 30000 / 31

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

/** One leave type of `/options`, as the server writes it. */
export function typeFixture(over: Record<string, unknown> = {}) {
  return {
    leave_type_id: 12,
    leave_type: 'Casual leave',
    balance: 12,
    keep_days: 2,
    max_days: 10,
    can_cash_in_now: 10,
    per_day: PER_DAY,
    payroll_month: 'Dec',
    payroll_year: 2026,
    estimate_for_max: amountFor(PER_DAY, 10),
    ...over,
  }
}

export function optionsFixture(over: Record<string, unknown> = {}) {
  return {
    engine_on: true,
    leave_types: [typeFixture(), typeFixture({ leave_type_id: 13, leave_type: 'Earned leave', balance: 20, keep_days: 0, max_days: null, can_cash_in_now: 20 })],
    payroll: { month: 'Dec', year: 2026, locked: false },
    reason: null,
    ...over,
  }
}

/** One row of the list, as the server writes it. The default is the signed-in person's own waiting request. */
export function rowFixture(over: Record<string, unknown> = {}) {
  return {
    id: 1,
    user_id: 2,
    employee_name: 'Anita Joshi',
    employee_no: 'E-102',
    department: 'Finance',
    leave_type_id: 12,
    leave_type: 'Casual leave',
    days: 3,
    status: 'pending',
    reason: null,
    created_at: '2026-12-20 10:15:00',
    decided_by_name: null,
    decided_at: null,
    decision_note: null,
    payroll_month: null,
    payroll_year: null,
    amount: null,
    ...over,
  }
}

/** Another person's waiting request: what an approver sees under "Waiting for you". */
export function othersFixture(over: Record<string, unknown> = {}) {
  return rowFixture({ id: 7, user_id: 41, employee_name: 'Priya Shah', employee_no: 'E-141', department: 'Sales', days: 5, reason: 'Family function', ...over })
}

export interface World {
  options: Record<string, unknown>
  rows: Array<Record<string, unknown>>
  /** `/options` answers with this status instead (and a sentence). */
  optionsStatus: number
  /** `/` answers with this status instead. */
  listStatus: number
  /** The request is refused with this sentence and these box sentences (422). */
  refuseRequest: { message: string; errors?: Record<string, string[]> } | null
  /** The decision is refused with this sentence (422). */
  refuseDecision: string | null
  /** What an approval says about the pay line, when the server has something to say (`data.note`). */
  approvalNote: string | null
  /** The cancel is refused with this sentence (422). */
  refuseCancel: string | null
  /** The answers wait this long (ms) before they come. */
  delay: number
  /** While this is set, no answer comes until it settles: a test can look at the loading state for as long as it likes. */
  gate: Promise<unknown> | null
}

export interface EncashmentKitOptions {
  world?: Partial<World>
  /** The signed-in person's id; 2 unless a test says otherwise. */
  userId?: number
}

export async function encashmentKit(opts: EncashmentKitOptions = {}) {
  const k = await kit()
  const { AuthContext } = await import('../../components/auth/gtg-auth')

  const userId = opts.userId ?? 2
  const world: World = {
    options: optionsFixture(),
    rows: [],
    optionsStatus: 200,
    listStatus: 200,
    refuseRequest: null,
    refuseDecision: null,
    approvalNote: null,
    refuseCancel: null,
    delay: 0,
    gate: null,
    ...opts.world,
  }
  let nextId = 100

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 3, user_id: userId, user_profile_id: 1 }))
  // next/link and a few widgets read `self` and the width of the window while they render; the fake browser defines neither.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const media = (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  k.w.matchMedia = media
  ;(globalThis as unknown as { matchMedia: unknown }).matchMedia = media

  const calls: Call[] = []
  const original = globalThis.fetch

  const refusal = (message: string, errors?: Record<string, string[]>) => ({ __status: 422, status: 0, message, ...(errors ? { errors } : {}) })

  const respond = (call: Call): unknown => {
    const { method, path } = call

    if (path.endsWith('/leave/encashments/options')) {
      if (world.optionsStatus !== 200) return { __status: world.optionsStatus, status: 0, message: 'The server failed.' }
      return { status: 1, message: 'ok', data: world.options }
    }

    const decision = /\/leave\/encashments\/(\d+)\/decision$/.exec(path)
    if (decision && method === 'POST') {
      if (world.refuseDecision) return refusal(world.refuseDecision)
      const row = world.rows.find((candidate) => String(candidate.id) === decision[1])
      if (!row) return { __status: 404, status: 0, message: 'Not found.' }

      const approved = call.body?.status === 'approved'
      row.status = approved ? 'approved' : 'rejected'
      row.decided_by_name = 'Anita Joshi'
      row.decided_at = '2026-12-22 09:00:00'
      if (approved) {
        row.payroll_month = 'Dec'
        row.payroll_year = 2026
        row.amount = amountFor(PER_DAY, Number(row.days))
      }

      return { status: 1, message: approved ? 'The request was approved.' : 'The request was rejected.', data: { ...row, ...(world.approvalNote ? { note: world.approvalNote } : {}) } }
    }

    const cancel = /\/leave\/encashments\/(\d+)\/cancel$/.exec(path)
    if (cancel && method === 'POST') {
      if (world.refuseCancel) return refusal(world.refuseCancel)
      const row = world.rows.find((candidate) => String(candidate.id) === cancel[1])
      if (!row) return { __status: 404, status: 0, message: 'Not found.' }
      row.status = 'cancelled'

      return { status: 1, message: 'Your request was cancelled.', data: row }
    }

    if (path.endsWith('/leave/encashments')) {
      if (method === 'GET') {
        if (world.listStatus !== 200) return { __status: world.listStatus, status: 0, message: 'The server failed.' }
        const only = call.query.get('status')

        return { status: 1, message: 'ok', data: world.rows.filter((row) => !only || row.status === only), pagination: { current_page: 1, per_page: 100, total: world.rows.length, last_page: 1 } }
      }

      if (world.refuseRequest) return refusal(world.refuseRequest.message, world.refuseRequest.errors)

      const id = nextId++
      const type = (world.options.leave_types as Array<Record<string, unknown>>).find((candidate) => String(candidate.leave_type_id) === String(call.body?.leave_type_id))
      world.rows.unshift(rowFixture({ id, leave_type_id: call.body?.leave_type_id, leave_type: type?.leave_type ?? 'Leave', days: call.body?.days, reason: call.body?.reason ?? null, created_at: '2026-12-22 09:30:00' }))

      return { status: 1, message: 'Your request to cash in leave was sent.', data: { id } }
    }

    return undefined
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined }
    calls.push(call)

    if (world.gate) await world.gate
    if (world.delay > 0) await new Promise((resolve) => setTimeout(resolve, world.delay))

    const answer = respond(call)
    const body = answer === undefined ? { status: 1, message: 'ok', data: [] } : answer
    const status = (body as { __status?: number }).__status ?? 200

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const user = { id: String(userId), email: 'anita@example.test', name: 'Anita Joshi', role: 'administrator' }
  const wrap = (element: ReactElement) => h(AuthContext.Provider, { value: { user, isAuthenticated: true, isLoading: false } as never }, element)

  const mount = async (element: ReactElement, rounds = 8) => {
    await k.render(wrap(element))
    await settle(k, rounds, 10)
  }

  /** A button by its accessible name (aria-label, else its text). */
  const button = (name: string) => k.all('button').find((element) => (element.getAttribute('aria-label') ?? textOf(element)) === name) ?? null
  /** The calls to a path suffix, optionally of one method. */
  const to = (suffix: string, method?: string) => calls.filter((call) => call.path.endsWith(suffix) && (method === undefined || call.method === method))

  return { k, world, calls, mount, button, to, restore: () => { globalThis.fetch = original } }
}

export type EncashmentKit = Awaited<ReturnType<typeof encashmentKit>>
