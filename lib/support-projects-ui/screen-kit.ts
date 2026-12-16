/**
 * Test support for the Support Projects screens: a fake browser with a signed-in person, a sidebar that holds the Support rows with the rights a test asks for, a stand-in router that keeps the
 * address, and a fake SERVER behind `fetch` that answers in the producer's shapes. The real screens, scaffolds, services and client run on top: only the network is replaced, so a screen that asks for
 * the wrong thing gets the wrong rows, and every call is recorded (`calls`).
 *
 * Imported only by tests, after dom-test-kit (it needs the fake DOM) and from inside the test, like lib/leads/screen-kit.ts, whose method it follows.
 */

import type { ReactElement } from 'react'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { h } from '../scaffolds/h'
import type {
  GanttFeedData,
  ImplementationsData,
  SupportProjectDetail,
  SupportProjectListItem,
  SupportProjectOptions,
  SupportProjectTicket,
  SupportProjectTicketOption,
} from '../../types/support-projects'
import { detail as detailFixture, ME, options as optionsFixture } from './fixtures'

export interface Call {
  method: string
  /** The path under `/api`, for example `/support-projects/21/tickets`. */
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

/** What a responder answers: a whole body, or `{ __status, message, errors? }` for a refusal under that HTTP status. */
export type Responder = (call: Call) => unknown | Promise<unknown>

export interface Rights {
  view: 0 | 1
  add: 0 | 1
  edit: 0 | 1
  delete: 0 | 1
}

export const ALL_RIGHTS: Rights = { view: 1, add: 1, edit: 1, delete: 0 }
export const LOOK_ONLY: Rights = { view: 1, add: 0, edit: 0, delete: 0 }

const TENANT = 6
const PROFILE = 5

const row = (id: number, label: string, accessLink: string, rights: Rights) => ({
  id, label, icon: null, access_link: accessLink, page_type: 'page', sort_order: id, parent_id: 300, children: [],
  can_view: rights.view, can_add: rights.add, can_edit: rights.edit, can_delete: rights.delete,
})

/** Support with the rows a test names. `null` leaves a row out: a person who holds no right on it has no row at all (revoking deletes the row). */
export function menu(rows: { projects: Rights | null; tickets: Rights | null }) {
  return [{
    id: 300, label: 'Support', icon: null, access_link: '/module/crm/support', page_type: null, sort_order: 1, parent_id: null,
    children: [
      ...(rows.tickets ? [row(310, 'Tickets', '/module/crm/support/tickets', rows.tickets)] : []),
      ...(rows.projects ? [row(311, 'Support Projects', '/module/crm/support/projects', rows.projects)] : []),
    ],
  }]
}

export async function screenKit(opts: { search?: string; pathname?: string; respond?: Responder; projects?: Rights | null; tickets?: Rights | null; userId?: string } = {}) {
  const k = await kit()
  const router = await routerHarness(opts.search ?? '', opts.pathname ?? '/module/crm/support/projects')
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */

  const projects = opts.projects === undefined ? ALL_RIGHTS : opts.projects
  const tickets = opts.tickets === undefined ? ALL_RIGHTS : opts.tickets
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: TENANT, syear: 2026, user_id: Number(opts.userId ?? ME), user_profile_id: PROFILE }))
  // The sidebar hook reads its first answer from the tab's own storage when it mounts, which is where the rights come from.
  k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data: menu({ projects, tickets }) }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.startsWith('/api') ? url.pathname.slice('/api'.length) : url.pathname,
      query: url.searchParams,
      body: init?.body ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)
    try {
      const answer = opts.respond ? await opts.respond(call) : undefined
      const body = answer === undefined ? { status: 0, message: `The fake server has no answer for ${call.method} ${call.path}.`, __status: 404 } : answer
      const status = (body as { __status?: number }).__status ?? 200
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    } catch (cause) {
      // A responder that throws is a dropped connection: fetch itself rejects, as it does when the network is gone.
      throw cause instanceof Error ? cause : new TypeError('Failed to fetch')
    }
  }) as typeof fetch

  // gcTime 0: React Query otherwise keeps a five-minute timer per cached query, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const wrap = (element: ReactElement) => router.wrap(h(QueryClientProvider, { client }, h(AuthContext.Provider, { value: { user: null } as never }, element)))

  return {
    k,
    router,
    calls,
    wrap,
    mount: async (element: ReactElement, settle = 60) => { await k.render(wrap(element)); await k.tick(settle) },
    /** Calls to one endpoint: by method and the exact path under `/api`. */
    to: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
    restore: () => { globalThis.fetch = original; client.clear() },
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * The fake server
 * ──────────────────────────────────────────────────────────────────────── */

export interface World {
  projects?: SupportProjectListItem[]
  options?: SupportProjectOptions
  /** By project id; a project with no entry is built from its list line. */
  details?: Record<string, SupportProjectDetail>
  tickets?: Record<string, SupportProjectTicket[]>
  ticketOptions?: SupportProjectTicketOption[]
  /** The Gantt feed by project id ('*' for any). */
  feeds?: Record<string, GanttFeedData>
  implementations?: Record<string, ImplementationsData>
  /** Overrides by `METHOD /path`, for example `'POST /support-projects'`. They win over everything above. */
  answers?: Record<string, unknown | Responder>
}

export const ok = (data: unknown, message = 'ok') => ({ status: 1, message, data })
export const refusal = (status: number, message: string, errors?: Record<string, string[]>) => ({ status: 0, message, ...(errors ? { errors } : {}), __status: status })

/** The Support Projects routes, answering the way the producer does: the list filters and pages, and a project that is not there is a 404 (never a 403). */
export function projectsServer(world: World): Responder {
  return (call) => {
    const key = `${call.method} ${call.path}`
    const custom = world.answers?.[key]
    if (custom !== undefined) return typeof custom === 'function' ? (custom as Responder)(call) : custom

    const projects = world.projects ?? []
    const idIn = (pattern: RegExp) => pattern.exec(call.path)?.[1] ?? ''

    if (key === 'GET /support-projects') {
      const q = call.query.get('search')?.toLowerCase() ?? ''
      const filtered = projects.filter((p) => {
        if (q && !p.name.toLowerCase().includes(q) && !(p.customer?.name ?? '').toLowerCase().includes(q)) return false
        if (call.query.get('status') && p.status !== call.query.get('status')) return false
        if (call.query.get('customer') && String(p.customer?.id) !== call.query.get('customer')) return false
        if (call.query.get('parent') && String(p.parent?.id) !== call.query.get('parent')) return false
        if (call.query.get('department') && !p.departments.some((d) => String(d.id) === call.query.get('department'))) return false
        return true
      })
      const perPage = Math.max(1, Number(call.query.get('per_page') ?? 12))
      const page = Math.max(1, Number(call.query.get('page') ?? 1))
      return ok({
        projects: filtered.slice((page - 1) * perPage, page * perPage),
        pagination: { current_page: page, last_page: Math.max(1, Math.ceil(filtered.length / perPage)), per_page: perPage, total: filtered.length },
      })
    }
    if (key === 'GET /support-projects/options') {
      const base = world.options ?? optionsFixture()
      const search = call.query.get('search')?.toLowerCase()
      return ok(search ? { ...base, customers: base.customers.filter((c) => c.name.toLowerCase().includes(search)) } : base)
    }
    if (call.method === 'GET' && /^\/support-projects\/\d+$/.test(call.path)) {
      const id = idIn(/\/(\d+)$/)
      const found = world.details?.[id] ?? (projects.find((p) => String(p.id) === id) ? detailFixture(projects.find((p) => String(p.id) === id)) : null)
      return found ? ok(found) : refusal(404, 'This Support Project could not be found, or you do not have access to it.')
    }
    if (call.method === 'GET' && /^\/support-projects\/\d+\/tickets$/.test(call.path)) {
      return ok({ tickets: world.tickets?.[idIn(/\/(\d+)\/tickets$/)] ?? [], viewer: { can_read_ticket_text: true }, task_links_enabled: true })
    }
    if (key === 'GET /support-projects/ticket-options') {
      const search = call.query.get('search')?.toLowerCase()
      return ok({ tickets: (world.ticketOptions ?? []).filter((t) => !search || (t.title ?? '').toLowerCase().includes(search)), capped: false })
    }
    if (call.method === 'POST' && /^\/support-projects\/\d+\/tickets$/.test(call.path)) {
      return ok({ ticket_id: String(call.body?.ticket_id), project_id: idIn(/\/(\d+)\/tickets$/), already_linked: false }, 'Ticket linked.')
    }
    if (call.method === 'DELETE' && /^\/support-projects\/\d+\/tickets\/\d+$/.test(call.path)) return { status: 1, message: 'Ticket unlinked.' }
    if (call.method === 'GET' && call.path === '/task-management/gantt') {
      const feed = world.feeds?.[call.query.get('project_id') ?? ''] ?? world.feeds?.['*']
      return feed ? ok(feed) : refusal(404, 'Project not found.')
    }
    if (call.method === 'GET' && /^\/task-management\/projects\/\d+\/implementations$/.test(call.path)) {
      const found = world.implementations?.[idIn(/projects\/(\d+)\//)]
      return found ? ok(found) : ok({ summary: { total: 0, active: 0, late: 0 }, implementations: [] })
    }
    if (call.method === 'PUT' && /^\/task-management\/projects\/\d+\/members$/.test(call.path)) return ok([], 'Team updated.')
    return undefined
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * What a test can do with the screen it mounted
 * ──────────────────────────────────────────────────────────────────────── */

type Kit = Awaited<ReturnType<typeof kit>>

export function helpers(k: Kit) {
  const doc = k.w.document as Document
  /** Types into a field or chooses in a native select, the way the browser tells React (the value setter of the prototype, then the event). */
  const setValue = async (el: Element, value: string) => {
    const proto = el.tagName === 'SELECT' ? k.w.HTMLSelectElement.prototype : k.w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await k.act(async () => { el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
  }
  const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  const controls = (within: ParentNode = doc) => Array.from(within.querySelectorAll('button, a[href]')) as HTMLElement[]
  /** A button or link by its accessible name or its visible text, exactly. */
  const button = (name: string, within: ParentNode = doc) => controls(within).find((el) => nameOf(el) === name || (el.textContent ?? '').replace(/\s+/g, ' ').trim() === name) ?? null
  const buttons = (name: string, within: ParentNode = doc) => controls(within).filter((el) => nameOf(el) === name || (el.textContent ?? '').replace(/\s+/g, ' ').trim() === name)
  const select = (label: string) => doc.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement | null
  const text = () => doc.body.textContent ?? ''
  /** Everything the screen is saying in an alert right now (a page can hold several alert regions, most of them empty). */
  const alertText = () => Array.from(doc.querySelectorAll('[role="alert"]')).map((el) => el.textContent ?? '').join(' ').trim()
  const press = async (el: Element | null, settle = 40) => {
    if (!el) throw new Error('the control to press is not on the screen')
    await k.click(el)
    await k.tick(settle)
  }
  const rows = () => k.all('tbody tr')
  return { setValue, nameOf, controls, button, buttons, select, text, alertText, press, rows }
}

/**
 * What a screen reader would say for an element, as one line: the text that is not hidden from it, with a space where one element ends and the next begins (the browsers' own name computation puts a
 * space between block and flex items, which is what these screens are made of, and `textContent` would run "TKT-0041" into the title that follows it).
 */
export function spoken(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? ''
  if (node.nodeType !== 1) return ''
  const el = node as Element
  if (el.getAttribute('aria-hidden') === 'true') return ''
  return ` ${Array.from(el.childNodes).map(spoken).join('')} `
}

export const said = (node: Node): string => spoken(node).replace(/\s+/g, ' ').trim()
