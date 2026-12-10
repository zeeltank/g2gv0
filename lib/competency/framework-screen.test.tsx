import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * THE COMPETENCY FRAMEWORK SCREEN, REAL, FOR EACH ROLE (UI-3, 7 Dec 2026; owner decisions 2, 3 and 6, and Track AD's requests R2 and R3).
 *
 * The real screen (`CmFrameworkMapping`) is rendered as an employee (reads) and as an HR Manager (writes), with only the service calls replaced by fakes in the shape the back end sends.
 * Pinned: a person who may not write is drawn no write control on any tab (create, clone, add, edit, delete, reword, approve, reject, bulk approve); delete a framework and reject a mapping change
 * ask first, Cancel changes nothing and only the destructive button sends; "Use for a role" is drawn for an ACTIVE framework only and says why beside any other; the default-level panel is mounted and
 * a save reads the tree again WITHOUT putting the screen back on a skeleton; the screen opens on Framework structure every time (unless the address names a tab) and goes back to it when the address loses its tab; the tab is written to the address and the tabs are a real tab list; the saved notice is announced; focus goes back to the
 * button that opened a dialog when Escape closes it.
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
const REVIEW = { id: 5, jobrole: 'Analyst', department: 'Data', status: 'pending', submitted_by_name: 'Asha Rao', submitted_at: '1 Dec 2026', changes_count: 2, note: null, approval: null }

type Kit = Awaited<ReturnType<typeof kit>>

async function mountScreen(role: string, search = '', options: { withRoles?: boolean } = {}) {
  const k = await kit()
  const router = await routerHarness(search, '/module/capability-intelligence/competency-framework')
  // `require`, not `import()`: the screen's hooks load the CommonJS build of the auth context, and a second copy would be a second context.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyStudioService, competencyLibrariesService } = await import('../../services/competency')
  const { frameworkDefaultLevelsService } = await import('../../services/competency/framework-default-levels')
  const { CmFrameworkMapping } = await import('../../components/domain/competency/cm-framework-mapping')

  const calls = { structureReads: 0, matrixLoads: 0, deleted: [] as number[], reviewActions: [] as string[], levelSaves: [] as Array<[number, number | null]>, cloned: [] as number[] }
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
  mock.method(competencyStudioService, 'listReviews', (async () => ({ status: 1, data: [REVIEW], counts: { pending: 1, approved: 0, rejected: 0 } })) as never)
  mock.method(competencyStudioService, 'deleteFramework', (async (_c: unknown, id: number) => { calls.deleted.push(id); return { status: 1, message: 'Framework deleted' } }) as never)
  mock.method(competencyStudioService, 'cloneFramework', (async (_c: unknown, id: number) => { calls.cloned.push(id); return { status: 1, message: 'Framework cloned', data: { id: 99, name: 'Copy' } } }) as never)
  mock.method(competencyStudioService, 'reviewAction', (async (_c: unknown, id: number, action: string) => { calls.reviewActions.push(`${action}:${id}`); return { status: 1, message: 'ok' } }) as never)
  mock.method(competencyStudioService, 'bulkApprove', (async () => { calls.reviewActions.push('bulk'); return { status: 1, message: 'ok' } }) as never)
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
  await k.render(router.wrap(k.h(
    AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never },
    k.h(k.React.Fragment, null, k.h(NavProbe, null), k.h(CmFrameworkMapping, null)),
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
async function openMenu(k: Kit, label: string) {
  const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === label)
  assert.ok(trigger, `a menu button named "${label}"`)
  await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
  await k.tick(30)
}
const alertDialog = (k: Kit) => k.one('[role="alertdialog"]')

describe('the tabs are a real tab list, in sentence case', () => {
  it('has eight tabs, one selected, and writes the chosen tab to the address (and not on open)', async () => {
    const { k, router } = await mountScreen('administrator')
    const tabs = k.all('[role="tab"]')
    assert.deepEqual(tabs.map((t) => t.textContent?.trim()), [
      'Framework structure', 'Role mapping matrix (view)', 'Role requirements', 'Task competencies', 'Reconciliation', 'Weighting & configuration', 'Proficiency scale', 'Workflow & review',
    ])
    assert.ok(k.one('[role="tablist"]'), 'a tab list')
    assert.equal(tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length, 1, 'exactly one tab is selected')
    assert.equal(tab(k, 'Framework structure').getAttribute('aria-selected'), 'true', 'Framework structure opens first (owner, 10 Dec 2026)')
    assert.equal(tab(k, 'Role mapping matrix (view)').getAttribute('aria-selected'), 'false', 'and the matrix does not')
    assert.deepEqual(router.written, [], 'nothing is written to the address just by opening the screen')

    await openTab(k, 'Role requirements')
    assert.equal(tab(k, 'Role requirements').getAttribute('aria-selected'), 'true')
    assert.match(router.lastSearch(), /(^|&)tab=requirements($|&)/, 'the address now names the tab')
  })

  it('opens on the tab the address names, and the arrow keys move between tabs', async () => {
    const { k, router } = await mountScreen('administrator', 'tab=proficiency')
    assert.equal(tab(k, 'Proficiency scale').getAttribute('aria-selected'), 'true')
    await k.press('ArrowRight', tab(k, 'Proficiency scale'))
    await k.tick(60)
    assert.equal(tab(k, 'Workflow & review').getAttribute('aria-selected'), 'true', 'the right arrow selects the next tab')
    assert.match(router.lastSearch(), /tab=workflow/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Workflow & review', 'and the focus follows')
  })
})

const selectedTabs = (k: Kit) => k.all('[role="tab"]').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent?.trim())

describe('the screen opens on Framework structure, every time (owner, 10 Dec 2026)', () => {
  it('opens on Framework structure when the address names no tab, shows that tab and not the matrix, and writes nothing to the address', async () => {
    const { k, router } = await mountScreen('hr_manager')
    assert.deepEqual(selectedTabs(k), ['Framework structure'])
    assert.ok(k.one('[data-testid="default-levels"]'), 'the framework structure is what is on the page')
    assert.ok(!names(k).includes('Edit in role requirements'), 'and not the matrix, which is where that button is drawn')
    assert.deepEqual(router.written, [], 'nothing is written to the address just by opening')
  })

  it('still opens on the tab a link names: framework, matrix, requirements, proficiency and workflow, each with nothing written to the address', async () => {
    const links: Array<[string, string]> = [
      ['framework', 'Framework structure'],
      ['matrix', 'Role mapping matrix (view)'],
      ['requirements', 'Role requirements'],
      ['proficiency', 'Proficiency scale'],
      ['workflow', 'Workflow & review'],
    ]
    for (const [id, label] of links) {
      const { k, router } = await mountScreen('hr_manager', `tab=${id}`)
      assert.deepEqual(selectedTabs(k), [label], `?tab=${id} opens "${label}"`)
      assert.deepEqual(router.written, [], `?tab=${id}: nothing is written on open`)
      await k.unmount()
    }
  })

  it('a link that also carries a role (the readiness shortcut) opens Role requirements', async () => {
    const { k } = await mountScreen('hr_manager', 'tab=requirements&role_id=10&role=Analyst')
    assert.deepEqual(selectedTabs(k), ['Role requirements'])
  })

  it('an unknown ?tab= falls back to Framework structure, not to a blank pane', async () => {
    const { k } = await mountScreen('hr_manager', 'tab=zzz')
    assert.deepEqual(selectedTabs(k), ['Framework structure'])
    assert.ok(k.one('[data-testid="default-levels"]'), 'with its content')
  })

  it('goes back to Framework structure when the address loses its tab while the screen stays open (a click on this screen\'s own sidebar entry)', async () => {
    const { k, navigate } = await mountScreen('hr_manager', 'tab=requirements')
    assert.deepEqual(selectedTabs(k), ['Role requirements'])

    await navigate('/module/capability-intelligence/competency-framework')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Framework structure'], 'the bare path puts the screen back on its first tab')
    assert.ok(k.one('[data-testid="default-levels"]'), 'and shows it')

    // The same after the person has moved around by clicking: the address then names the tab they chose.
    await openTab(k, 'Proficiency scale')
    assert.deepEqual(selectedTabs(k), ['Proficiency scale'])
    await navigate('/module/capability-intelligence/competency-framework')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Framework structure'], 'every time, not only the first time')
  })

  it('the header Export is usable on open, once the matrix data it reads has loaded; on a tab that does not read it, it waits', async () => {
    const opening = await mountScreen('employee', '', { withRoles: true })
    assert.equal(opening.calls.matrixLoads, 1, 'the matrix data is read when the screen opens on Framework structure')
    assert.equal((opening.k.withText('Export') as HTMLButtonElement).disabled, false, 'Export is enabled on the tab the screen opens on')
    await opening.k.unmount()

    const elsewhere = await mountScreen('employee', 'tab=requirements', { withRoles: true })
    assert.equal(elsewhere.calls.matrixLoads, 0, 'a screen opened on Role requirements does not read it')
    assert.equal((elsewhere.k.withText('Export') as HTMLButtonElement).disabled, true, 'so Export waits there, as it always did')
  })

  it('a click on a tab is not undone by the reset: the tab stays chosen and the address names it (a refresh keeps it)', async () => {
    const { k, router } = await mountScreen('hr_manager')
    await openTab(k, 'Proficiency scale')
    await k.tick(120)
    assert.deepEqual(selectedTabs(k), ['Proficiency scale'])
    assert.equal(router.lastSearch(), 'tab=proficiency')

    // A refresh opens the same address again: it lands on the chosen tab (the address records the tab, as designed).
    await k.unmount()
    const again = await mountScreen('hr_manager', router.lastSearch())
    assert.deepEqual(selectedTabs(again.k), ['Proficiency scale'])
  })
})

describe('a person who may only read', () => {
  it('is drawn no write control on the header, the structure, the proficiency scale or the workflow, and can still export', async () => {
    const { k } = await mountScreen('employee')
    let all = names(k)
    for (const write of ['Clone framework', 'Create framework', 'More ways to create a framework']) assert.ok(!all.includes(write), `no "${write}"`)
    assert.ok(all.includes('Export'), 'reading out is still allowed')

    // The "Open role requirements" button is drawn on the matrix tab only, which is no longer the tab the screen opens on.
    assert.ok(!all.includes('Open role requirements'), 'not on Framework structure, where the screen opens')
    await openTab(k, 'Role mapping matrix (view)')
    all = names(k)
    assert.ok(all.includes('Open role requirements'), 'the matrix leads on to Role requirements, worded as a read')
    assert.ok(!all.includes('Edit in role requirements'))

    await openTab(k, 'Framework structure')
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

    await openTab(k, 'Proficiency scale')
    assert.ok(!names(k).some((n) => n.startsWith('Reword level')), 'no pencil on a level')

    await openTab(k, 'Workflow & review')
    all = names(k)
    assert.ok(k.bodyText().includes('Analyst'), 'the pending change is listed')
    for (const write of ['Approve', 'Reject', 'Bulk approve']) assert.ok(!all.includes(write), `no "${write}"`)
  })

  it('an HR Manager is drawn all of them', async () => {
    const { k } = await mountScreen('hr_manager')
    let all = names(k)
    for (const write of ['Clone framework', 'Create framework', 'More ways to create a framework']) assert.ok(all.includes(write), `"${write}" is drawn`)

    // "Edit in role requirements" belongs to the matrix tab, so the person has to open that tab to be drawn it.
    assert.ok(!all.includes('Edit in role requirements'), 'not on Framework structure, where the screen opens')
    await openTab(k, 'Role mapping matrix (view)')
    assert.ok(names(k).includes('Edit in role requirements'), '"Edit in role requirements" is drawn on the matrix tab')

    await openTab(k, 'Framework structure')
    assert.ok(names(k).includes('Add framework'))

    await openTab(k, 'Proficiency scale')
    assert.ok(names(k).includes('Reword level 1'))

    await openTab(k, 'Workflow & review')
    all = names(k)
    for (const write of ['Approve', 'Reject', 'Bulk approve']) assert.ok(all.includes(write), `"${write}" is drawn`)
  })
})

describe('everything that deletes or rejects asks first', () => {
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

  it('rejecting a mapping change asks; Cancel sends nothing; the red button sends the one rejection', async () => {
    const { k, calls } = await mountScreen('hr_manager')
    await openTab(k, 'Workflow & review')
    await k.click(k.withText('Reject')!)
    await k.tick(60)

    assert.match(alertDialog(k)?.textContent ?? '', /Reject the mapping change for “Analyst”\?/)
    assert.deepEqual(calls.reviewActions, [], 'asking is not rejecting')
    await k.click(k.withText('Cancel', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.reviewActions, [], 'Cancel sends nothing')

    await k.click(k.withText('Reject')!)
    await k.tick(60)
    await k.click(k.withText('Reject', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.reviewActions, ['reject:5'])
  })

  it('approving does not ask (it destroys nothing)', async () => {
    const { k, calls } = await mountScreen('hr_manager')
    await openTab(k, 'Workflow & review')
    await k.click(k.withText('Approve')!)
    await k.tick(60)
    assert.ok(!alertDialog(k))
    assert.deepEqual(calls.reviewActions, ['approve:5'])
  })
})

describe('"Use for a role" is for an active framework only (P1, request R2b)', () => {
  it('is drawn for the active one, and beside the draft says why instead', async () => {
    const { k } = await mountScreen('hr_manager')
    await openTab(k, 'Framework structure')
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
    await openTab(k, 'Framework structure')
    assert.ok(k.one('[data-testid="default-levels"]'), 'the panel is on the Framework structure tab')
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
    await openTab(k, 'Framework structure')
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
    assert.deepEqual(iconOnlyNow(), [], 'no button without an accessible name where the screen opens (Framework structure)')
    assert.ok(k.one('[data-testid="default-levels"]'), 'and that is the tab that was checked')

    await openTab(k, 'Role mapping matrix (view)')
    assert.deepEqual(iconOnlyNow(), [], 'nor on the matrix tab, where the screen used to open')

    await openTab(k, 'Framework structure')
    const row = k.all('div[role="button"]').find((r) => r.textContent?.includes('Analytics model'))!
    assert.equal(row.getAttribute('tabindex'), '0', 'a tree row takes the keyboard')
    await k.press('Enter', row)
    await k.tick(40)
    assert.equal(row.getAttribute('aria-expanded'), 'true', 'Enter opens it, as a click does')
  })
})
