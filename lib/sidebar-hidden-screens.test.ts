import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'
import {
  ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK,
  GUIDED_SETUP_ACCESS_LINK,
  READINESS_GATES_ACCESS_LINK,
  SHIFT_MASTER_ACCESS_LINK,
  type NavModule,
  type NavNode,
} from './gtg-navigation'
import { SIDEBAR_HIDDEN_SCREEN_LINKS, withoutHiddenScreens } from './sidebar-hidden-screens'

/**
 * Organisation no longer draws Guided Setup, Shift Master, Readiness Gates and Knowledge Graph - Enterprise Brain (owner, 22 Dec 2026: shifts are managed from HRIT only).
 * The four menu ROWS stay in the database with status 1 (a Role & Permissions save deletes the rights of every row that is not status 1), so the hide is made in code, the
 * way the Contacts rows are (lib/crm/people-sidebar.test.ts): no right changes, and every address still opens and resolves.
 */

const leaf = (id: number, label: string, accessLink: string | null): NavNode => ({ id: String(id), label, accessLink, children: [] })
const group = (id: number, label: string, children: NavNode[], accessLink: string | null = null): NavNode => ({ id: String(id), label, accessLink, children })
const mod = (id: number, label: string, children: NavNode[]): NavModule => ({ id: String(id), label, short: label.slice(0, 3), accessLink: null, children })

const DEPARTMENTS = () => leaf(11, 'Department Management', '/module/organizational-management/organization-setup/department-management')
const CENTERS = () => leaf(13, 'Centers', '/module/organizational-management/organization-setup/centers')
const SHIFT_MASTER = () => leaf(12, 'Shift Master', SHIFT_MASTER_ACCESS_LINK)
// Row ids must be unique across the whole menu, as in tblmenumaster_g2g: the tree is built from id / parent_id, and a leaf sharing a module's id would inherit its children.
const GUIDED = () => leaf(6, 'Guided Setup', GUIDED_SETUP_ACCESS_LINK)
const READINESS = () => leaf(304, 'Readiness Gates', READINESS_GATES_ACCESS_LINK)
const BRAIN = () => leaf(1010, 'Knowledge Graph — Enterprise Brain', ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK)
const DIRECTORY = () => leaf(21, 'Employee Directory', '/module/organizational-management/user-management/employee-directory')

/** Organisation as the server sends it for an administrator, plus HRIT. */
function menu(): NavModule[] {
  return [
    mod(1, 'Organization', [
      GUIDED(),
      group(10, 'Organization Setup', [DEPARTMENTS(), SHIFT_MASTER(), CENTERS()]),
      group(20, 'User Management', [DIRECTORY()]),
      READINESS(),
      BRAIN(),
    ]),
    mod(5, 'HRIT', [
      group(93, 'Attendance Management', [
        leaf(433, 'Manage Employee Attendance', '/module/hrit-solutions/attendance-management/manage-employee-attendance'),
        leaf(434, 'My Office Hours', '/module/hrit-solutions/attendance-management/my-office-hours'),
      ]),
    ]),
  ]
}

const labels = (nodes: NavNode[]) => nodes.map((n) => n.label)

describe('withoutHiddenScreens', () => {
  it('hides exactly the four screens by their address, at any depth, and nothing else', () => {
    assert.deepEqual([...SIDEBAR_HIDDEN_SCREEN_LINKS].sort(), [
      ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK, GUIDED_SETUP_ACCESS_LINK, READINESS_GATES_ACCESS_LINK, SHIFT_MASTER_ACCESS_LINK,
    ].sort())

    const out = withoutHiddenScreens(menu())

    assert.deepEqual(labels(out[0].children), ['Organization Setup', 'User Management'], 'Guided Setup, Readiness Gates and the Knowledge Graph row are gone from the Organization module')
    assert.deepEqual(labels(out[0].children[0].children), ['Department Management', 'Centers'], 'Shift Master is gone from Organization Setup; its neighbours stay')
    assert.deepEqual(labels(out[0].children[1].children), ['Employee Directory'])
    assert.deepEqual(labels(out[1].children[0].children), ['Manage Employee Attendance', 'My Office Hours'], 'HRIT is untouched: shifts are managed there')
  })

  it('finds a row by its address, whatever its label, so a renamed row is dropped too', () => {
    const renamed = [mod(1, 'Organization', [leaf(12, 'Working Shifts', SHIFT_MASTER_ACCESS_LINK), DIRECTORY()])]
    assert.deepEqual(labels(withoutHiddenScreens(renamed)[0].children), ['Employee Directory'])
  })

  it('draws no empty heading: a group left with nothing and no screen of its own goes too, but a group with its own screen stays', () => {
    const onlyShifts = [mod(1, 'Organization', [group(10, 'Organization Setup', [SHIFT_MASTER()]), DIRECTORY()])]
    assert.deepEqual(labels(withoutHiddenScreens(onlyShifts)[0].children), ['Employee Directory'])

    const groupWithScreen = [mod(1, 'Organization', [group(10, 'Organization Setup', [SHIFT_MASTER()], '/module/organizational-management/organization-setup'), DIRECTORY()])]
    assert.deepEqual(labels(withoutHiddenScreens(groupWithScreen)[0].children), ['Organization Setup', 'Employee Directory'])
  })

  it('drops a whole module only when nothing at all is left in it', () => {
    const onlyHidden = [mod(1, 'Organization', [GUIDED(), READINESS()]), mod(5, 'HRIT', [leaf(433, 'Manage Employee Attendance', '/x')])]
    assert.deepEqual(labels(withoutHiddenScreens(onlyHidden)), ['HRIT'])
  })

  it('does not touch a hidden address that has children, so nothing else can disappear with it', () => {
    const parent: NavNode = group(12, 'Shift Master', [leaf(901, 'Something else', '/y')], SHIFT_MASTER_ACCESS_LINK)
    const out = withoutHiddenScreens([mod(1, 'Organization', [parent])])
    assert.deepEqual(labels(out[0].children), ['Shift Master'])
    assert.deepEqual(labels(out[0].children[0].children), ['Something else'])
  })

  it('changes nothing in place, and returns the very same objects when there is nothing to hide', () => {
    const input = menu()
    const before = JSON.stringify(input)
    withoutHiddenScreens(input)
    assert.equal(JSON.stringify(input), before, 'the input is not changed')

    const clean = [mod(5, 'HRIT', [leaf(433, 'Manage Employee Attendance', '/x')])]
    assert.equal(withoutHiddenScreens(clean), clean, 'nothing to hide, so the same list comes back (cheap for useMemo)')
  })

  it('keeps a module\'s own fields (short name, standalone flag) when it is rebuilt', () => {
    const m = { ...mod(1, 'Organization', [GUIDED(), DIRECTORY()]), short: 'ORG', standalone: false }
    const out = withoutHiddenScreens([m])[0]
    assert.equal(out.short, 'ORG')
    assert.equal(out.standalone, false)
  })
})

describe('"Find a screen" offers the same screens as the sidebar', () => {
  it('runs the full tree through the same hide-list', () => {
    const source = readFileSync(path.join(__dirname, '..', 'components', 'shell', 'gtg-nav-search.tsx'), 'utf8')
    assert.match(source, /withoutHiddenScreens\(modules\)/)
  })
})

// ---------------------------------------------------------------------------------------------------------------------------- the real hook

const TENANT = 1
const PROFILE = 16
const raw = (n: NavNode, parent: number | null, sort: number): Record<string, unknown> => ({
  id: Number(n.id), label: n.label, icon: null, access_link: n.accessLink, page_type: n.children.length ? null : 'page', sort_order: sort, parent_id: parent,
  children: n.children.map((c, i) => raw(c, Number(n.id), i + 1)),
})

async function throughTheHook() {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the hook loads these through the same loader, and a dynamic import would give this file a second copy of each module.
  const { AuthContext } = require('../components/auth/gtg-auth') as typeof import('../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const { useSidebarNavigation } = await import('../hooks/use-sidebar-navigation')
  const data = menu().map((m, i) => raw(m, null, i + 1))
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: TENANT, user_id: 2, user_profile_id: PROFILE }))
  k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data }))
  const original = globalThis.fetch
  globalThis.fetch = (async () => new Response(JSON.stringify({ status_code: 200, message: 'ok', data }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })

  const flat = (nodes: NavNode[]): string[] => nodes.flatMap((n) => [n.label, ...flat(n.children)])

  function Probe() {
    const nav = useSidebarNavigation()
    const report = {
      sidebar: flat(nav.sidebarModules),
      fullTree: flat(nav.modules),
      resolved: {
        shiftMaster: nav.resolveAccessLink(SHIFT_MASTER_ACCESS_LINK),
        guided: nav.resolveAccessLink(GUIDED_SETUP_ACCESS_LINK),
        readiness: nav.resolveAccessLink(READINESS_GATES_ACCESS_LINK),
        brain: nav.resolveAccessLink(ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK),
      },
      shiftMasterActive: nav.parseRoutePath(SHIFT_MASTER_ACCESS_LINK),
    }
    return k.h('pre', { 'data-report': '' }, JSON.stringify(report))
  }
  try {
    await k.render(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(Probe))))
    await k.tick(40)
    return JSON.parse(k.one('[data-report]')!.textContent!) as {
      sidebar: string[]
      fullTree: string[]
      resolved: Record<string, string>
      shiftMasterActive: { moduleId: string; menuId: string; submenuId: string } | null
    }
  } finally {
    globalThis.fetch = original
    client.clear()
  }
}

describe('through the real sidebar hook', () => {
  afterEach(disposeAll)

  it('draws none of the four screens, and still draws everything else, HRIT included', async () => {
    const report = await throughTheHook()
    for (const gone of ['Guided Setup', 'Shift Master', 'Readiness Gates', 'Knowledge Graph — Enterprise Brain']) {
      assert.equal(report.sidebar.includes(gone), false, `${gone} is not drawn`)
    }
    for (const kept of ['Organization Setup', 'Department Management', 'Centers', 'User Management', 'Employee Directory', 'Manage Employee Attendance', 'My Office Hours']) {
      assert.equal(report.sidebar.includes(kept), true, `${kept} is still drawn`)
    }
  })

  it('keeps the four in the full tree, so their addresses still resolve to themselves (the Shift Master address still redirects to HRIT)', async () => {
    const report = await throughTheHook()
    for (const still of ['Guided Setup', 'Shift Master', 'Readiness Gates', 'Knowledge Graph — Enterprise Brain']) {
      assert.equal(report.fullTree.includes(still), true, `${still} is still in the tree that resolution reads`)
    }
    assert.equal(report.resolved.shiftMaster, SHIFT_MASTER_ACCESS_LINK)
    assert.equal(report.resolved.guided, GUIDED_SETUP_ACCESS_LINK)
    assert.equal(report.resolved.readiness, READINESS_GATES_ACCESS_LINK)
    assert.equal(report.resolved.brain, ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK)
    assert.ok(report.shiftMasterActive, 'the address still maps to a menu row, so the redirect page opens under the shell')
  })
})
