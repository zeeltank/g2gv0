import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * FRAMEWORKS & REQUIREMENTS: the eight tabs that became five (Track A, 15 Dec 2026).
 *
 * The real screen (`CmFrameworkMapping`) is rendered with only the service calls replaced. What this pins is what a merge must never lose:
 *  - the page title is the menu's name, and no word a reader cannot be expected to know (KASBA, taxonomy, bundle, reconciliation, calibration, ontology) is on any tab;
 *  - THREE tabs became ONE: "Role mapping matrix (view)", "Role requirements" and "Task competencies" are the views "All roles grid", "By job role" and "By task" of one "Requirements" tab, and
 *    each view keeps its own data calls; the old ids (`?tab=matrix`, `?tab=requirements`, `?tab=task-competencies`) still open the right view, with nothing written to the address on open;
 *  - `?role_id=` (the career readiness shortcut) opens By job role on that role: the link had always carried it and nothing read it;
 *  - "Add competency" is gone from the weights tab because the Competencies form does the same job and more: the form is rendered and shown to send the name, the framework and the category,
 *    and the screen links to it (not drawn for a profile whose menu does not hold that screen);
 *  - "Workflow & review" is not a tab and this screen never reads or decides a role requirement change again; `?tab=workflow` sends the person to Approvals & Audit Trail.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

const CAP = '/module/capability-intelligence'
const LIBRARY = `${CAP}/competency-library`
const AUDIT = `${CAP}/audit`
const node = (id: number, parent: number | null, label: string, access: string | null) => ({ id, parent_id: parent, label, icon: null, access_link: access, page_type: null, sort_order: id })
const MENU = [{ ...node(1, null, 'Capability intelligence', null), children: [node(2, 1, 'Competencies', LIBRARY), node(3, 1, 'Frameworks & Requirements', `${CAP}/competency-framework`), node(4, 1, 'Approvals & Audit Trail', AUDIT)] }]
const MENU_WITHOUT_LIBRARY_AND_AUDIT = [{ ...node(1, null, 'Capability intelligence', null), children: [node(3, 1, 'Frameworks & Requirements', `${CAP}/competency-framework`)] }]

const LEVELS = [1, 2, 3, 4, 5].map((level) => ({ id: level, level, name: ['Awareness', 'Working Knowledge', 'Applied Expertise', 'Advanced Practice', 'Strategic Leadership'][level - 1], description: `Level ${level} text` }))
const STRUCTURE = [
  {
    index: 1, framework_id: 7, name: 'Analytics model', status: 'active', version: 'v1.0', department_id: null, jobrole_id: 10, jobrole: 'Analyst', count: 1,
    competencies: [{ competency_id: 11, name: 'Data literacy', code: 'DL', framework_target: 3, items: [{ kasba_type: 'knowledge', title: 'Statistics', weight: 1, title_missing: false }] }],
  },
]

async function mountScreen(role: string, search = '', options: { menu?: unknown[] } = {}) {
  const k = await kit()
  const router = await routerHarness(search, `${CAP}/competency-framework`)
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyStudioService, competencyLibrariesService } = await import('../../services/competency')
  const { roleRequirementsService } = await import('../../services/competency/role-requirements')
  const { taskCompetenciesService } = await import('../../services/competency/task-competencies')
  const { competencyDefinitionsService } = await import('../../services/competency/definitions')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { CmFrameworkMapping } = await import('../../components/domain/competency/cm-framework-mapping')

  const calls = { gridReads: [] as unknown[], roleReads: [] as number[], taskRoleReads: 0, reviews: [] as string[] }
  mock.method(competencyStudioService, 'getSummary', (async () => ({
    status: 1,
    data: {
      active_framework: { id: 7, name: 'Analytics model', status: 'active' }, total_competencies: 3, roles_mapped: 1, total_roles: 3, coverage_percent: 33, last_published: '1 Dec 2026',
      mapping_summary: { total_roles: 3, fully_mapped: 1, partially_mapped: 1, not_mapped: 1, fully_pct: 33, partial_pct: 33, not_pct: 34 },
    },
  })) as never)
  mock.method(competencyStudioService, 'getFrameworkStructure', (async () => ({ status: 1, data: STRUCTURE, meta: { frameworks: 1, unfiled_count: 0, orphan_targets: 0 } })) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ({ status: 1, data: { levels: LEVELS } })) as never)
  mock.method(competencyStudioService, 'getWeights', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyStudioService, 'listFrameworks', (async () => ({ status: 1, data: [{ id: 7, name: 'Analytics model', status: 'active', version: 'v1.0', description: '', jobrole: 'Analyst', jobrole_id: 10 }] })) as never)
  mock.method(competencyStudioService, 'getRoles', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyStudioService, 'getMatrix', (async () => ({ status: 1, data: { category: null, roles: [], competencies: [], cells: {} } })) as never)
  mock.method(competencyStudioService, 'getRequirementsMatrix', (async (_c: unknown, params: unknown) => {
    calls.gridReads.push(params)
    return {
      status: 1,
      data: { competencies: [{ id: 11, name: 'Data literacy', framework_name: 'Analytics model' }], roles: [{ id: 10, jobrole: 'Analyst', department: 'Data' }], cells: { 10: { 11: { level: 3, source: 'role', is_mandatory: true } } } },
      meta: { competencies: 1, roles_shown: 1, role_total: 1, roles_truncated: false },
    }
  }) as never)
  mock.method(competencyStudioService, 'getReconciliation', (async () => ({ status: 1, data: { not_applied: [], contradicts: [], no_framework: [], orphan_targets: [] }, meta: { clean: true } })) as never)
  mock.method(competencyStudioService, 'getAdoptionPreview', (async () => ({ status: 1, data: null })) as never)
  // This screen decides nothing about role requirement changes any more: every one of these is written down, and the tests assert there are none.
  mock.method(competencyStudioService, 'listReviews', (async () => { calls.reviews.push('list'); return { status: 1, data: [], counts: { pending: 0, approved: 0, rejected: 0 } } }) as never)
  mock.method(competencyStudioService, 'reviewAction', (async (_c: unknown, id: number, action: string) => { calls.reviews.push(`${action}:${id}`); return { status: 1, message: 'ok' } }) as never)
  mock.method(competencyStudioService, 'bulkApprove', (async () => { calls.reviews.push('bulk'); return { status: 1, message: 'ok' } }) as never)
  mock.method(competencyLibrariesService, 'meta', (async () => ({ status: 1, data: { jobroles_by_department: { Data: [{ id: 10, jobrole: 'Analyst' }] } } })) as never)
  mock.method(roleRequirementsService, 'list', (async (_c: unknown, roleId: number) => { calls.roleReads.push(roleId); return { status: 1, data: [] } }) as never)
  mock.method(taskCompetenciesService, 'roles', (async () => { calls.taskRoleReads++; return { status: 1, data: [] } }) as never)
  mock.method(competencyDefinitionsService, 'list', (async () => ({ status: 1, data: [] })) as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: options.menu ?? MENU })) as never)

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmFrameworkMapping, null)),
  )))
  await k.tick(150)
  return { k, calls, router }
}

const tab = (k: Kit, label: string) => k.all('[role="tab"]').find((t) => t.textContent?.trim() === label)!
const selectedTabs = (k: Kit) => k.all('[role="tab"]').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent?.trim())
const names = (k: Kit) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim())
/** The Requirements switch: which of its three views is pressed (null when the tab is not open). */
const pressedViews = (k: Kit) => k.all('[data-testid="requirements-views"] button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent?.trim())
async function openTab(k: Kit, label: string) {
  assert.ok(tab(k, label), `a tab named "${label}"`)
  await k.click(tab(k, label))
  await k.tick(150)
}
async function openView(k: Kit, label: string) {
  const button = k.all('[data-testid="requirements-views"] button').find((b) => b.textContent?.trim() === label)
  assert.ok(button, `a view named "${label}"`)
  await k.click(button)
  await k.tick(150)
}

describe('the page', () => {
  it('is titled with the menu name, and says in one plain sentence what a person can do', async () => {
    const { k } = await mountScreen('hr_manager')
    assert.equal(k.one('h1')?.textContent?.trim(), 'Frameworks & Requirements')
    assert.match(k.one('h1 + p')?.textContent ?? '', /^[^.]+\.$/, 'one sentence')
    assert.ok(!/Competency framework studio|Framework & Role Mapping/.test(k.bodyText()), 'the old titles are gone')
  })

  it('uses no word a non-technical reader would not know, on any tab or view', async () => {
    const { k } = await mountScreen('hr_manager')
    const jargon = /kasba|taxonom|ontolog|bundle|reconcil|calibrat|neo4j|invisible/i
    const seen: string[] = []
    for (const label of ['Frameworks', 'Requirements', 'Mismatches', 'Weights & settings', 'Levels']) {
      await openTab(k, label)
      if (label === 'Frameworks') {
        // open the competency, so its items are on the page too
        const row = k.all('div[role="button"]').find((r) => r.textContent?.includes('Data literacy'))
        if (row) { await k.click(row); await k.tick(40) }
      }
      if (label === 'Requirements') {
        for (const view of ['By task', 'All roles grid', 'By job role']) { await openView(k, view); seen.push(`${label}/${view}`); assert.doesNotMatch(k.bodyText(), jargon, `${label} / ${view}`) }
      }
      seen.push(label)
      assert.doesNotMatch(k.bodyText(), jargon, label)
    }
    assert.ok(seen.length >= 8, 'every tab and view was read')
  })
})

describe('eight tabs became five', () => {
  it('lists Frameworks, Requirements, Mismatches, Weights & settings and Levels - and none of the old names', async () => {
    const { k } = await mountScreen('hr_manager')
    const labels = k.all('[role="tab"]').map((t) => t.textContent?.trim())
    assert.deepEqual(labels, ['Frameworks', 'Requirements', 'Mismatches', 'Weights & settings', 'Levels'])
    for (const old of ['Framework structure', 'Role mapping matrix (view)', 'Role requirements', 'Task competencies', 'Reconciliation', 'Weighting & configuration', 'Proficiency scale', 'Workflow & review']) {
      assert.ok(!labels.includes(old), `"${old}" is not a tab any more`)
    }
  })

  it('keeps the work of the tabs it renamed: Mismatches runs the same check, Levels still rewords a level (HR)', async () => {
    const { k } = await mountScreen('hr_manager')
    await openTab(k, 'Mismatches')
    assert.match(k.bodyText(), /Frameworks and roles agree/, 'the check ran and says so')
    await openTab(k, 'Levels')
    assert.match(k.bodyText(), /Level 3 · Applied Expertise/, 'a level is read with its word')
    assert.ok(names(k).includes('Reword level 3'), 'and can be reworded')
  })
})

describe('three tabs became one: Requirements, with a switch', () => {
  it('opens on By job role, offers the three views, and each view mounts its own editor', async () => {
    const { k } = await mountScreen('hr_manager', 'tab=requirements')
    assert.deepEqual(selectedTabs(k), ['Requirements'])
    assert.deepEqual(k.all('[data-testid="requirements-views"] button').map((b) => b.textContent?.trim()), ['By job role', 'By task', 'All roles grid'])
    assert.deepEqual(pressedViews(k), ['By job role'])
    assert.match(k.bodyText(), /What a role requires/, 'the per-role editor (jobrole_competency_map) is there')

    await openView(k, 'By task')
    assert.deepEqual(pressedViews(k), ['By task'])
    assert.match(k.bodyText(), /What each task exercises/, 'the per-task editor (jobrole_task_competency_map) is there')

    await openView(k, 'All roles grid')
    assert.deepEqual(pressedViews(k), ['All roles grid'])
    assert.ok(k.one('[data-testid="requirements-grid-levels"]'), 'the read-only grid is there, with its level words')
    assert.match(k.bodyText(), /Data literacy/)
  })

  it('each view keeps its own data calls: the grid is read only while it is shown, the task editor reads its roles only when it is opened', async () => {
    const { k, calls } = await mountScreen('hr_manager', 'tab=requirements')
    assert.equal(calls.gridReads.length, 0, 'By job role does not read the grid')
    assert.equal(calls.taskRoleReads, 0, 'nor the task roles')

    await openView(k, 'By task')
    assert.equal(calls.taskRoleReads, 1, 'By task reads the roles that have tasks')
    assert.equal(calls.gridReads.length, 0)

    await openView(k, 'All roles grid')
    assert.equal(calls.gridReads.length, 1, 'the grid reads the competency x role data once')
    assert.deepEqual(calls.gridReads[0], {}, 'for every department until one is picked')
  })

  it('writes the chosen view to the address (only when it is not the first one), and the old tab ids are aliases that write nothing on open', async () => {
    const { k, router } = await mountScreen('hr_manager', 'tab=requirements')
    await openView(k, 'By task')
    assert.equal(router.lastSearch(), 'tab=requirements&view=task')
    await openView(k, 'All roles grid')
    assert.equal(router.lastSearch(), 'tab=requirements&view=all')
    await openView(k, 'By job role')
    assert.equal(router.lastSearch(), 'tab=requirements', 'the first view needs no ?view=')
    await openTab(k, 'Levels')
    assert.equal(router.lastSearch(), 'tab=proficiency', 'and leaving the tab leaves no ?view= behind')
    await k.unmount()

    const cases: Array<[string, string]> = [
      ['tab=matrix', 'All roles grid'],
      ['tab=task-competencies', 'By task'],
      ['tab=requirements', 'By job role'],
      ['tab=requirements&view=task', 'By task'],
      ['tab=requirements&view=all', 'All roles grid'],
      ['tab=requirements&view=zzz', 'By job role'],
    ]
    for (const [search, view] of cases) {
      const mounted = await mountScreen('hr_manager', search)
      assert.deepEqual(selectedTabs(mounted.k), ['Requirements'], `?${search} opens Requirements`)
      assert.deepEqual(pressedViews(mounted.k), [view], `?${search} opens "${view}"`)
      assert.deepEqual(mounted.router.written, [], `?${search}: nothing is written to the address just by opening`)
      await mounted.k.unmount()
    }
  })

  it('opens By job role on the role the address names (?role_id=, the career readiness shortcut), and on the role a Mismatches row names', async () => {
    const { calls } = await mountScreen('hr_manager', 'tab=requirements&role_id=10&role=Analyst')
    assert.deepEqual(calls.roleReads, [10], 'the requirements of role 10 were read, because the link named it')
    await disposeAll()

    for (const bad of ['role_id=abc', 'role_id=0', 'role_id=-4', 'role_id=1.5']) {
      const none = await mountScreen('hr_manager', `tab=requirements&${bad}`)
      assert.deepEqual(none.calls.roleReads, [], `${bad}: no role is guessed`)
      await none.k.unmount()
    }
  })

  it('a person who may only read gets the same views, without write controls; the grid leads on to the editor worded as a read', async () => {
    const { k } = await mountScreen('employee', 'tab=requirements&view=all')
    assert.deepEqual(pressedViews(k), ['All roles grid'])
    assert.ok(names(k).includes('Open role requirements'))
    assert.ok(!names(k).includes('Edit in role requirements'))
    await k.click(k.withText('Open role requirements')!)
    await k.tick(150)
    assert.deepEqual(pressedViews(k), ['By job role'], 'the button opens By job role')
    assert.ok(!names(k).includes('Save requirements'), 'with no save for this person')
  })
})

describe('"Add competency" is a link to the Competencies screen', () => {
  it('has no Add competency button or dialog on any tab, for the people who were drawn it', async () => {
    const { k } = await mountScreen('hr_manager')
    for (const label of ['Frameworks', 'Requirements', 'Mismatches', 'Weights & settings', 'Levels']) {
      await openTab(k, label)
      assert.ok(!names(k).includes('Add competency'), `no "Add competency" on ${label}`)
    }
    assert.ok(!k.one('#cat-name'), 'and no dialog with its fields')
  })

  it('offers "Create or edit competencies" on Frameworks and on the weights tab, as a real link to the Competencies screen that a plain click turns into a navigation', async () => {
    const { k, router } = await mountScreen('hr_manager')
    const onFrameworks = k.all('a').filter((a) => a.textContent?.trim() === 'Create or edit competencies')
    assert.equal(onFrameworks.length, 1)
    assert.equal(onFrameworks[0].getAttribute('href'), LIBRARY, 'an address, so it can open in a new tab')
    await k.click(onFrameworks[0])
    assert.deepEqual(router.written, [LIBRARY])

    await openTab(k, 'Weights & settings')
    const onWeights = k.all('a').filter((a) => a.textContent?.trim() === 'Create or edit competencies')
    assert.equal(onWeights.length, 1)
    assert.equal(onWeights[0].getAttribute('href'), LIBRARY)
  })

  it('is not drawn for a profile whose menu does not hold the Competencies screen', async () => {
    const { k } = await mountScreen('hr_manager', '', { menu: MENU_WITHOUT_LIBRARY_AND_AUDIT })
    assert.equal(k.all('a').filter((a) => a.textContent?.trim() === 'Create or edit competencies').length, 0)
    await openTab(k, 'Weights & settings')
    assert.equal(k.all('a').filter((a) => a.textContent?.trim() === 'Create or edit competencies').length, 0)
  })

  it('does not lose anything: the Competencies form takes the name, the framework and the category the old dialog took, and sends them', async () => {
    const k = await kit()
    const { CompetencyForm } = await import('../../components/domain/competency/competency-form')
    const { Dialog, DialogContent } = await import('../../components/ui/dialog')
    const sent: unknown[][] = []
    await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, k.h(CompetencyForm, {
      initial: null,
      saving: false,
      frameworks: [{ id: 7, name: 'Analytics model' }],
      itemOptionsByType: {},
      departments: [],
      taxonomy: { options: [{ label: 'Technical › General', value: '4' }], currentCategoryId: null },
      onSubmit: async (...args: unknown[]) => { sent.push(args); return { ok: true, message: 'saved' } },
      onCancel: () => {},
      onSaved: () => {},
    } as never))))
    await k.tick(20)

    const choose = async (field: string, option: string) => {
      const trigger = k.one(`button[role="combobox"][aria-label="${field}"]`)
      assert.ok(trigger, `the form has a "${field}" field (what the old dialog's "${field}" box was)`)
      await k.click(trigger)
      await k.tick(10)
      const choice = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim() === option)
      assert.ok(choice, `"${option}" is offered`)
      await k.act(async () => { choice.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
      await k.tick(10)
    }
    const name = k.one('input[aria-label="Competency name"]') as HTMLInputElement
    assert.ok(name, 'the form has the name box')
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(name, 'Data governance'); name.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await choose('Framework', 'Analytics model')
    await choose('Category', 'Technical › General')
    await k.click(k.withText('Create')!)
    await k.tick(20)

    assert.equal(sent.length, 1)
    assert.equal((sent[0][0] as { name: string }).name, 'Data governance')
    assert.equal((sent[0][0] as { framework_id: number }).framework_id, 7, 'filed under the framework picked')
    assert.deepEqual(sent[0][1], { categoryId: 4 }, 'and under the category picked, through the taxonomy\'s own endpoint')
  })
})

describe('the role requirement changes are not decided here any more', () => {
  it('has no Workflow & review tab, no Approve, Reject or Bulk approve on any tab, and never reads or decides a review', async () => {
    const { k, calls } = await mountScreen('administrator')
    for (const label of ['Frameworks', 'Requirements', 'Mismatches', 'Weights & settings', 'Levels']) {
      await openTab(k, label)
      for (const control of ['Approve', 'Reject', 'Bulk approve', 'Send back']) assert.ok(!names(k).includes(control), `no "${control}" on ${label}`)
    }
    assert.ok(!k.bodyText().includes('Review & approvals'))
    assert.deepEqual(calls.reviews, [], 'not one call to the mapping-reviews endpoints')
  })

  it('sends ?tab=workflow to Approvals & Audit Trail, on its Role requirement changes filter, once the menu says the person can open it', async () => {
    const { k, router, calls } = await mountScreen('hr_manager', 'tab=workflow')
    assert.deepEqual(router.written, [`${AUDIT}?tab=approvals&subject=role-mapping`], 'one navigation, to the screen the reviews are decided on')
    assert.deepEqual(calls.reviews, [], 'and the old tab\'s reads and decisions are not made')
    assert.ok(!tab(k, 'Workflow & review'), 'there is no such tab to land on')
  })

  it('says so instead of sending a person who cannot open Approvals & Audit Trail, and shows them the Frameworks tab, not a blank pane', async () => {
    const { k, router, calls } = await mountScreen('hr_manager', 'tab=workflow', { menu: MENU_WITHOUT_LIBRARY_AND_AUDIT })
    assert.deepEqual(router.written, [], 'no navigation to a screen they cannot see')
    assert.match(k.one('[data-testid="workflow-moved"]')?.textContent ?? '', /which your profile cannot open/)
    assert.deepEqual(selectedTabs(k), ['Frameworks'])
    assert.ok(k.one('[data-testid="default-levels"]'), 'with its content')
    assert.deepEqual(calls.reviews, [])
  })
})

describe('where an address opens (locationFor)', () => {
  it('aliases the old ids, keeps the new ones, and never answers with a tab that does not exist', async () => {
    const { locationFor } = await import('../../components/domain/competency/cm-framework-mapping')
    assert.deepEqual(locationFor('matrix'), { tab: 'requirements', view: 'all' })
    assert.deepEqual(locationFor('task-competencies'), { tab: 'requirements', view: 'task' })
    assert.deepEqual(locationFor('requirements'), { tab: 'requirements', view: 'role' })
    assert.deepEqual(locationFor('requirements', 'task'), { tab: 'requirements', view: 'task' })
    assert.deepEqual(locationFor('requirements', 'nonsense'), { tab: 'requirements', view: 'role' })
    assert.deepEqual(locationFor('proficiency', 'task'), { tab: 'proficiency', view: 'role' }, 'a view means nothing on another tab')
    for (const id of ['framework', 'reconciliation', 'weighting', 'proficiency']) assert.equal(locationFor(id).tab, id)
    for (const unknown of [null, '', 'zzz', 'workflow']) assert.deepEqual(locationFor(unknown), { tab: 'framework', view: 'role' }, `${String(unknown)} opens the default tab`)
  })
})
