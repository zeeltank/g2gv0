import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The Strategic Priority choice of the project form (create and edit) and the words of the four levels. The real form in the repo's fake browser; only `fetch` is replaced by a small
 * server that records every project save. What is checked: the form offers the priorities the server lists (Urgent, and a word the organisation added, which the old three-button row
 * left out), shows the organisation's word for each, and saves the stored KEY of the one that was pressed, never the word.
 */

const PROJECT = (over: Record<string, unknown> = {}) => ({
  id: '7', code: 'PRJ-00007', name: 'Kiosk rollout', category: null, description: 'Roll out the kiosks.', department_id: null, department: null, departments: [], sponsor_id: null, sponsor: null,
  manager_id: '63', manager: 'Milan', team_size: '1-5', priority: 'Medium', status: 'IN PROGRESS', start_date: '2026-08-01', due_date: '2026-12-31', budget_estimate: null,
  client_name: null, crm_organization_id: null, crm_organization_name: null, crm_opportunity_id: null, crm_opportunity_name: null, regulatory_flags: [], members: [],
  members_count: 0, tasks_total: 0, tasks_completed: 0, progress: 0, archived_at: null, ...over,
})

const row = (name: string, sort_order: number, over: Record<string, unknown> = {}) => ({ id: null, name, sort_order, sla_hours: null, color: null, is_system: true, active: true, ...over })

/** What the server lists once Urgent is called "P1" and Low "Whenever", with one priority of the organisation's own and one it has switched off. */
const RENAMED = [
  row('Urgent', 5, { label: 'P1' }), row('High', 10, { label: 'High' }), row('Medium', 20, { label: 'Medium' }), row('Low', 30, { label: 'Whenever' }),
  row('Escalated', 40, { id: '7', is_system: false, label: 'Escalated' }), row('Retired', 50, { id: '8', is_system: false, active: false, label: 'Retired' }),
]

const baseOptions = { users: [{ id: '63', name: 'Milan' }], departments: [], tasks: [], categories: [], statuses: ['PLANNING', 'IN PROGRESS'] }

interface Save { method: string; path: string; body: Record<string, unknown> }

async function form(options: Record<string, unknown>, project: Record<string, unknown> | null = PROJECT()) {
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const saves: Save[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const method = init?.method ?? 'GET'
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if ((method === 'POST' || method === 'PUT') && /\/task-management\/projects(\/\d+)?$/.test(url.pathname)) {
      saves.push({ method, path: url.pathname, body: init?.body ? JSON.parse(init.body) : {} })
      return reply(200, { status: 1, message: 'Saved.', data: PROJECT() })
    }
    return reply(404, { status: 0, message: 'not found' })
  }) as typeof fetch

  const { CreateProjectModal } = await import('../../components/domain/task/create-project-modal')
  await k.render(k.h(CreateProjectModal, { isOpen: true, onClose: () => {}, options: options as never, project: project as never, onSaved: () => {} }))
  await k.tick(80)

  const next = async () => { await k.click(k.withText('Continue')!); await k.tick(20) }
  const group = () => k.all('button').filter((button) => button.getAttribute('aria-pressed') !== null && button.closest('[class*="grid"]') !== null && /grid-cols-2/.test(button.parentElement?.className ?? ''))
  const text = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim()

  return { k, saves, next, group, text, restore: () => { globalThis.fetch = original } }
}

describe('the Strategic Priority choice of the project form', () => {
  afterEach(disposeAll)

  it('offers Urgent and the organisation’s own priority, with the organisation’s words, and not one that is switched off', async () => {
    const s = await form({ ...baseOptions, priorities: ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], priority_options: RENAMED })
    try {
      await s.next(); await s.next()
      assert.deepEqual(s.group().map(s.text), ['P1', 'High', 'Medium', 'Whenever', 'Escalated'])
      assert.deepEqual(s.group().map((button) => button.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false', 'false'], 'the project’s own priority is the one pressed')
    } finally { s.restore() }
  })

  it('saves the KEY of the word that was pressed', async () => {
    const s = await form({ ...baseOptions, priorities: ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], priority_options: RENAMED })
    try {
      await s.next(); await s.next()
      await s.k.click(s.group().find((button) => s.text(button) === 'P1')!)
      await s.k.tick(20)
      await s.next()
      await s.k.click(s.k.withText('Save Changes')!)
      await s.k.tick(60)

      assert.equal(s.saves.length, 1)
      assert.equal(s.saves[0].body.priority, 'Urgent')
      assert.notEqual(s.saves[0].body.priority, 'P1')
    } finally { s.restore() }
  })

  it('saves a priority of the organisation’s own by its name', async () => {
    const s = await form({ ...baseOptions, priorities: ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], priority_options: RENAMED })
    try {
      await s.next(); await s.next()
      await s.k.click(s.group().find((button) => s.text(button) === 'Escalated')!)
      await s.k.tick(20)
      await s.next()
      await s.k.click(s.k.withText('Save Changes')!)
      await s.k.tick(60)

      assert.equal(s.saves[0].body.priority, 'Escalated')
    } finally { s.restore() }
  })

  it('shows the standard words, Urgent included, when the server sends keys only (an older server)', async () => {
    const s = await form({ ...baseOptions, priorities: ['Urgent', 'High', 'Medium', 'Low'] })
    try {
      await s.next(); await s.next()
      assert.deepEqual(s.group().map(s.text), ['Urgent', 'High', 'Medium', 'Low'])
    } finally { s.restore() }
  })

  it('offers the three it always did when the server lists nothing', async () => {
    const s = await form({ ...baseOptions, priorities: [] })
    try {
      await s.next(); await s.next()
      assert.deepEqual(s.group().map(s.text), ['High', 'Medium', 'Low'])
    } finally { s.restore() }
  })

  it('keeps a priority the list no longer offers as a choice, so opening the project does not change it', async () => {
    const s = await form({ ...baseOptions, priorities: ['Urgent', 'High', 'Medium', 'Low'], priority_options: RENAMED.slice(0, 4) }, PROJECT({ priority: 'Retired' }))
    try {
      await s.next(); await s.next()
      assert.deepEqual(s.group().map(s.text), ['P1', 'High', 'Medium', 'Whenever', 'Retired'])
      assert.deepEqual(s.group().map((button) => button.getAttribute('aria-pressed')), ['false', 'false', 'false', 'false', 'true'])
      await s.next()
      await s.k.click(s.k.withText('Save Changes')!)
      await s.k.tick(60)
      assert.equal(s.saves[0].body.priority, 'Retired')
    } finally { s.restore() }
  })
})
