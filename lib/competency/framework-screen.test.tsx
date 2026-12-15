import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * THE COMPETENCY FRAMEWORK SCREEN, REAL, FOR EACH ROLE (UI-3, 7 Dec 2026; owner decisions 2, 3 and 6, and Track AD's requests R2 and R3).
 *
 * The real screen (`CmFrameworkMapping`) is rendered as an employee (reads) and as an HR Manager (writes), with only the service calls replaced by fakes in the shape the back end sends.
 * Pinned: a person who may not write is drawn no write control on any tab (create, clone, edit, delete, reword); delete a framework asks first, Cancel changes nothing and only the destructive button sends; "Use for a role" is drawn for an ACTIVE framework only and says why beside any other; the default-level panel is mounted and
 * a save reads the tree again WITHOUT putting the screen back on a skeleton; the screen opens on Frameworks every time (unless the address names a tab) and goes back to it when the address loses its tab; the tab is written to the address and the tabs are a real tab list; the saved notice is announced; focus goes back to the
 * button that opened a dialog when Escape closes it.
 *
 * 15 Dec 2026: the eight tabs became five (Frameworks, Requirements, Mismatches, Weights & settings, Levels), the "Workflow & review" tab moved to Approvals & Audit Trail and "Add competency" became a link to
 * the Competencies screen. What those changes pin is in cmA-framework-tabs.test.tsx; the two tests here about rejecting and approving a mapping change moved to cmA-role-changes.test.tsx with the cards they are about.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const ACTIVE = { index: 1, framework_id: 7, name: 'Analytics model', status: 'active', version: 'v1.0', department_id: null, jobrole_id: 10, jobrole: 'Analyst', count: 2 }
const DRAFT = { index: 2, framework_id: 8, name: 'Draft model', status: 'draft', version: 'v0.1', department_id: null, jobrole_id: null, jobrole: null, count: 1 }
const COMPETENCIES_7 = [
  { competency_id: 11, name: 'Data literacy', code: 'DL', framework_target: 3, items: [] },
  { competency_id: 12, name: 'Storytelling', code: 'ST', framework_target: null, items: [] },
]
const COMPETENCIES_8 = [{ competency_id: 21, name: 'Modelling', code: 'MO', framework_target: null, items: [] }]
const structureOf = (level12: number | null = null) => [
  { ...ACTIVE, competencies: [COMPETENCIES_7[0], { ...COMPETENCIES_7[1], framework_target: level12 }] },
  { ...DRAFT, competencies: COMPETENCIES_8 },
]
const LEVELS = [1, 2, 3, 4, 5].map((level) => ({ id: level, level, name: ['Awareness', 'Working Knowledge', 'Applied Expertise', 'Advanced Practice', 'Strategic Leadership'][level - 1], description: `Level ${level} text` }))
type Kit = Awaited<ReturnType<typeof kit>>

const CAP = '/module/capability-intelligence'
const node = (id: number, parent: number | null, label: string, access: string | null) => ({ id, parent_id: parent, label, icon: null, access_link: access, page_type: null, sort_order: id })
/** The sidebar of a person who can open the three screens this one links to: Competencies, Approvals & Audit Trail and itself. */
const MENU = [{ ...node(1, null, 'Capability intelligence', null), children: [node(2, 1, 'Competencies', `${CAP}/competency-library`), node(3, 1, 'Frameworks & Requirements', `${CAP}/competency-framework`), node(4, 1, 'Approvals & Audit Trail', `${CAP}/audit`)] }]

async function mountScreen(role: string, search = '', options: { withRoles?: boolean; menu?: unknown[] } = {}) {
  const k = await kit()
  const router = await routerHarness(search, '/module/capability-intelligence/competency-framework')
  // `require`, not `import()`: the screen's hooks load the CommonJS builds of react-query and the auth context, and a second copy would be a second context.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyStudioService, competencyLibrariesService } = await import('../../services/competency')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { frameworkDefaultLevelsService } = await import('../../services/competency/framework-default-levels')
  const { CmFrameworkMapping } = await import('../../components/domain/competency/cm-framework-mapping')

  const calls = { structureReads: 0, matrixLoads: 0, deleted: [] as number[], reviewCalls: [] as string[], levelSaves: [] as Array<[number, number | null]>, cloned: [] as number[] }
  let savedLevel12: number | null = null
  mock.method(competencyStudioService, 'getSummary', (async () => ({
    status: 1,
    data: {
      active_framework: { id: 7, name: 'Analytics model', status: 'active' }, total_competencies: 3, roles_mapped: 1, total_roles: 3, coverage_percent: 33, last_published: '1 Dec 2026',
      mapping_summary: { total_roles: 3, fully_mapped: 1, partially_mapped: 1, not_mapped: 1, fully_pct: 33, partial_pct: 33, not_pct: 34 },
    },
  })) as never)
  mock.method(competencyStudioService, 'getFrameworkStructure', (async () => { calls.structureReads++; return { status: 1, data: structureOf(savedLevel12), meta: { frameworks: 2, unfiled_count: 0, orphan_targets: 0 } } }) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ({ status: 1, data: { levels: LEVELS } })) as never)
  mock.method(competencyStudioService, 'getWeights', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyStudioService, 'listFrameworks', (async () => ({
    status: 1,
    data: [
      { id: 7, name: 'Analytics model', status: 'active', version: 'v1.0', description: '', jobrole: 'Analyst', jobrole_id: 10 },
      { id: 8, name: 'Draft model', status: 'draft', version: 'v0.1', description: '', jobrole: null, jobrole_id: null },
    ],
  })) as never)
  // With `withRoles` the studio has a role to build the matrix's columns from, so the matrix data is read (the header's Export reads it).
  mock.method(competencyStudioService, 'getRoles', (async () => ({ status: 1, data: options.withRoles ? [{ id: 10, jobrole: 'Analyst', department: 'Data' }] : [] })) as never)
  mock.method(competencyStudioService, 'getMatrix', (async () => { calls.matrixLoads++; return { status: 1, data: { category: null, roles: ['Analyst'], competencies: [], cells: {} } } }) as never)
  mock.method(competencyStudioService, 'getRequirementsMatrix', (async () => ({ status: 1, data: { competencies: [], roles: [], cells: {} }, meta: { competencies: 0, roles_shown: 0, role_total: 0, roles_truncated: false } })) as never)
  mock.method(competencyStudioService, 'getAdoptionPreview', (async (_c: unknown, frameworkId: number, roleId: number) => ({
    status: 1,
    data: {
      framework: { id: frameworkId, name: 'Analytics model', status: 'active', jobrole_id: 10 }, role: { id: roleId, name: 'Analyst' }, people_in_role: 4, adoptable: true, message: null, members: 0,
      proposals: [], already_required: [], archived_skipped: 0, counts: { ready: 0, no_default: 0, blocked: 0, already_required: 0 },
    },
  })) as never)
  mock.method(competencyStudioService, 'getReconciliation', (async () => ({ status: 1, data: { not_applied: [], contradicts: [], no_framework: [], orphan_targets: [] }, meta: { clean: true } })) as never)
  // The role requirement changes are decided in Approvals & Audit Trail since 15 Dec 2026: this screen must not read or decide them any more, so every one of these calls is written down and a test asserts there are none.
  mock.method(competencyStudioService, 'listReviews', (async () => { calls.reviewCalls.push('list'); return { status: 1, data: [], counts: { pending: 0, approved: 0, rejected: 0 } } }) as never)
  mock.method(competencyStudioService, 'deleteFramework', (async (_c: unknown, id: number) => { calls.deleted.push(id); return { status: 1, message: 'Framework deleted' } }) as never)
  mock.method(competencyStudioService, 'cloneFramework', (async (_c: unknown, id: number) => { calls.cloned.push(id); return { status: 1, message: 'Framework cloned', data: { id: 99, name: 'Copy' } } }) as never)
  mock.method(competencyStudioService, 'reviewAction', (async (_c: unknown, id: number, action: string) => { calls.reviewCalls.push(`${action}:${id}`); return { status: 1, message: 'ok' } }) as never)
  mock.method(competencyStudioService, 'bulkApprove', (async () => { calls.reviewCalls.push('bulk'); return { status: 1, message: 'ok' } }) as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: options.menu ?? MENU })) as never)
  mock.method(competencyLibrariesService, 'meta', (async () => ({ status: 1, data: { jobroles_by_department: { Data: [{ id: 10, jobrole: 'Analyst' }] } } })) as never)
  mock.method(frameworkDefaultLevelsService, 'save', (async (_c: unknown, _fw: number, competencyId: number, level: number | null) => {
    calls.levelSaves.push([competencyId, level])
    if (competencyId === 12) savedLevel12 = level
    return { status: 1, message: 'saved', data: { id: 1, competency_id: competencyId, required_proficiency: level } }
  }) as never)

  // A stand-in for "somebody else moves the address" (the sidebar entry for this very screen): the router the screen is under, handed out to the test.
  const { useRouter } = await import('next/navigation')
  const nav: { go: (url: string) => void } = { go: () => undefined }
  const NavProbe = () => { const r = useRouter(); nav.go = (url) => r.replace(url); return null }
  // gcTime 0: a cached query keeps a five-minute timer alive, and the test process would wait for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never },
      k.h(k.React.Fragment, null, k.h(NavProbe, null), k.h(CmFrameworkMapping, null))),
  )))
  await k.tick(120)
  return { k, calls, router, navigate: (url: string) => k.act(async () => { nav.go(url) }) }
}

const names = (k: Kit) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim())
const tab = (k: Kit, label: string) => k.all('[role="tab"]').find((t) => t.textContent?.trim() === label)!
async function openTab(k: Kit, label: string) {
  const t = tab(k, label)
  assert.ok(t, `a tab named "${label}"`)
  await k.click(t)
  await k.tick(120)
}
/** The Requirements tab, switched to its all-roles grid (it was the "Role mapping matrix (view)" tab until 15 Dec 2026). */
async function openGrid(k: Kit) {
  await openTab(k, 'Requirements')
  const toggle = k.withText('All roles grid')
  assert.ok(toggle, 'the Requirements tab offers the all-roles grid')
  await k.click(toggle!)
  await k.tick(120)
}
async function openMenu(k: Kit, label: string) {
  const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === label)
  assert.ok(trigger, `a menu button named "${label}"`)
  await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
  await k.tick(30)
}
const alertDialog = (k: Kit) => k.one('[role="alertdialog"]')

describe('the tabs are a real tab list, in sentence case', () => {
  it('has five tabs, one selected, and writes the chosen tab to the address (and not on open)', async () => {
    const { k, router } = await mountScreen('administrator')
    const tabs = k.all('[role="tab"]')
    assert.deepEqual(tabs.map((t) => t.textContent?.trim()), ['Frameworks', 'Requirements', 'Mismatches', 'Weights & settings', 'Levels'])
    assert.ok(k.one('[role="tablist"]'), 'a tab list')
    assert.equal(tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length, 1, 'exactly one tab is selected')
    assert.equal(tab(k, 'Frameworks').getAttribute('aria-selected'), 'true', 'Frameworks opens first (owner, 10 Dec 2026)')
    assert.equal(tab(k, 'Requirements').getAttribute('aria-selected'), 'false')
    assert.deepEqual(router.written, [], 'nothing is written to the address just by opening the screen')

    await openTab(k, 'Requirements')
    assert.equal(tab(k, 'Requirements').getAttribute('aria-selected'), 'true')
    assert.match(router.lastSearch(), /(^|&)tab=requirements($|&)/, 'the address now names the tab')
  })

  it('opens on the tab the address names, and the arrow keys move between tabs', async () => {
    const { k, router } = await mountScreen('administrator', 'tab=weighting')
    assert.equal(tab(k, 'Weights & settings').getAttribute('aria-selected'), 'true')
    await k.press('ArrowRight', tab(k, 'Weights & settings'))
    await k.tick(60)
    assert.equal(tab(k, 'Levels').getAttribute('aria-selected'), 'true', 'the right arrow selects the next tab')
    assert.match(router.lastSearch(), /tab=proficiency/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Levels', 'and the focus follows')
  })
})

const selectedTabs = (k: Kit) => k.all('[role="tab"]').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent?.trim())

describe('the screen opens on Frameworks, every time (owner, 10 Dec 2026)', () => {
  it('opens on Frameworks when the address names no tab, shows that tab and not the grid, and writes nothing to the address', async () => {
    const { k, router } = await mountScreen('hr_manager')
    assert.deepEqual(selectedTabs(k), ['Frameworks'])
    assert.ok(k.one('[data-testid="default-levels"]'), 'the frameworks are what is on the page')
    assert.ok(!names(k).includes('Edit in role requirements'), 'and not the grid, which is where that button is drawn')
    assert.deepEqual(router.written, [], 'nothing is written to the address just by opening')
  })

  it('still opens on the tab a link names: framework, requirements, reconciliation, weighting and proficiency, each with nothing written to the address', async () => {
    const links: Array<[string, string]> = [
      ['framework', 'Frameworks'],
      ['requirements', 'Requirements'],
      ['reconciliation', 'Mismatches'],
      ['weighting', 'Weights & settings'],
      ['proficiency', 'Levels'],
    ]
    for (const [id, label] of links) {
      const { k, router } = await mountScreen('hr_manager', `tab=${id}`)
      assert.deepEqual(selectedTabs(k), [label], `?tab=${id} opens "${label}"`)
      assert.deepEqual(router.written, [], `?tab=${id}: nothing is written on open`)
      await k.unmount()
    }
  })

  it('a link that also carries a role (the readiness shortcut) opens Requirements', async () => {
    const { k } = await mountScreen('hr_manager', 'tab=requirements&role_id=10&role=Analyst')
    assert.deepEqual(selectedTabs(k), ['Requirements'])
  })

  it('an unknown ?tab= falls back to Frameworks, not to a blank pane', async () => {
    const { k } = await mountScreen('hr_manager', 'tab=zzz')
    assert.deepEqual(selectedTabs(k), ['Frameworks'])
    assert.ok(k.one('[data-testid="default-levels"]'), 'with its content')
  })

  it('goes back to Frameworks when the address loses its tab while the screen stays open (a click on this screen\'s own sidebar entry)', async () => {
    const { k, navigate } = await mountScreen('hr_manager', 'tab=requirements')
    assert.deepEqual(selectedTabs(k), ['Requirements'])

    await navigate('/module/capability-intelligence/competency-framework')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Frameworks'], 'the bare path puts the screen back on its first tab')
    assert.ok(k.one('[data-testid="default-levels"]'), 'and shows it')

    // The same after the person has moved around by clicking: the address then names the tab they chose.
    await openTab(k, 'Levels')
    assert.deepEqual(selectedTabs(k), ['Levels'])
    await navigate('/module/capability-intelligence/competency-framework')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Frameworks'], 'every time, not only the first time')
  })

  it('the header Export is usable on open, once the matrix data it reads has loaded; on a tab that does not read it, it waits', async () => {
    const opening = await mountScreen('employee', '', { withRoles: true })
    assert.equal(opening.calls.matrixLoads, 1, 'the matrix data is read when the screen opens on Frameworks')
    assert.equal((opening.k.withText('Export') as HTMLButtonElement).disabled, false, 'Export is enabled on the tab the screen opens on')
    await opening.k.unmount()

    const elsewhere = await mountScreen('employee', 'tab=requirements', { withRoles: true })
    assert.equal(elsewhere.calls.matrixLoads, 0, 'a screen opened on Requirements (By job role) does not read it')
    assert.equal((elsewhere.k.withText('Export') as HTMLButtonElement).disabled, true, 'so Export waits there, as it always did')
  })

  it('a click on a tab is not undone by the reset: the tab stays chosen and the address names it (a refresh keeps it)', async () => {
    const { k, router } = await mountScreen('hr_manager')
    await openTab(k, 'Levels')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Levels'])
    assert.equal(router.lastSearch(), 'tab=proficiency')

    // A refresh opens the same address again: it lands on the chosen tab (the address records the tab, as designed).
    await k.unmount()
    const again = await mountScreen('hr_manager', router.lastSearch())
    assert.deepEqual(selectedTabs(again.k), ['Levels'])
  })
})

describe('a person who may only read', () => {
  it('is drawn no write control on the header, the frameworks, the requirements or the levels, and can still export', async () => {
    const { k } = await mountScreen('employee')
    let all = names(k)
    for (const write of ['Clone framework', 'Create framework', 'More ways to create a framework']) assert.ok(!all.includes(write), `no "${write}"`)
    assert.ok(all.includes('Export'), 'reading out is still allowed')

    // The "Open role requirements" button is drawn on the all-roles grid only, which is not the tab the screen opens on.
    assert.ok(!all.includes('Open role requirements'), 'not on Frameworks, where the screen opens')
    await openGrid(k)
    all = names(k)
    assert.ok(all.includes('Open role requirements'), 'the grid leads on to By job role, worded as a read')
    assert.ok(!all.includes('Edit in role requirements'))

    await openTab(k, 'Frameworks')
    all = names(k)
    assert.ok(!all.includes('Add framework'), 'no Add framework')
    assert.ok(!k.one('[data-testid="use-for-a-role"]'), 'no Use for a role')
    assert.ok(!k.one('[data-testid="use-for-a-role-why"]'), 'and no reason either: this person is not offered it at all')
    assert.ok(k.one('[data-testid="default-levels-read-only"]'), 'the default levels are shown read-only')
    assert.ok(!k.one('[data-testid="default-levels-save"]'), 'with no Save')

    await openMenu(k, 'All frameworks')
    const inMenu = k.all('[role="menu"] button').map((b) => b.getAttribute('aria-label') ?? '')
    assert.ok(k.bodyText().includes('Draft model'), 'the frameworks are listed')
    assert.deepEqual(inMenu.filter((n) => /^(Edit|Clone|Delete|Submit)/.test(n)), [], 'with no edit, clone, delete or submit beside them')
    await k.press('Escape')
    await k.tick(30)

    await openTab(k, 'Levels')
    assert.ok(!names(k).some((n) => n.startsWith('Reword level')), 'no pencil on a level')
  })

  it('an HR Manager is drawn all of them', async () => {
    const { k } = await mountScreen('hr_manager')
    const all = names(k)
    for (const write of ['Clone framework', 'Create framework', 'More ways to create a framework']) assert.ok(all.includes(write), `"${write}" is drawn`)

    // "Edit in role requirements" belongs to the all-roles grid, so the person has to open that view to be drawn it.
    assert.ok(!all.includes('Edit in role requirements'), 'not on Frameworks, where the screen opens')
    await openGrid(k)
    assert.ok(names(k).includes('Edit in role requirements'), '"Edit in role requirements" is drawn on the grid')

    await openTab(k, 'Frameworks')
    assert.ok(names(k).includes('Add framework'))

    await openTab(k, 'Levels')
    assert.ok(names(k).includes('Reword level 1'))
  })
})

describe('everything that deletes asks first', () => {
  it('deleting a framework opens a question that names it; Cancel deletes nothing; only the red button deletes, once', async () => {
    const { k, calls } = await mountScreen('hr_manager')
    await openMenu(k, 'All frameworks')
    await k.click(k.one('button[aria-label="Delete Analytics model"]')!)
    await k.tick(60)

    assert.ok(alertDialog(k), 'the question is on the page')
    assert.match(alertDialog(k)!.textContent ?? '', /Delete the framework “Analytics model”\?/)
    assert.match(alertDialog(k)!.textContent ?? '', /cannot be brought back from this screen/)
    assert.deepEqual(calls.deleted, [], 'nothing was deleted by opening the question')
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'the Cancel button holds the focus, not the destructive one')

    await k.click(k.withText('Cancel', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.deleted, [], 'Cancel deletes nothing')
    assert.ok(!alertDialog(k), 'and the question closes')

    // Cancel can leave the framework menu open or closed (it counts as a click outside it): open it again only when it is not there.
    if (!k.one('button[aria-label="Delete Analytics model"]')) await openMenu(k, 'All frameworks')
    await k.click(k.one('button[aria-label="Delete Analytics model"]')!)
    await k.tick(60)
    await k.click(k.withText('Delete', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.deleted, [7], 'the destructive button deletes exactly the framework that was named')
  })

  // The two tests that stood here (rejecting a mapping change asks first, approving does not) were about the Workflow & review tab, which moved to Approvals & Audit Trail on 15 Dec 2026.
  // They are pinned again, against the cards that are there now, in cmA-role-changes.test.tsx.
})

describe('"Use for a role" is for an active framework only (P1, request R2b)', () => {
  it('is drawn for the active one, and beside the draft says why instead', async () => {
    const { k } = await mountScreen('hr_manager')
    await openTab(k, 'Frameworks')
    assert.ok(k.one('[data-testid="use-for-a-role"]'), 'the active framework is offered it')
    assert.ok(!k.one('[data-testid="use-for-a-role-why"]'))

    await k.click(k.withText('2. Draft model', 'div[role="button"] span')!.closest('div[role="button"]')!)
    await k.tick(60)
    assert.ok(!k.one('[data-testid="use-for-a-role"]'), 'a draft is not offered it')
    assert.match(k.one('[data-testid="use-for-a-role-why"]')?.textContent ?? '', /still a draft.*Set its status to active first/)
  })
})

describe('the default levels panel (P1, request R2a)', () => {
  it('is mounted for the selected framework, and a save reads the tree again without a skeleton and keeps its own "Saved" line', async () => {
    const { k, calls } = await mountScreen('hr_manager')
    await openTab(k, 'Frameworks')
    assert.ok(k.one('[data-testid="default-levels"]'), 'the panel is on the Frameworks tab')
    assert.ok(k.one('[data-testid="default-level-row-12"]'), 'one row per member')
    const readsBefore = calls.structureReads

    const control = k.one('button[role="combobox"][aria-label="Default level for Storytelling"]')!
    await k.click(control)
    await k.tick(20)
    const option = k.all('[role="listbox"][aria-label="Default level for Storytelling"] [role="option"]').find((o) => (o.textContent ?? '').trim() === '4 - Advanced Practice')!
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(20)
    assert.deepEqual(calls.levelSaves, [], 'choosing a level sends nothing')

    await k.click(k.one('[data-testid="default-levels-save"]')!)
    await k.tick(150)
    assert.deepEqual(calls.levelSaves, [[12, 4]], 'exactly the changed member is sent')
    assert.equal(calls.structureReads, readsBefore + 1, 'the tree was read again once')
    assert.match(k.one('[data-testid="default-levels-message"]')?.textContent ?? '', /Saved 1 default level\./, 'and the panel still says it saved: the screen did not go back to a skeleton')
    assert.ok(k.one('[data-testid="default-levels"]'), 'the panel is still there')
    assert.match(k.one('[data-testid="default-level-row-12"]')?.textContent ?? '', /Storytelling/)
  })
})

describe('the saved notice and the focus', () => {
  it('announces a saved notice, with the card colours and no white-on-green', async () => {
    const { k } = await mountScreen('hr_manager')
    await k.click(names(k).includes('Clone framework') ? k.withText('Clone framework')! : k.one('button')!)
    await k.tick(80)
    const toast = k.one('[data-testid="framework-toast"]')
    assert.ok(toast, 'a notice is shown')
    assert.equal(toast!.getAttribute('role'), 'status', 'announced politely')
    assert.match(toast!.textContent ?? '', /Framework cloned/)
    assert.ok(!/text-white|bg-success/.test(toast!.getAttribute('class') ?? ''), 'not white on green')
  })

  it('Escape closes the create dialog and the focus goes back to the button that opened it (TE4 d)', async () => {
    const { k } = await mountScreen('hr_manager')
    const opener = k.withText('Create framework')!
    opener.focus()
    await k.click(opener)
    await k.tick(80)
    assert.ok(k.one('[role="dialog"]'), 'the dialog is open')
    assert.ok(k.one('label[for="fw-name"]'), 'its labels point at their fields')
    await k.press('Escape', k.one('[role="dialog"]')!)
    await k.tick(100)
    assert.ok(!k.one('[role="dialog"]'), 'Escape closed it')
    assert.equal(k.w.document.activeElement, opener, 'the focus is on the button that opened it')
  })

  it('Escape closes "Use for a role" and the focus goes back to that button (TE4 d)', async () => {
    const { k } = await mountScreen('hr_manager')
    await openTab(k, 'Frameworks')
    const opener = k.one('[data-testid="use-for-a-role"]')!
    opener.focus()
    await k.click(opener)
    await k.tick(100)
    assert.ok(k.one('[data-testid="adopt-dialog"]'), 'the dialog is open')
    await k.press('Escape', k.one('[data-testid="adopt-dialog"]')!)
    await k.tick(100)
    assert.ok(!k.one('[data-testid="adopt-dialog"]'), 'Escape closed it')
    assert.equal(k.w.document.activeElement, opener, 'the focus is on the button that opened it')
  })

  it('the two menus that were icon-only now have names, and the tree rows can be reached by keyboard (TE4 a, c, g)', async () => {
    const { k } = await mountScreen('hr_manager')
    const iconOnlyNow = () => k.all('button').filter((b) => !(b.getAttribute('aria-label') ?? b.textContent ?? '').trim()).map((b) => b.outerHTML.slice(0, 80))
    assert.deepEqual(iconOnlyNow(), [], 'no button without an accessible name where the screen opens (Frameworks)')
    assert.ok(k.one('[data-testid="default-levels"]'), 'and that is the tab that was checked')

    await openGrid(k)
    assert.deepEqual(iconOnlyNow(), [], 'nor on the all-roles grid, where the screen used to open')

    await openTab(k, 'Frameworks')
    const row = k.all('div[role="button"]').find((r) => r.textContent?.includes('Analytics model'))!
    assert.equal(row.getAttribute('tabindex'), '0', 'a tree row takes the keyboard')
    await k.press('Enter', row)
    await k.tick(40)
    assert.equal(row.getAttribute('aria-expanded'), 'true', 'Enter opens it, as a click does')
  })
})
