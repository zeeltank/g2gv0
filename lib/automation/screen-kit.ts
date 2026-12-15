/**
 * Test support for the Workflows screens: a fake browser with a signed-in person, a fake SERVER behind `fetch`, and the real components, scaffolds and client on top. It has no
 * tests of its own and is imported only by tests.
 *
 * ── WHAT IS FAKED, AND WHY IT IS THE NETWORK ────────────────────────────────
 *
 * Only `fetch` is replaced. `lib/platform/automations.ts` is an ES module whose functions cannot be reassigned from a test, and replacing the client would also leave its
 * query-string building, its envelope reading and its error mapping untested. So the real client runs, and the server it talks to is a table of answers that FILTERS AND PAGES
 * like the real one (status, scope, trigger, search, mine, module, `from`, page, limit, `has_more`), so a screen that asks for the wrong thing gets the wrong rows.
 *
 * Every call is recorded (`calls`), so a test can assert what the screen asked, how often, and with which key.
 */
import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type {
  AutomationDetail, AutomationRegistry, AutomationRow, AutomationRun, AutomationRunDetail, ClockHealth,
} from '../platform/automations'
import type { SchedulerPayload } from '../platform/scheduler'
import { automationDetail, automationRow, clockHealth, runDetail } from './fixtures'
import { schedulerRefusal } from './jobs-fixtures'

export type Kit = Awaited<ReturnType<typeof kit>>

export interface Call {
  method: string
  /** The path under `/platform`, for example `/automations/1/run`. */
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

/** What an answer may be: data, a failure `{ __status, message, errors? }`, or a function of the call (it may return a promise, to hold an answer back). */
export type AnswerFn = (call: Call) => unknown | Promise<unknown>
/** Written as a union of the shapes (and not `unknown | AnswerFn`, which TypeScript collapses to `unknown`) so that a function written inline gets its `call` typed. */
export type Answer = AnswerFn | object | string | number | boolean | null

export interface World {
  automations?: AutomationRow[]
  details?: Record<number, Partial<AutomationDetail>>
  runs?: AutomationRun[]
  runDetails?: Record<number, AutomationRunDetail>
  health?: ClockHealth | { __status: number; message: string }
  registry?: Partial<AutomationRegistry>
  /** The system jobs payload for `GET /scheduler/tasks`. */
  jobs?: SchedulerPayload
  /** Catalogue keys of system jobs whose scheduled pass is going right now (the fake refuses "Run now" for them, as the server does). */
  running?: string[]
  /** The platform registry (`GET /registry`) the System jobs screen reads module names from. */
  platformModules?: Array<{ key: string; label: string }>
  /** Overrides by `METHOD /path`, for example `'POST /automations/1/run'`. They win over everything above. */
  answers?: Record<string, Answer>
  /** The person's own user id: the rows `mine=1` keeps are those this person owns. */
  me?: number
}

/** The id of the signed-in person in `userData`, and so of "Only mine". */
export const ME = 5

/** A refusal as the server sends it. With no field map the real body says `"errors": null` (`AiController::failure()` defaults it to null), so that is what the fake sends: a screen must cope with it, and with the map when there is one. */
const failure = (status: number, message: string, errors: Record<string, unknown> | null = null) => ({ __status: status, message, errors })

export function jsonOf(data: unknown): { status: number; body: Record<string, unknown> } {
  const status = (data as { __status?: number } | null)?.__status ?? 200
  if (status >= 400) {
    const f = data as { message?: string; errors?: unknown }

    return { status, body: { success: false, message: f.message ?? 'Failed', data: null, errors: f.errors ?? null } }
  }

  return { status, body: { success: true, message: 'ok', data } }
}

function page<T>(rows: T[], query: URLSearchParams) {
  const limit = Math.max(1, Math.min(100, Number(query.get('limit') ?? 25)))
  const number = Math.max(1, Number(query.get('page') ?? 1))

  return { rows: rows.slice((number - 1) * limit, number * limit), total: rows.length, page: number, per_page: limit, has_more: number * limit < rows.length }
}

/** Installs the fake server on `globalThis.fetch` and returns what was asked of it. `restore()` puts the real one back. */
export function fakeServer(world: World) {
  const calls: Call[] = []
  const original = globalThis.fetch
  const me = world.me ?? ME

  const rowsFor = (query: URLSearchParams): AutomationRow[] => (world.automations ?? []).filter((row) => {
    if (query.get('module') && row.module !== query.get('module')) return false
    if (query.get('status') && row.status !== query.get('status')) return false
    if (query.get('scope') && row.scope_type !== query.get('scope')) return false
    if (query.get('trigger') && row.trigger_kind !== query.get('trigger')) return false
    if (query.get('mine') && row.owner.id !== me) return false
    const q = query.get('q')?.toLowerCase()

    return !q || row.name.toLowerCase().includes(q)
  })

  const runsFor = (query: URLSearchParams): AutomationRun[] => (world.runs ?? []).filter((run) => {
    if (query.get('automation_id') && String(run.automation?.id) !== query.get('automation_id')) return false
    if (query.get('status') && run.status !== query.get('status')) return false
    const from = query.get('from')
    if (from && run.created_at && Date.parse(run.created_at.utc) < Date.parse(from)) return false

    return true
  }).sort((a, b) => b.id - a.id)

  const route = (call: Call): unknown => {
    const key = `${call.method} ${call.path}`
    const custom = world.answers?.[key]
    if (custom !== undefined) return typeof custom === 'function' ? (custom as (c: Call) => unknown)(call) : custom

    const id = (pattern: RegExp) => Number(pattern.exec(call.path)?.[1])
    if (call.method === 'GET' && call.path === '/automations') return page(rowsFor(call.query), call.query)
    if (call.method === 'GET' && call.path === '/automations/health') return world.health ?? clockHealth()
    if (call.method === 'GET' && call.path === '/automations/registry') {
      return { modules: [], triggers: [], actions: [], scopes: [], timezone: 'Asia/Kolkata', zones: ['Asia/Kolkata'], templates: [], limits: { max_steps: 12, max_people_per_step: 500 }, roles: [], ...world.registry }
    }
    if (call.method === 'GET' && call.path === '/automations/runs') return page(runsFor(call.query), call.query)
    if (call.method === 'GET' && /^\/automations\/runs\/\d+$/.test(call.path)) {
      const found = (world.runs ?? []).find((run) => run.id === id(/\/(\d+)$/))

      return world.runDetails?.[id(/\/(\d+)$/)] ?? (found ? runDetail(found) : failure(404, 'There is no such run.'))
    }
    if (call.method === 'GET' && /^\/automations\/\d+$/.test(call.path)) {
      const found = (world.automations ?? []).find((row) => row.id === id(/\/(\d+)$/))

      return found ? automationDetail({ ...found, ...world.details?.[found.id] }) : failure(404, 'There is no such workflow.')
    }
    if (call.method === 'POST' && /^\/automations\/\d+\/run$/.test(call.path)) return { run_id: 900, created: true, status: 'queued' }
    if (call.method === 'POST' && /^\/automations\/\d+\/(pause|resume)$/.test(call.path)) return { id: id(/\/(\d+)\//), status: call.path.endsWith('pause') ? 'paused' : 'active' }
    if (call.method === 'DELETE' && /^\/automations\/\d+$/.test(call.path)) return { id: id(/\/(\d+)$/) }
    if (call.method === 'POST' && /^\/automations\/runs\/\d+\/(cancel|retry)$/.test(call.path)) return { run_id: id(/\/(\d+)\//), status: call.path.endsWith('cancel') ? 'cancelled' : 'queued' }
    // The server adds its own clock to the list when it answers (`SchedulerController::index()`), so a fixture that has none still gets the real shape.
    if (call.method === 'GET' && call.path === '/scheduler/tasks') return world.jobs ? { ...world.jobs, now: world.jobs.now ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') } : failure(404, 'No jobs.')
    // The two system-job writes refuse what the controller refuses (jobs-fixtures.ts `schedulerRefusal`), with the real message and the real field labels, and answer with what it
    // answers: a save says the expression it stored, a reset says whether it deleted a row, a run says what ran and for whom.
    if (call.method === 'POST' && call.path === '/scheduler/tasks') {
      const refused = schedulerRefusal(world.jobs?.tasks ?? [], 'save', call.body, world.running)
      if (refused) return refused
      if (call.body?.reset) return { reset: true }
      const found = world.jobs?.tasks.find((t) => t.task_key === call.body?.task_key)
      const given = (call.body?.schedule ?? {}) as Record<string, string>
      const shipped = (found?.shipped_expression ?? '* * * * *').split(/\s+/)
      const expression = ['minute', 'hour', 'day', 'month', 'day_of_week'].map((name, index) => given[name] ?? shipped[index]).join(' ')

      return { task_key: call.body?.task_key, expression }
    }
    if (call.method === 'POST' && call.path === '/scheduler/tasks/run') {
      const refused = schedulerRefusal(world.jobs?.tasks ?? [], 'run', call.body, world.running)
      if (refused) return refused
      const found = world.jobs?.tasks.find((t) => t.task_key === call.body?.task_key)

      return { task_key: call.body?.task_key, command: found?.command ?? null, label: found?.label ?? call.body?.task_key, sub_institute_id: 1, exit_code: 0, ok: true, output: 'Nothing to do.' }
    }
    if (call.method === 'GET' && call.path === '/registry') return { modules: world.platformModules ?? [], components: [], workflows: [], approver_types: [], escalation_actions: [], custom_field_tables: [], problems: [] }

    return failure(404, `The fake server has no answer for ${key}.`)
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.slice(url.pathname.indexOf('/platform') + '/platform'.length),
      query: url.searchParams,
      body: init?.body ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)

    // An answer written as `() => { throw new TypeError('Failed to fetch') }` is a dropped connection: this async function rejects, as fetch does.
    const { status, body } = jsonOf(await route(call))

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  return { calls, restore: () => { globalThis.fetch = original } }
}

export { failure }

/** What a test can do with the screen it mounted. */
export function helpers(k: Kit) {
  const doc = k.w.document as Document
  const setValue = async (el: Element, value: string) => {
    const proto = el.tagName === 'SELECT' ? k.w.HTMLSelectElement.prototype : k.w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await k.act(async () => { el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
  }
  const buttons = (within: ParentNode = doc) => Array.from(within.querySelectorAll('button, a[href]')) as HTMLElement[]
  const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  /** A button or link by its visible text or its accessible name, exactly. */
  const button = (name: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el) === name || (el.textContent ?? '').trim() === name) ?? null
  const buttonStarting = (prefix: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el).startsWith(prefix)) ?? null
  const press = async (el: Element | null, settle = 20) => {
    assert.ok(el, 'the button exists')
    await k.click(el)
    await k.tick(settle)
    await k.tick(settle)
  }
  const text = () => doc.body.textContent ?? ''
  const rows = () => k.all('li[data-automation]')
  const runRows = () => k.all('li[data-run]')
  const dialog = () => k.one('[role="dialog"]')
  const alertDialog = () => k.one('[role="alertdialog"]')
  /** Opens the menu of a row the way a keyboard does (Radix opens a menu on Enter), and returns what is in it. */
  const openMenu = async (label: string) => {
    const trigger = buttons().find((el) => el.getAttribute('aria-label') === label)
    assert.ok(trigger, `there is a menu button called "${label}"`)
    await k.act(async () => { trigger!.dispatchEvent(new k.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await k.tick(30)

    return k.all('[role="menuitem"]').map((item) => (item.textContent ?? '').trim())
  }
  const menuItem = (name: string) => k.all('[role="menuitem"]').find((item) => (item.textContent ?? '').trim() === name) ?? null
  const selectIn = (label: string) => {
    const found = Array.from(doc.querySelectorAll('label')).find((l) => (l.textContent ?? '').trim() === label)

    return found ? (doc.getElementById(found.getAttribute('for') ?? '') as HTMLSelectElement | HTMLInputElement | null) : null
  }

  return { setValue, buttons, button, buttonStarting, press, text, rows, runRows, dialog, alertDialog, openMenu, menuItem, selectIn }
}

/** A fake browser with a signed-in person, the fake server, and a stand-in router that keeps the address. */
export async function mountWorld(world: World, search = '', pathname = '/platform-services/workflow') {
  const k = await kit()
  const router = await routerHarness(search, pathname)
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: world.me ?? ME }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const server = fakeServer(world)

  return { k, router, calls: server.calls, restore: server.restore, ...helpers(k) }
}

export { automationRow }
