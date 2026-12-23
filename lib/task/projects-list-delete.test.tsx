import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

// The list pulls in the project page, whose workstream map imports a style sheet that the test runner cannot load: any `.css` that is required is answered with an empty module.
createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => {
  module.exports = {}
}

/**
 * "Delete permanently…" on a project's card in the list: the same question the project page asks, the same service, and the list read again with the notice above it when the project is gone. The real
 * list screen and the real alert dialog in the repo's fake browser, with only `fetch` replaced by a small server that keeps the projects it was given.
 */

const PROJECT = (id: string, name: string, tasksTotal: number) => ({
  id, code: `PRJ-0000${id}`, name, category: null, description: `About ${name}`, department_id: null, department: null, sponsor_id: null, sponsor: null,
  manager_id: '63', manager: 'Milan', team_size: null, priority: 'Medium', status: 'IN PROGRESS', start_date: '2026-08-01', due_date: '2026-12-31', budget_estimate: null,
  client_name: null, crm_organization_id: null, crm_organization_name: null, crm_opportunity_id: null, crm_opportunity_name: null, regulatory_flags: [],
  members_count: 6, tasks_total: tasksTotal, tasks_completed: 93, progress: 79, progress_basis: { source: 'MIXED', done: 93, total: 117, deliverables: { done: 0, total: 13 }, tasks: { done: 93, total: tasksTotal } },
  archived_at: null,
})

interface Call { method: string; path: string; query: URLSearchParams }

async function screen(options: { refuse?: string } = {}) {
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const projects = [PROJECT('7', 'G2G', 104), PROJECT('8', 'Kiosk', 12)]
  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const method = init?.method ?? 'GET'
    calls.push({ method, path: url.pathname, query: url.searchParams })
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname.endsWith('/task-management/projects/options')) return reply(200, { status: 1, message: 'ok', data: { users: [], departments: [], tasks: [], categories: [], statuses: ['PLANNING', 'IN PROGRESS'], priorities: [] } })
    if (method === 'DELETE' && url.pathname.endsWith('/task-management/projects/7')) {
      if (options.refuse) return reply(403, { status: 0, message: options.refuse })
      projects.splice(projects.findIndex((project) => project.id === '7'), 1)
      return reply(200, { status: 1, message: 'Project deleted successfully.', data: { id: '7', deleted: { workstreams: 4 }, tasks_kept: 93 } })
    }
    if (method === 'GET' && url.pathname.endsWith('/task-management/projects')) {
      return reply(200, { status: 1, message: 'ok', data: { projects, pagination: { current_page: 1, last_page: 1, per_page: 12, total: projects.length } } })
    }
    return reply(404, { status: 0, message: 'not found' })
  }) as typeof fetch

  const { ProjectsListView } = await import('../../components/domain/task/projects-list-view')
  await k.render(k.h(ProjectsListView))
  await k.tick(60)

  const card = (name: string) => (k.all('h3').find((heading) => heading.textContent === name)?.closest('[class*="cursor-pointer"]') as HTMLElement | undefined) ?? null
  const openMenu = async (name: string) => {
    const trigger = card(name)?.querySelector<HTMLElement>('[aria-haspopup="menu"]')
    assert.ok(trigger, `the menu of ${name}`)
    trigger.focus()
    await k.press('Enter', trigger)
    await k.tick(10)
  }
  const dialog = () => k.one('[role="alertdialog"]')
  const type = (value: string) => k.act(async () => {
    const input = k.one('#delete-project-name') as HTMLInputElement
    Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
  return { k, calls, card, openMenu, dialog, type, deletes: () => calls.filter((call) => call.method === 'DELETE'), lists: () => calls.filter((call) => call.method === 'GET' && call.path.endsWith('/task-management/projects')), restore: () => { globalThis.fetch = original } }
}

describe('Delete permanently… on a project card', () => {
  afterEach(disposeAll)

  it('sits beside Archive in the card menu, in the destructive colour, and asks the question without opening the project', async () => {
    const s = await screen()
    try {
      await s.openMenu('G2G')
      const labels = s.k.all('[role="menuitem"]').map((item) => item.textContent)
      assert.deepEqual(labels, ['Edit Project', 'Manage Team & Workstreams', 'Archive', 'Delete permanently…'])
      const item = s.k.withText('Delete permanently…', '[role="menuitem"]')!
      assert.match(item.className, /text-destructive/)
      await s.k.click(item)
      await s.k.tick(10)
      const text = s.dialog()?.textContent ?? ''
      assert.match(text, /Delete G2G permanently\?/)
      assert.match(text, /This cannot be undone\. The project and its workstreams are deleted\. 104 tasks stay in My Tasks without a project\./, 'the card knows the tasks, not the workstreams')
      assert.equal(s.k.one('[role="tablist"]'), null, 'the click did not open the project behind the card')
      assert.deepEqual(s.deletes(), [], 'nothing is sent by asking')
    } finally { s.restore() }
  })

  it('on success sends one delete for that project, reads the list again, drops the card and says it above the list', async () => {
    const s = await screen()
    try {
      await s.openMenu('G2G')
      await s.k.click(s.k.withText('Delete permanently…', '[role="menuitem"]')!)
      await s.k.tick(10)
      await s.type('G2G')
      const listsBefore = s.lists().length
      await s.k.click(s.k.withText('Delete permanently')!)
      await s.k.tick(80)
      assert.equal(s.deletes().length, 1)
      assert.ok(s.deletes()[0].path.endsWith('/task-management/projects/7'))
      assert.deepEqual([s.deletes()[0].query.get('token'), s.deletes()[0].query.get('sub_institute_id'), s.deletes()[0].query.get('syear')], ['test', '6', '2026'])
      assert.ok(s.lists().length > listsBefore, 'the list was read again')
      assert.equal(s.card('G2G'), null, 'the card is gone')
      assert.ok(s.card('Kiosk'), 'the other project is still there')
      assert.equal(s.dialog(), null, 'the dialog closed')
      assert.match(s.k.bodyText(), /Project deleted\. 93 tasks stay in My Tasks without a project\./)
    } finally { s.restore() }
  })

  it('on a refusal keeps the card and the dialog, with the server\'s sentence in it', async () => {
    const s = await screen({ refuse: 'You are not allowed to delete this project.' })
    try {
      await s.openMenu('G2G')
      await s.k.click(s.k.withText('Delete permanently…', '[role="menuitem"]')!)
      await s.k.tick(10)
      await s.type('G2G')
      await s.k.click(s.k.withText('Delete permanently')!)
      await s.k.tick(40)
      assert.equal(s.deletes().length, 1)
      assert.equal(s.k.one('[role="alert"]')?.textContent, 'You are not allowed to delete this project.')
      assert.ok(s.dialog(), 'still open')
      assert.ok(s.card('G2G'), 'the card is still there')
    } finally { s.restore() }
  })
})
