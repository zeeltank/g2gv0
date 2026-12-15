import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * THE COMPETENCY LIBRARY, REAL, FOR EACH ROLE (UI-2, 7 Dec 2026; owner decisions 3 and 6, and TE4 findings a, c and d).
 *
 * The real screen is rendered with only the HTTP client replaced by a fake that answers each address in the shape the back end sends, so every call can be counted:
 *   - a person who may not write the library (an employee) is drawn no Create, Competency taxonomy or Import control, and in the drawer no Edit, no menu of writes and no
 *     Archive: only Export and Close; nothing is ever sent to the server;
 *   - the HR and administrator roles are drawn all of them; Archive is offered ONCE (the footer) and asks first: Cancel changes nothing, the destructive button acts once;
 *   - NOBODY is drawn a "Skill categories" button any more (10 Dec 2026): the skill category tree is edited on Libraries & Taxonomy (Skill tab, Taxonomy), and this screen no longer asks
 *     for that tree at all;
 *   - every button on the page has a name a screen reader can say (the TE4 axe `button-name` finding: the pager arrows, the import and export menu, the drawer's Close);
 *   - a row's name is a real button (a keyboard reaches it), and the drawer's five sections are real tabs;
 *   - after Escape closes the create form, focus is back on the button that opened it.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const row = (over: Record<string, unknown>) => ({
  id: 7, name: 'Secure coding', code: null, description: 'Writes code that resists attack.', framework_id: 1, category: 'Software Engineering Framework', competency_type: 'technical',
  proficiency_level: 'High', approve_status: 'Approved', owner: 'Scholar Clone', created_at: '2026-01-01 10:00:00', updated_at: '2026-02-01 10:00:00', taxonomy: null, ...over,
})
const ROWS = [row({}), row({ id: 8, name: 'API design', approve_status: 'Cancelled' })]
const DETAIL = {
  summary: { role_count: 0, framework_count: 0, rated_employees: 0, plan_count: 0, certification_count: 0, learning_count: 0 },
  associations: { roles: [], frameworks: [], role_count: 0 },
  top_roles: [], attachments: [], history: [], details: null,
}

async function mount(role: string) {
  const k = await kit()
  const router = await routerHarness('', '/module/capability-intelligence/competency-library')
  // `require`, not `import()`: the screen's own hooks load the CommonJS build of react-query, and a second copy would be a second context (as in certification-register-rights.test.tsx).
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { apiClient } = await import('../../services/core')
  // The screen reads the sidebar to open the Audit & Activity Center from its help line; an empty menu is a profile that cannot reach it.
  const { sidebarService } = await import('../../services/navigation/sidebar')
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: [] })) as never)
  const { CmCompetencyLibrary } = await import('../../components/domain/competency/cm-competency-library')

  const calls: string[] = []
  mock.method(apiClient, 'get', (async (url: string) => {
    calls.push(`GET ${url}`)
    if (url === '/competency-library/competency-list') return { status: 1, data: ROWS, pagination: { page: 1, per_page: 10, total: 2, last_page: 1 } }
    if (/\/competency-library\/competency\/\d+\/detail$/.test(url)) return { status: 1, data: DETAIL }
    if (/\/competency-library\/competency\/\d+$/.test(url)) return { status: 1, data: ROWS[0] }
    if (url === '/competency/competency-taxonomy') return { status: 1, data: { available: true, groups: [], needs_category: 2, competencies_total: 2 } }
    return { status: 1, data: [], pagination: { page: 1, per_page: 10, total: 0, last_page: 1 } }
  }) as never)
  for (const method of ['post', 'put', 'delete'] as const) {
    mock.method(apiClient, method, (async (url: string) => { calls.push(`${method.toUpperCase()} ${url}`); return { status: 1, message: 'ok', data: { id: 7, approve_status: 'Cancelled' } } }) as never)
  }

  // gcTime 0: a cached query keeps a five-minute timer alive, and the test process would wait for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmCompetencyLibrary, null)),
  )))
  await k.tick(120)
  return { k, calls }
}

type Kit = Awaited<ReturnType<typeof kit>>
const nameOf = (b: HTMLElement) => (b.getAttribute('aria-label') ?? b.textContent ?? b.getAttribute('title') ?? '').trim()
const names = (k: Kit) => k.all('button').map(nameOf)
const writes = (calls: string[]) => calls.filter((c) => !c.startsWith('GET'))

async function openDrawer(k: Kit, name = 'Secure coding') {
  const open = k.all('tbody button').find((b) => nameOf(b) === name)
  assert.ok(open, `the row name "${name}" is a button`)
  await k.click(open)
  await k.tick(80)
}

describe('the page names itself by its menu name', () => {
  it('has one h1, "Competencies", with one plain sentence under it, and no word of jargon about categories', async () => {
    const { k } = await mount('administrator')
    assert.equal(k.all('h1').length, 1)
    assert.equal(k.one('h1')?.textContent, 'Competencies')
    assert.equal(k.one('h1')?.nextElementSibling?.textContent, 'Create and maintain the competencies your organisation measures people against.')
    assert.doesNotMatch(k.bodyText(), /taxonomy|KASBA|Audit & Activity Center/i)
  })
})

describe('an employee, who may read the library and write nothing', () => {
  it('is drawn no control that changes the library, only Export library', async () => {
    const { k } = await mount('employee')
    assert.match(k.bodyText(), /Secure coding/, 'the list is there')
    const all = names(k)
    for (const write of ['Create competency', 'Competency categories', 'Import and export']) assert.ok(!all.includes(write), `no "${write}"`)
    assert.ok(!all.includes('Skill categories'), 'no "Skill categories" for an employee')
    assert.ok(all.includes('Export library'))
    assert.ok(!k.one('input[type="file"]'), 'and no hidden import field')
  })

  it('opens a competency read-only: Export and Close, no Edit, no menu of writes, no Archive', async () => {
    const { k, calls } = await mount('employee')
    await openDrawer(k)
    assert.ok(k.one('[role="dialog"]'), 'the drawer is open')
    const all = names(k)
    assert.ok(all.includes('Export') && all.includes('Close'))
    for (const write of ['Edit', 'More actions', 'Archive competency', 'Restore competency']) assert.ok(!all.includes(write), `no "${write}"`)
    assert.deepEqual(writes(calls), [], 'nothing was sent to the server')
  })
})

describe('an administrator', () => {
  it('is drawn every control, and every button on the page has a name', async () => {
    const { k } = await mount('administrator')
    const all = names(k)
    for (const control of ['Create competency', 'Competency categories', 'Import and export', 'Previous page', 'Next page', 'Page 1']) assert.ok(all.includes(control), `"${control}" is drawn`)
    const unnamed = k.all('button').filter((b) => nameOf(b) === '')
    assert.deepEqual(unnamed.map((b) => b.outerHTML.slice(0, 120)), [], 'no unnamed button')
  })

  it('is drawn no "Skill categories" button and no skill taxonomy drawer, and the screen does not ask for the skill taxonomy', async () => {
    const { k, calls } = await mount('administrator')
    assert.ok(!names(k).includes('Skill categories'), 'no "Skill categories" button')
    assert.ok(names(k).includes('Competency categories'), 'the Competency taxonomy button is untouched')
    assert.ok(!k.withText('Skill categories'), 'and the words are nowhere on the page')
    assert.deepEqual(calls.filter((c) => /library\/taxonomy\/skill/.test(c)), [], 'the skill taxonomy is not fetched on every visit any more')
  })

  it('reaches a row by its name (a button) and shows five real tabs in the drawer, the first selected', async () => {
    const { k } = await mount('administrator')
    await openDrawer(k)
    const tabs = k.all('[role="tab"]')
    assert.deepEqual(tabs.map((t) => t.textContent?.trim()), ['Overview', 'Proficiency levels', 'Associations', 'Attachments', 'History'])
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
    assert.ok(k.one('[role="tabpanel"]'))
    assert.ok(names(k).includes('Edit') && names(k).includes('More actions'))
  })

  it('is offered Archive once, and is asked first: Cancel changes nothing, the destructive button acts once', async () => {
    const { k, calls } = await mount('administrator')
    await openDrawer(k)
    assert.equal(names(k).filter((n) => /Archive/.test(n)).length, 1, 'one Archive in the drawer, not two')

    await k.click(k.withText('Archive competency')!)
    await k.tick(60)
    const dialog = () => k.one('[role="alertdialog"]')
    assert.ok(dialog(), 'the question is on the page')
    assert.match(dialog()!.textContent ?? '', /Archive “Secure coding”\?/)
    assert.match(dialog()!.textContent ?? '', /You can restore it at any time/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'Cancel holds the focus, not the destructive button')
    await k.click(k.withText('Cancel')!)
    await k.tick(60)
    assert.deepEqual(writes(calls), [], 'Cancel sent nothing')

    await k.click(k.withText('Archive competency')!)
    await k.tick(60)
    await k.click(k.withText('Archive', '[role="alertdialog"] button')!)
    await k.tick(100)
    assert.deepEqual(writes(calls), ['PUT /competency-library/competency/7/archive'], 'it acts exactly once')
  })

  it('asks before a restore too, with the plain button and the restore sentence', async () => {
    const { k } = await mount('administrator')
    await openDrawer(k, 'API design')
    await k.click(k.withText('Restore competency')!)
    await k.tick(60)
    assert.match(k.one('[role="alertdialog"]')!.textContent ?? '', /Restore “API design”\?/)
    assert.ok(k.withText('Restore', '[role="alertdialog"] button'))
  })

  it('gets focus back on Create competency after Escape closes the form', async () => {
    const { k } = await mount('administrator')
    const create = k.withText('Create competency')!
    create.focus()
    await k.click(create)
    await k.tick(80)
    assert.ok(k.one('[role="dialog"]'), 'the form is open')
    await k.press('Escape', k.one('[role="dialog"]')!)
    await k.tick(80)
    assert.ok(!k.one('[role="dialog"]'), 'Escape closed it')
    assert.equal(k.w.document.activeElement, create, 'focus is back on the button that opened it')
  })
})
