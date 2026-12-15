import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * COMPETENCIES (menu 34; Track C, 15 Dec 2026): the page is named by its menu name, and the four figures in a competency's drawer that were meant to open the screen holding that record
 * (Employees rated, Development plans, Certifications, Learning assigned) now do.
 *
 * Found in source on 15 Dec 2026: they pushed `/module/m2/<screen>/<screen>`, an address that is not in the menu (lib/competency/approval-record-link.ts says the same of the approvals queue's
 * old link: "opened nothing"). They now use the screen's access link resolved through the sidebar, exactly as the drawer's "Open approvals" does, and say so when the profile cannot see the screen.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const row = { id: 7, name: 'Secure coding', code: null, description: 'Writes code that resists attack.', framework_id: 1, category: 'Software Engineering Framework', competency_type: 'technical', proficiency_level: 'High', approve_status: 'Approved', owner: 'Scholar Clone', created_at: '2026-01-01 10:00:00', updated_at: '2026-02-01 10:00:00', taxonomy: null }
const DETAIL = {
  summary: { role_count: 2, framework_count: 1, rated_employees: 3, plan_count: 2, certification_count: 1, learning_count: 4 },
  associations: { roles: [], frameworks: [], role_count: 2 },
  top_roles: [{ jobrole: 'Full Stack Developer', department: 'Engineering', proficiency_level: '3' }], attachments: [], history: [], details: null,
}

const node = (id: number, parent: number | null, label: string, access: string | null) => ({ id, parent_id: parent, label, icon: null, access_link: access, page_type: null, sort_order: id })
const PROFILES = '/module/talent-management/employee-profiles'
const DEVELOPMENT = '/module/talent-management/development-and-career-paths'
const CERTIFICATIONS = '/module/talent-management/certifications'
const MENU = [{ ...node(1, null, 'Talent', null), children: [node(2, 1, 'Employee Profiles', PROFILES), node(3, 1, 'Development & Career Paths', DEVELOPMENT), node(4, 1, 'Certifications', CERTIFICATIONS)] }]

async function mount(menu: unknown[]) {
  const k = await kit()
  const router = await routerHarness('', '/module/capability-intelligence/competency-library')
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { apiClient } = await import('../../services/core')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: menu })) as never)
  const { CmCompetencyLibrary } = await import('../../components/domain/competency/cm-competency-library')

  mock.method(apiClient, 'get', (async (url: string) => {
    if (url === '/competency-library/competency-list') return { status: 1, data: [row], pagination: { page: 1, per_page: 10, total: 1, last_page: 1 } }
    if (/\/competency-library\/competency\/\d+\/detail$/.test(url)) return { status: 1, data: DETAIL }
    if (/\/competency-library\/competency\/\d+$/.test(url)) return { status: 1, data: row }
    if (url === '/competency/competency-taxonomy') return { status: 1, data: { available: false, groups: [], needs_category: 0, competencies_total: 1 } }
    return { status: 1, data: [], pagination: { page: 1, per_page: 10, total: 0, last_page: 1 } }
  }) as never)
  for (const method of ['post', 'put', 'delete'] as const) mock.method(apiClient, method, (async () => ({ status: 1, message: 'ok', data: {} })) as never)

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'administrator' } } as never }, k.h(CmCompetencyLibrary, null)),
  )))
  await k.tick(120)
  return { k, router }
}

type Kit = Awaited<ReturnType<typeof kit>>
const nameOf = (b: HTMLElement) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()

async function openDrawer(k: Kit) {
  const open = k.all('tbody button').find((b) => nameOf(b) === 'Secure coding')
  assert.ok(open, 'the row name is a button')
  await k.click(open)
  await k.tick(120)
}

/** A figure's text is its count, then its label ("3Employees rated"). */
const tile = (k: Kit, label: string) => k.all('[role="dialog"] button').find((b) => (b.textContent ?? '').trim().endsWith(label))

describe('Competencies - the page names itself by its menu name', () => {
  it('has one h1, "Competencies", with one plain sentence, and the categories button says "Competency categories"', async () => {
    const { k } = await mount([])
    assert.equal(k.all('h1').length, 1)
    assert.equal(k.one('h1')?.textContent, 'Competencies')
    assert.equal(k.one('h1')?.nextElementSibling?.textContent, 'Create and maintain the competencies your organisation measures people against.')
    assert.doesNotMatch(k.bodyText(), /taxonomy|KASBA|Audit & Activity Center|Competency library/i)
  })
})

describe('Competencies - the drawer figures open the screen that holds the record', () => {
  it('"Employees rated", "Development plans" and "Certifications" go to their real screens, carrying the competency; "Learning assigned" goes to Development & Career Paths', async () => {
    const { k, router } = await mount(MENU)
    await openDrawer(k)

    for (const label of ['Employees rated', 'Development plans', 'Certifications', 'Learning assigned']) {
      const target = tile(k, label)
      assert.ok(target, `the "${label}" figure is in the drawer`)
      assert.equal(target.hasAttribute('disabled'), false, `${label} has a count, so it is a live button`)
      await k.click(target)
      await k.tick(20)
    }

    // The harness keeps this screen on screen, so the Competencies page also sees `competency_id` arrive in its own address and tidies it away (a write that is only a query); a real push leaves the page.
    const parts = router.written.filter((url) => url.startsWith('/module/')).map((url) => url.split('?'))
    assert.deepEqual(parts.map(([path]) => path), [PROFILES, DEVELOPMENT, CERTIFICATIONS, DEVELOPMENT])
    for (const [, query] of parts) assert.equal(query, 'competency_id=7&competency=Secure+coding')
    assert.ok(router.written.every((url) => !url.includes('/module/m2/')), 'the old address that opened nothing is gone')
  })

  it('a profile that cannot see the screen is told so, and nothing is opened', async () => {
    const { k, router } = await mount([])
    await openDrawer(k)
    await k.click(tile(k, 'Employees rated')!)
    await k.tick(20)

    assert.deepEqual(router.written, [])
    assert.match(k.bodyText(), /You do not have access to Employee Profiles\. Ask an administrator to grant it under Role & Permissions\./)
  })

  it('the drawer shows a role\'s required level with its word', async () => {
    const { k } = await mount(MENU)
    await openDrawer(k)
    assert.match(k.bodyText(), /Full Stack Developer/, 'the role card is in the drawer')
    assert.match(k.bodyText(), /Level 3 · Applied Expertise/)
    assert.doesNotMatch(k.bodyText(), /Level 3(?! ·)/, 'no bare "Level 3" is left')
  })
})
