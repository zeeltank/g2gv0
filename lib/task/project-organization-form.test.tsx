import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'

/**
 * The Organization field of the project form (create and edit). The real form and its real organization list call in the repo's fake browser; only `fetch` is replaced by a small server that
 * answers the CRM organizations list (or refuses it) and records the body of every project save.
 *
 * The rules that matter: a new project sends `crm_organization_id` only when one was chosen; an edit always sends what the project holds now (an explicit null once it was cleared, which is
 * what removes the connection); and when the organizations list is refused (403 or 404) or fails, the field is unavailable and the key is NOT in the body at all, so a person without CRM
 * rights can never clobber the connection by saving the project.
 */

const ORGS = [{ id: 135, name: 'Hillcrest Academy' }, { id: 200, name: 'Sunrise Academy' }, { id: 301, name: 'Tidewater School' }]

const PROJECT = (over: Record<string, unknown> = {}) => ({
  id: '7', code: 'PRJ-00007', name: 'Kiosk rollout', category: null, description: 'Roll out the kiosks.', department_id: null, department: null, departments: [], sponsor_id: null, sponsor: null,
  manager_id: '63', manager: 'Milan', team_size: '1-5', priority: 'Medium', status: 'IN PROGRESS', start_date: '2026-08-01', due_date: '2026-12-31', budget_estimate: null,
  client_name: null, crm_organization_id: '135', crm_organization_name: 'Hillcrest Academy', crm_opportunity_id: null, crm_opportunity_name: null, regulatory_flags: [], members: [],
  members_count: 0, tasks_total: 0, tasks_completed: 0, progress: 0, archived_at: null, ...over,
})

const OPTIONS = { users: [{ id: '63', name: 'Milan' }], departments: [], tasks: [], categories: [], statuses: ['PLANNING', 'IN PROGRESS'], priorities: [] }

interface Save { method: string; path: string; body: Record<string, unknown> }

async function form(options: { project?: Record<string, unknown> | null; orgs?: 'ok' | 403 | 404 | 500 } = {}) {
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const saves: Save[] = []
  const lists: URLSearchParams[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const method = init?.method ?? 'GET'
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if (method === 'GET' && url.pathname.endsWith('/crm/organizations')) {
      lists.push(url.searchParams)
      const mode = options.orgs ?? 'ok'
      if (mode !== 'ok') return reply(mode, { status: 0, message: mode === 403 ? 'You do not have access to organizations.' : mode === 404 ? 'Not found.' : 'Server error.' })
      const needle = (url.searchParams.get('search') ?? '').toLowerCase()
      const items = ORGS.filter((o) => !needle || o.name.toLowerCase().includes(needle))
      return reply(200, { status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 10, total: items.length } } })
    }
    if ((method === 'POST' || method === 'PUT') && /\/task-management\/projects(\/\d+)?$/.test(url.pathname)) {
      saves.push({ method, path: url.pathname, body: init?.body ? JSON.parse(init.body) : {} })
      return reply(200, { status: 1, message: method === 'POST' ? 'Project created.' : 'Project updated.', data: PROJECT() })
    }
    return reply(404, { status: 0, message: 'not found' })
  }) as typeof fetch

  const saved: string[] = []
  let closed = 0
  const { CreateProjectModal } = await import('../../components/domain/task/create-project-modal')
  const project = options.project === undefined ? PROJECT() : options.project
  await k.render(k.h(CreateProjectModal, { isOpen: true, onClose: () => { closed += 1 }, options: OPTIONS, project, onSaved: (message: string) => { saved.push(message) } }))
  await k.tick(80)

  const trigger = () => k.all('button[role="combobox"]').find((b) => k.w.document.getElementById(b.getAttribute('aria-labelledby') ?? '')?.textContent === 'Organization (optional)') as HTMLButtonElement | undefined
  const hint = () => k.w.document.getElementById(trigger()?.getAttribute('aria-describedby') ?? 'none')
  const type = (selector: string, value: string, proto: 'input' | 'textarea' = 'input') => k.act(async () => {
    const el = k.one(selector) as HTMLInputElement
    Object.getOwnPropertyDescriptor(proto === 'input' ? k.w.HTMLInputElement.prototype : k.w.HTMLTextAreaElement.prototype, 'value')?.set?.call(el, value)
    el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
  const next = async () => { await k.click(k.withText('Continue')!); await k.tick(20) }
  const choose = async (name: string) => {
    await k.click(trigger()!)
    await k.tick(20)
    await k.click(k.all('[role="listbox"][aria-label="Organizations"] [role="option"]').find((o) => o.textContent?.trim() === name)!)
    await k.tick(20)
  }
  const pick = async (current: string, wanted: string) => {
    await k.click(k.withText(current, 'button[role="combobox"]')!)
    await k.tick(20)
    const target = k.all('[role="listbox"] [role="option"]').find((o) => o.textContent?.trim() === wanted)!
    await k.act(async () => { target.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(20)
  }
  const day = async (placeholder: string, index: number) => {
    await k.click(k.withText(placeholder)!)
    await k.tick(30)
    await k.click(k.all('[role="gridcell"] button')[index])
    await k.tick(20)
  }
  /** Walks the three steps of an existing project (it is complete already) and saves. */
  const saveEdit = async () => { await next(); await next(); await next(); await k.click(k.withText('Save Changes')!); await k.tick(60) }
  /** Fills a new project's first three steps, then saves it. `organization`: a name to choose on the first step. */
  const saveNew = async (organization?: string) => {
    await type('input[placeholder^="e.g., Q3"]', 'Campus kiosks')
    await type('textarea', 'Kiosks at every gate.', 'textarea')
    if (organization) await choose(organization)
    await next()
    await pick('Select manager', 'Milan')
    await next()
    await day('Select start date', 8)
    await day('Select target date', 20)
    await next()
    await k.click(k.withText('Finalize Project')!)
    await k.tick(60)
  }
  return { k, saves, lists, saved, closed: () => closed, trigger, hint, choose, saveEdit, saveNew, restore: () => { globalThis.fetch = original } }
}

const has = (body: Record<string, unknown>) => Object.prototype.hasOwnProperty.call(body, 'crm_organization_id')

describe('the Organization field: a new project', () => {
  afterEach(disposeAll)

  it('sends crm_organization_id, as a number, when an organization was chosen', async () => {
    const s = await form({ project: null })
    try {
      assert.equal(s.trigger()!.textContent, 'No organization', 'the field starts empty')
      await s.saveNew('Sunrise Academy')
      assert.equal(s.saves.length, 1)
      assert.equal(s.saves[0].method, 'POST')
      assert.equal(s.saves[0].body.crm_organization_id, 200)
      assert.equal(s.saved.length, 1, 'the form reported the save')
    } finally { s.restore() }
  })

  it('leaves the key out altogether when none was chosen (not even a null)', async () => {
    const s = await form({ project: null })
    try {
      await s.saveNew()
      assert.equal(s.saves.length, 1)
      assert.equal(has(s.saves[0].body), false)
    } finally { s.restore() }
  })

  it('leaves the key out when the organizations list was refused, and says the field is not available', async () => {
    const s = await form({ project: null, orgs: 403 })
    try {
      assert.equal(s.trigger()!.disabled, true)
      says(s.hint()!.textContent, 'Not available with your access.')
      await s.saveNew()
      assert.equal(has(s.saves[0].body), false)
    } finally { s.restore() }
  })
})

describe('the Organization field: an edit', () => {
  afterEach(disposeAll)

  it('shows the organization the project holds, and sends it again when the person keeps it', async () => {
    const s = await form()
    try {
      assert.equal(s.trigger()!.textContent, 'Hillcrest Academy')
      await s.saveEdit()
      assert.equal(s.saves.length, 1)
      assert.equal(s.saves[0].method, 'PUT')
      assert.ok(s.saves[0].path.endsWith('/task-management/projects/7'), 'the PUT is for project 7')
      assert.equal(s.saves[0].body.crm_organization_id, 135)
    } finally { s.restore() }
  })

  it('sends another organization when the person chose one', async () => {
    const s = await form()
    try {
      await s.choose('Tidewater School')
      assert.equal(s.trigger()!.textContent, 'Tidewater School')
      await s.saveEdit()
      assert.equal(s.saves[0].body.crm_organization_id, 301)
    } finally { s.restore() }
  })

  it('sends an explicit null once the person removed the organization: that is what removes the connection', async () => {
    const s = await form()
    try {
      await s.k.click(s.k.one('[aria-label="Remove organization"]')!)
      await s.k.tick(10)
      assert.equal(s.trigger()!.textContent, 'No organization')
      await s.saveEdit()
      assert.equal(has(s.saves[0].body), true, 'the key is in the body')
      assert.equal(s.saves[0].body.crm_organization_id, null, 'and it is null')
    } finally { s.restore() }
  })

  it('sends null for a project that has no organization and was not given one (the current value, which is none)', async () => {
    const s = await form({ project: PROJECT({ crm_organization_id: null, crm_organization_name: null }) })
    try {
      assert.equal(s.trigger()!.textContent, 'No organization')
      await s.saveEdit()
      assert.equal(s.saves[0].body.crm_organization_id, null)
    } finally { s.restore() }
  })

  for (const mode of [403, 404] as const) {
    it(`leaves the key out when the organizations list answers ${mode}: the field is unavailable and the connection stays as it is`, async () => {
      const s = await form({ orgs: mode })
      try {
        assert.equal(s.trigger()!.disabled, true)
        assert.equal(s.trigger()!.textContent, 'Hillcrest Academy', 'it still says what the project holds')
        absent(s.k.one('[aria-label="Remove organization"]'), 'it cannot be removed either')
        says(s.hint()!.textContent, 'The organization of this project stays as it is.')
        await s.saveEdit()
        assert.equal(s.saves.length, 1)
        assert.equal(has(s.saves[0].body), false, 'no organization key at all')
      } finally { s.restore() }
    })
  }

  it('leaves the key out when the list fails for another reason, and offers to try again', async () => {
    const s = await form({ orgs: 500 })
    try {
      assert.equal(s.trigger()!.disabled, true)
      says(s.hint()!.textContent, 'The organizations could not be loaded.')
      assert.ok(s.k.withText('Try again'), 'a retry is offered')
      await s.saveEdit()
      assert.equal(has(s.saves[0].body), false)
    } finally { s.restore() }
  })

  it('leaves the key out when the project record does not say which organization it holds', async () => {
    const record = PROJECT()
    delete (record as Record<string, unknown>).crm_organization_id
    delete (record as Record<string, unknown>).crm_organization_name
    const s = await form({ project: record })
    try {
      await s.saveEdit()
      assert.equal(has(s.saves[0].body), false)
    } finally { s.restore() }
  })

  it('closes only the list on Escape, not the whole form with everything typed in it', async () => {
    const s = await form()
    try {
      await s.k.click(s.trigger()!)
      await s.k.tick(20)
      assert.ok(s.k.one('[role="listbox"][aria-label="Organizations"]'), 'the list is open')
      await s.k.press('Escape', s.k.one('[name="organization-search"]')!)
      await s.k.tick(20)
      absent(s.k.one('[role="listbox"][aria-label="Organizations"]'), 'the list closed')
      assert.equal(s.closed(), 0, 'the form was not closed')
      assert.ok(s.k.one('input[placeholder^="e.g., Q3"]'), 'and it is still on its first step')
      await s.k.press('Escape', s.trigger()!)
      await s.k.tick(20)
      assert.equal(s.closed(), 1, 'a second Escape, with no list open, still closes the form')
    } finally { s.restore() }
  })

  it('searches the CRM list as you type (the server does the searching)', async () => {
    const s = await form()
    try {
      await s.k.click(s.trigger()!)
      await s.k.tick(20)
      await s.k.act(async () => {
        const input = s.k.one('[name="organization-search"]') as HTMLInputElement
        Object.getOwnPropertyDescriptor(s.k.w.HTMLInputElement.prototype, 'value')?.set?.call(input, 'tide')
        input.dispatchEvent(new s.k.w.Event('input', { bubbles: true }))
      })
      await s.k.tick(320)
      assert.equal(s.lists.at(-1)!.get('search'), 'tide')
      assert.deepEqual(s.k.all('[role="listbox"] [role="option"]').map((o) => o.textContent?.trim()), ['Tidewater School'])
    } finally { s.restore() }
  })
})
