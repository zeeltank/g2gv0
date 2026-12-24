import '../../../lib/scaffolds/dom-test-kit'
import { mock } from 'node:test'

import { kit } from '../../../lib/scaffolds/dom-test-kit'
import { routerHarness } from '../../../lib/signals/router-harness'
import type { HelpEntry, HelpModule } from '../../../services/help-guides/types'

/**
 * Test support for the Help guide screens: a fake browser with a signed-in person, a fake SERVER behind `fetch`, and the real components on top. It has no tests of its
 * own and is imported only by tests.
 *
 * Only `fetch` is replaced (and the two menu and rights reads that come from older services), so the real client runs: its address building, its envelope reading, its
 * Authorization header. The fake list filters the way the real one does (module, search words), so a screen that asks for the wrong thing gets the wrong rows. Every
 * call is recorded, so a test can read back what was asked and what was sent.
 */

export const entry = (id: number, over: Partial<HelpEntry> = {}): HelpEntry => ({
  id,
  document_id: 100 + id,
  title: `Guide ${id}`,
  summary: `What guide ${id} lets you do`,
  module_link: '/module/task-management',
  module_name: 'Task management',
  place_link: null,
  place_name: null,
  content_type: 'task',
  content_type_label: 'How to',
  scope: 'platform',
  status: 'published',
  sort_order: id,
  required_link: null,
  version: 1,
  size: 90_000,
  updated_at: '2026-12-12 10:00:00',
  verified_commit: null,
  can_edit: false,
  ...over,
})

export const ENTRIES: HelpEntry[] = [
  entry(1, { title: 'Create a task', summary: 'Create a task and assign it', place_link: '/module/task-management/my-tasks', place_name: 'My Tasks' }),
  entry(2, { title: 'Task management, start here', content_type: 'start_here', content_type_label: 'Start here', summary: 'Find your way around' }),
  entry(3, { title: 'Apply for leave', module_link: '/module/hrit-solutions', module_name: 'HRMS', summary: 'Apply for leave and see who approves it' }),
  entry(4, { title: 'Run the payroll', module_link: '/module/hrit-solutions', module_name: 'HRMS', content_type: 'reference', content_type_label: 'Reference' }),
]

export const MODULES: HelpModule[] = [
  { link: '/module/task-management', name: 'Task management', count: 2 },
  { link: '/module/hrit-solutions', name: 'HRMS', count: 2 },
  { link: '/module/crm', name: 'Sales & Marketing', count: 0 },
]

export interface World {
  entries?: HelpEntry[]
  /** Holds Help add and Help edit: the list answer says `can_add` and `can_edit`, and `/insights` answers 200 instead of 403. */
  author?: boolean
  /** Help add alone, or Help edit alone, when a test needs the two apart. They win over `author`. */
  canAdd?: boolean
  canEdit?: boolean
  /** The caller's organisation is the master organisation (`is_master` in the list answer). */
  master?: boolean
  /** The server refuses every read (403). */
  denied?: boolean
  /** The Help guide view right in the access answer. Default true. */
  helpAccess?: boolean
}

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
  authorization: string | null
  url: string
}

export function fakeServer(world: World) {
  const calls: Call[] = []
  const original = globalThis.fetch
  // Copied, so a test that writes does not change what the next test starts from.
  const all = [...(world.entries ?? ENTRIES)]

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    const path = url.pathname.replace(/^\/api\/platform\/help-guides/, '') || '/'
    const method = init?.method ?? 'GET'
    calls.push({ method, path, query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined, authorization: new Headers(init?.headers).get('Authorization'), url: String(input) })

    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    const ok = (data: unknown) => json(200, { success: true, message: 'ok', data, errors: null })

    if (world.denied) return json(403, { success: false, message: 'You do not have the right to open Help guide.', data: null, errors: null })

    if (method === 'GET' && path === '/') {
      const inModule = url.searchParams.get('module_link')
      const words = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
      const rows = all.filter((row) => (!inModule || row.module_link === inModule) && words.every((word) => `${row.title} ${row.summary}`.toLowerCase().includes(word)))

      return ok({ modules: MODULES, entries: rows, can_add: world.canAdd ?? world.author ?? false, can_edit: world.canEdit ?? world.author ?? false, is_master: world.master ?? false })
    }
    if (method === 'GET' && /^\/\d+\/file$/.test(path)) {
      return new Response(new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), { status: 200, headers: { 'Content-Type': 'application/pdf' } })
    }
    if (method === 'GET' && path === '/insights') {
      return (world.canEdit ?? world.author)
        ? ok({ zero_result_queries: [{ query: 'payslip', count: 3 }], not_helpful: [{ entry_id: 1, title: 'Create a task', count: 2 }], most_opened: [] })
        : json(403, { success: false, message: 'You may not.', data: null, errors: null })
    }
    if (method === 'POST' && path === '/events') return ok({ recorded: true })

    // The three writes of an author (contract section 4). The fake keeps what it was given, so a screen that reads again afterwards sees the change.
    if (method === 'POST' && path === '/entries') {
      const body = JSON.parse(init?.body ?? '{}') as Partial<HelpEntry> & { document_id: number }
      const created = entry(900 + all.length, { ...body, can_edit: true, module_name: MODULES.find((m) => m.link === body.module_link)?.name ?? 'Module' })
      all.push(created)

      return ok(created)
    }
    const one = /^\/entries\/(\d+)$/.exec(path)
    if (one && method === 'PUT') {
      const found = all.find((row) => row.id === Number(one[1]))
      if (!found) return json(404, { success: false, message: 'There is no such guide.', data: null, errors: null })
      Object.assign(found, JSON.parse(init?.body ?? '{}'))

      return ok(found)
    }
    if (one && method === 'DELETE') {
      const index = all.findIndex((row) => row.id === Number(one[1]))
      if (index >= 0) all.splice(index, 1)

      return ok({ removed: true })
    }

    return json(404, { success: false, message: `The fake server has no answer for ${method} ${path}.`, data: null, errors: null })
  }) as typeof fetch

  return { calls, restore: () => { globalThis.fetch = original } }
}

/** Mounts what `build` returns inside a router at `pathname`, the query and auth providers, with the fake server behind `fetch`. */
export async function mountHelp(
  world: World,
  options: { search?: string; pathname?: string; wide?: boolean },
  build: (k: Awaited<ReturnType<typeof kit>>) => Promise<unknown>,
) {
  const k = await kit()
  const router = await routerHarness(options.search ?? '', options.pathname ?? '/platform-services/help-guide')
  const server = fakeServer(world)

  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the screens' own hooks load the CommonJS build of these two, and a second copy would be a second context.
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../auth/gtg-auth') as typeof import('../../auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'secret-token', sub_institute_id: 6, user_id: 28, syear: 2026, user_profile_id: 3 }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const wide = options.wide ?? true
  // `wide` is a desktop window: both the two-pane breakpoint and the roomy-search one match. A phone matches neither.
  const matchMedia = (query: string) => ({ matches: wide && (query.includes('1024') || query.includes('640')), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  k.w.matchMedia = matchMedia as never
  Object.defineProperty(globalThis, 'matchMedia', { value: matchMedia, configurable: true, writable: true })

  const { sidebarService } = await import('../../../services/navigation/sidebar')
  mock.method(sidebarService, 'getMenu', (async () => ({
    status_code: 1,
    message: 'ok',
    data: [
      {
        id: 3, label: 'Task management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 1, level: 1, parent_id: null,
        children: [{ id: 31, label: 'My Tasks', icon: null, access_link: '/module/task-management/my-tasks', page_type: null, sort_order: 1, level: 2, parent_id: 3, children: [] }],
      },
    ],
  })) as never)

  const { platformServicesAccessService } = await import('../../../services/platform/access')
  mock.method(platformServicesAccessService, 'get', (async () => ({
    status_code: 1,
    message: 'ok',
    data: { modules: {}, event_bus: false, audit: false, platform_administration: false, whats_coming: false, document_library: true, process_builder: false, help_guide: world.helpAccess ?? true, ai: {} },
  })) as never)

  const element = await build(k)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'admin' } } as never }, element),
  )))
  for (let i = 0; i < 4; i += 1) await k.tick(40)

  return { k, router, calls: server.calls, restore: server.restore }
}

export type Mounted = Awaited<ReturnType<typeof mountHelp>>

export const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
export const lists = (m: Mounted) => m.calls.filter((c) => c.method === 'GET' && c.path === '/')
export const posted = (m: Mounted, kind: string) => m.calls.filter((c) => c.method === 'POST' && c.path === '/events' && c.body?.kind === kind)
