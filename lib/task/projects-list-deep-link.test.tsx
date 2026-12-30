import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { routerHarness } from '../signals/router-harness'

// The list pulls in the project page, whose workstream map imports a style sheet that the test runner cannot load: any `.css` that is required is answered with an empty module.
createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => {
  module.exports = {}
}

/**
 * `?project=<id>` on the Projects & Workstreams screen: a link from outside (the Projects tab of a CRM organization) opens that project, once, after the list has been read. An id the person
 * cannot see leaves them on the list; the key leaves the address so a refresh returns to the list; `?view=` is left alone. The real list screen in the repo's fake browser, with only `fetch`
 * replaced by a small server: project 7 and 8 are in the list, project 40 exists but is not on this page of the list, and everything else is "not found".
 */

const PROJECT = (id: string, name: string) => ({
  id, code: `PRJ-0000${id}`, name, category: null, description: `About ${name}`, department_id: null, department: null, sponsor_id: null, sponsor: null,
  manager_id: '63', manager: 'Milan', team_size: null, priority: 'Medium', status: 'IN PROGRESS', start_date: '2026-08-01', due_date: '2026-12-31', budget_estimate: null,
  client_name: null, crm_organization_id: null, crm_organization_name: null, crm_opportunity_id: null, crm_opportunity_name: null, regulatory_flags: [],
  members_count: 6, tasks_total: 12, tasks_completed: 3, progress: 25, progress_basis: { source: 'TASKS', done: 3, total: 12, deliverables: { done: 0, total: 0 }, tasks: { done: 3, total: 12 } },
  archived_at: null,
})

interface Call { method: string; path: string; query: URLSearchParams }

async function screen(search: string) {
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  k.w.history.replaceState({}, '', `/module/task-management/projects-and-workstreams${search}`)
  const listed = [PROJECT('7', 'G2G'), PROJECT('8', 'Kiosk')]
  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const method = init?.method ?? 'GET'
    calls.push({ method, path: url.pathname, query: url.searchParams })
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname.endsWith('/task-management/projects/options')) return reply(200, { status: 1, message: 'ok', data: { users: [], departments: [], tasks: [], categories: [], statuses: ['PLANNING', 'IN PROGRESS'], priorities: [] } })
    if (method === 'GET' && url.pathname.endsWith('/task-management/projects')) return reply(200, { status: 1, message: 'ok', data: { projects: listed, pagination: { current_page: 1, last_page: 4, per_page: 12, total: 40 } } })
    const one = /\/task-management\/projects\/(\d+)$/.exec(url.pathname)
    if (method === 'GET' && one) {
      if (['7', '8', '40'].includes(one[1])) return reply(200, { status: 1, message: 'ok', data: PROJECT(one[1], one[1] === '40' ? 'Far away' : 'Listed') })
      return reply(404, { status: 0, message: 'Project not found.' })
    }
    return reply(404, { status: 0, message: 'not found' })
  }) as typeof fetch

  const { ProjectsListView } = await import('../../components/domain/task/projects-list-view')
  // The Timeline view (`?view=timeline`) is the Gantt, which reads and writes its own settings through the app router.
  const router = await routerHarness(search, '/module/task-management/projects-and-workstreams')
  // The project page asks who may create a task (use-may-create-task.ts), which needs the signed-in person and a query client, as the app root gives every screen. `require`, as the screen kit does: the page
  // must read the very context object this file provides.
  const load = createRequire(import.meta.url)
  const { AuthContext } = load('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = load('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(ProjectsListView)))))
  await k.tick(120)

  /** The project pages that were opened: every project whose workstreams the page asked for. */
  const opened = () => [...new Set(calls.filter((c) => /\/task-management\/projects\/\d+\/workstreams$/.test(c.path)).map((c) => /projects\/(\d+)\//.exec(c.path)![1]))]
  const records = (id: string) => calls.filter((c) => c.method === 'GET' && c.path.endsWith(`/task-management/projects/${id}`)).length
  const cards = () => k.all('h3').map((heading) => heading.textContent)
  return { k, calls, opened, records, cards, address: () => `${k.w.location.pathname}${k.w.location.search}`, restore: () => { globalThis.fetch = original; client.clear() } }
}

describe('?project= on the Projects screen', () => {
  afterEach(disposeAll)

  it('opens a project that is in the list once the list has been read, without asking for it by itself first', async () => {
    const s = await screen('?project=8')
    try {
      assert.deepEqual(s.opened(), ['8'])
      assert.equal(s.records('8'), 1, 'only the project page asked for it: the list already had it')
    } finally { s.restore() }
  })

  it('opens a project that is not on this page of the list, after asking the server whether the person may see it', async () => {
    const s = await screen('?project=40')
    try {
      assert.equal(s.records('40') >= 1, true, 'the person\'s right to see it was asked of the server')
      assert.deepEqual(s.opened(), ['40'])
    } finally { s.restore() }
  })

  it('ignores an id the person cannot see: the list stays and nothing is opened', async () => {
    const s = await screen('?project=99')
    try {
      assert.deepEqual(s.opened(), [])
      assert.deepEqual(s.cards(), ['G2G', 'Kiosk'])
      absent(s.k.one('[role="alert"]'), 'no error is shown for a link that could not be followed')
    } finally { s.restore() }
  })

  it('ignores an id that is not a whole number without asking the server anything about it', async () => {
    const s = await screen('?project=abc')
    try {
      assert.deepEqual(s.opened(), [])
      assert.deepEqual(s.cards(), ['G2G', 'Kiosk'])
      assert.equal(s.calls.filter((c) => /projects\/abc/.test(c.path)).length, 0)
    } finally { s.restore() }
  })

  it('is read once and taken out of the address, so a refresh returns to the list; the rest of the address stays', async () => {
    const s = await screen('?project=8&scale=month')
    try {
      assert.equal(s.address(), '/module/task-management/projects-and-workstreams?scale=month')
    } finally { s.restore() }
  })

  it('opens the list as it always did when the address names no project', async () => {
    const s = await screen('')
    try {
      assert.deepEqual(s.opened(), [])
      assert.deepEqual(s.cards(), ['G2G', 'Kiosk'])
    } finally { s.restore() }
  })

  it('leaves ?view=timeline in the address when a project is asked for too', async () => {
    const s = await screen('?view=timeline&project=8')
    try {
      assert.equal(s.address(), '/module/task-management/projects-and-workstreams?view=timeline')
      assert.deepEqual(s.opened(), ['8'])
    } finally { s.restore() }
  })
})
