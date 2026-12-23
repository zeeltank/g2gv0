/**
 * Test support for the Releases screen: a fake browser with a signed-in person, a fake SERVER behind `fetch` that answers `/api/platform/releases/*` in the shapes of CONTRACT.md
 * section 6, and the real screen, client, hooks and scaffolds on top. Imported only by tests.
 *
 * Only `fetch` is replaced, so the real client's address building, envelope reading and error mapping run. Every call is recorded in `calls`. The world is READ AT CALL TIME, so a test
 * can change what the server will say next and then make the screen read again, which is how a save is followed by a read without any code of the screen's own being involved.
 */
import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { DocPage, ModuleOption, Release, ReleaseDetail, ReleaseDetailWithDocs, ReleaseSummary, SearchResponse } from '@/services/releases/types'

export type Kit = Awaited<ReturnType<typeof kit>>

export interface Call {
  method: string
  /** The path under `/platform`, for example `/releases/summary`. */
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

/** A refusal as the server sends it: the platform envelope with `success: false`, a sentence, and a field map or null. */
export const failure = (status: number, message: string, errors: Record<string, string[]> | null = null) => ({ __status: status, message, errors })

type Failure = ReturnType<typeof failure>
type Handler = (call: Call) => unknown | Promise<unknown>
type Answer = object | string | number | boolean | null | Handler

export interface ReleasesWorld {
  summary?: ReleaseSummary | Failure | Handler
  list?: Release[] | Failure
  /** What a reader reads of a version. */
  details?: Record<string, ReleaseDetail | Failure>
  /** What a platform owner reads of it with `?include=docs`. */
  edits?: Record<string, ReleaseDetailWithDocs | Failure>
  /** `1.2.0/how-it-works` to the doc. */
  docs?: Record<string, DocPage | Failure>
  search?: (query: string, version: string | null) => SearchResponse | Failure
  modules?: ModuleOption[] | Failure
  /** Overrides by `METHOD /path`, for example `'PUT /releases/12'`. They win over everything above. */
  answers?: Record<string, Answer>
  /** The fake server throws (as `fetch` does with no connection) instead of answering. */
  offline?: boolean
}

function jsonOf(data: unknown): { status: number; body: Record<string, unknown> } {
  const status = (data as { __status?: number } | null)?.__status ?? 200

  if (status >= 400) {
    const refusal = data as { message?: string; errors?: unknown }

    return { status, body: { success: false, message: refusal.message ?? 'Failed', data: null, errors: refusal.errors ?? null } }
  }

  return { status, body: { success: true, message: 'ok', data } }
}

export function fakeServer(world: ReleasesWorld) {
  const calls: Call[] = []
  const original = globalThis.fetch

  const route = async (call: Call): Promise<unknown> => {
    const custom = world.answers?.[`${call.method} ${call.path}`]

    if (custom !== undefined) return typeof custom === 'function' ? custom(call) : custom

    const answer = async (value: unknown) => (typeof value === 'function' ? (value as Handler)(call) : value)

    if (call.method === 'GET' && call.path === '/releases/summary') return (await answer(world.summary)) ?? failure(404, 'The fake server has no summary.')

    if (call.method === 'GET' && call.path === '/releases') {
      const rows = world.list

      if (!rows || !Array.isArray(rows)) return rows ?? failure(404, 'The fake server has no list.')

      return { rows, total: rows.length, page: 1, per_page: 100, has_more: false }
    }

    if (call.method === 'GET' && call.path === '/releases/search') {
      return world.search?.(call.query.get('q') ?? '', call.query.get('version')) ?? { query: call.query.get('q') ?? '', results: [], truncated: false }
    }

    if (call.method === 'GET' && call.path === '/releases/modules') {
      const modules = world.modules ?? []

      return Array.isArray(modules) ? { modules } : modules
    }

    const version = /^\/releases\/(\d+\.\d+\.\d+)$/.exec(call.path)

    if (call.method === 'GET' && version) {
      const source = call.query.get('include') === 'docs' ? world.edits : world.details

      return source?.[version[1]] ?? failure(404, 'There is no such release.')
    }

    const doc = /^\/releases\/(\d+\.\d+\.\d+)\/docs\/([a-z0-9-]+)$/.exec(call.path)

    if (call.method === 'GET' && doc) return world.docs?.[`${doc[1]}/${doc[2]}`] ?? failure(404, 'There is no such page.')

    return failure(404, `The fake server has no answer for ${call.method} ${call.path}.`)
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    if (world.offline) throw new TypeError('fetch failed')

    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.slice(url.pathname.indexOf('/platform') + '/platform'.length),
      query: url.searchParams,
      body: init?.body ? JSON.parse(init.body) : undefined,
    }

    calls.push(call)

    const { status, body } = jsonOf(await route(call))

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  return { calls, restore: () => { globalThis.fetch = original } }
}

/** What a test can do with the screen it mounted. */
export function helpers(k: Kit) {
  const doc = k.w.document as Document
  const text = () => (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
  /** What a screen reader would call the control: its label, or else its text without what is hidden from it (the keycap beside "Search"). */
  const nameOf = (el: HTMLElement) => {
    const label = el.getAttribute('aria-label')

    if (label) return label

    const copy = el.cloneNode(true) as HTMLElement

    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())

    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
  }
  const buttons = (within: ParentNode = doc) => Array.from(within.querySelectorAll('button, a[href]')) as HTMLElement[]
  /** A button or link by its visible text or accessible name, exactly. */
  const button = (name: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el) === name) ?? null
  const settle = async (rounds = 3, ms = 30) => { for (let i = 0; i < rounds; i += 1) await k.tick(ms) }
  const press = async (el: Element | null, rounds = 3) => {
    assert.ok(el, 'the control exists')
    await k.click(el)
    await settle(rounds)
  }
  const setValue = async (el: Element, value: string) => {
    const proto = el.tagName === 'SELECT' ? k.w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype

    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await k.act(async () => { el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
    await settle(1)
  }
  /** A key pressed with a modifier, on the document the way a browser delivers it. Resolves to false when something called preventDefault on it. */
  const chord = async (key: string, modifiers: { ctrlKey?: boolean; metaKey?: boolean } = {}, target: Element = doc.body) => {
    let delivered = true

    await k.act(async () => { delivered = target.dispatchEvent(new k.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })) })
    await settle(2)

    return delivered
  }
  /** The control with this accessible name inside the page, by its label text (a `label` that points at it). */
  const field = (label: string) => {
    const found = Array.from(doc.querySelectorAll('label')).find((el) => (el.textContent ?? '').trim() === label)

    return found ? (doc.getElementById(found.getAttribute('for') ?? '') as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null) : null
  }
  const dialog = () => doc.querySelector('[role="dialog"], [role="alertdialog"]') as HTMLElement | null

  return { text, nameOf, buttons, button, settle, press, setValue, chord, field, dialog }
}

export interface MountOptions {
  search?: string
  pathname?: string
  /** The clock of "this year": fixed so that a date reads the same on every day the test runs. */
  now?: Date
  /** The person's own profile and organisation are what the cache is keyed by. */
  userId?: number
}

/** Mounts the real Releases screen with a fake server behind it. */
export async function mountReleases(world: ReleasesWorld, options: MountOptions = {}) {
  const k = await kit()
  const router = await routerHarness(options.search ?? '', options.pathname ?? '/platform-services/releases')

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: options.userId ?? 28, syear: 2026, user_profile_id: 3 }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  const server = fakeServer(world)

  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the screen's own hooks load the CommonJS build of these two, and a second copy would be a second context.
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */

  const { ReleasesScreen } = await import('../../components/domain/releases/releases-screen')
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: 0 }, mutations: { gcTime: 0 } } })
  const now = options.now ?? new Date(2026, 11, 24, 12, 0, 0)

  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: String(options.userId ?? 28), email: 'a@b.c', name: 'Person', role: 'admin' } } as never }, k.h(ReleasesScreen, { now })),
  )))

  const helped = helpers(k)

  await helped.settle(4)

  return { k, router, client, calls: server.calls, restore: server.restore, ...helped }
}

export type Mounted = Awaited<ReturnType<typeof mountReleases>>
