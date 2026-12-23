import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const CAP = '/module/capability-intelligence'

const NOTE: ResolvedField = {
  id: 94,
  key: 'framework_owner_note',
  label: 'Framework owner note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
}

const LEVELS = [1, 2, 3, 4, 5].map((level) => ({ id: level, level, name: `Level ${level}`, description: `Level ${level} text` }))
const FRAMEWORK = { id: 7, name: 'Analytics model', status: 'active', version: 'v1.0', description: '', jobrole: 'Analyst', jobrole_id: 10 }

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

/** The real Frameworks & Requirements screen: only the reads are replaced, so the framework save really goes out as a request the test can read. */
async function openScreen(opts: { canManage?: boolean; put?: unknown } = {}) {
  const screen = await screenKit({
    pathname: `${CAP}/competency-framework`,
    respond: (call) => {
      if (call.path.includes('/field-settings/resolve/s_competency_frameworks/create')) return { success: true, message: 'ok', data: { entity: 's_competency_frameworks', surface: 'create', can_manage: opts.canManage !== false, fields: [NOTE] } }
      if (call.path.includes('/field-settings/resolve/s_competency_frameworks/edit')) return { success: true, message: 'ok', data: { entity: 's_competency_frameworks', surface: 'edit', can_manage: opts.canManage !== false, fields: [{ ...NOTE, value: 'Old note' }] } }
      if (call.path.endsWith('/competency/frameworks') && call.method === 'POST') return { status: 1, message: 'Framework created successfully', data: { id: 8 } }
      if (call.path.endsWith('/competency/frameworks/7') && call.method === 'PUT') return opts.put ?? { status: 1, message: 'Framework updated successfully', data: { id: 7 } }
      return { status: 1, message: 'ok', data: [] }
    },
  })
  const { competencyStudioService, competencyLibrariesService } = await import('../../services/competency')
  const { roleRequirementsService } = await import('../../services/competency/role-requirements')
  const { taskCompetenciesService } = await import('../../services/competency/task-competencies')
  const { competencyDefinitionsService } = await import('../../services/competency/definitions')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const { CmFrameworkMapping } = await import('../../components/domain/competency/cm-framework-mapping')

  mock.method(competencyStudioService, 'getSummary', (async () => ({
    status: 1,
    data: {
      active_framework: { id: 7, name: 'Analytics model', status: 'active' }, total_competencies: 3, roles_mapped: 1, total_roles: 3, coverage_percent: 33, last_published: '1 Dec 2026',
      mapping_summary: { total_roles: 3, fully_mapped: 1, partially_mapped: 1, not_mapped: 1, fully_pct: 33, partial_pct: 33, not_pct: 34 },
    },
  })) as never)
  mock.method(competencyStudioService, 'getFrameworkStructure', (async () => ({ status: 1, data: [], meta: { frameworks: 1, unfiled_count: 0, orphan_targets: 0 } })) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ({ status: 1, data: { levels: LEVELS } })) as never)
  mock.method(competencyStudioService, 'getWeights', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyStudioService, 'listFrameworks', (async () => ({ status: 1, data: [FRAMEWORK] })) as never)
  mock.method(competencyStudioService, 'getRoles', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyStudioService, 'getMatrix', (async () => ({ status: 1, data: { category: null, roles: [], competencies: [], cells: {} } })) as never)
  mock.method(competencyStudioService, 'getRequirementsMatrix', (async () => ({ status: 1, data: { competencies: [], roles: [], cells: {} }, meta: { competencies: 0, roles_shown: 0, role_total: 0, roles_truncated: false } })) as never)
  mock.method(competencyStudioService, 'getReconciliation', (async () => ({ status: 1, data: { not_applied: [], contradicts: [], no_framework: [], orphan_targets: [] }, meta: { clean: true } })) as never)
  mock.method(competencyStudioService, 'getAdoptionPreview', (async () => ({ status: 1, data: null })) as never)
  mock.method(competencyStudioService, 'listReviews', (async () => ({ status: 1, data: [], counts: { pending: 0, approved: 0, rejected: 0 } })) as never)
  mock.method(competencyLibrariesService, 'meta', (async () => ({ status: 1, data: { jobroles_by_department: {} } })) as never)
  mock.method(roleRequirementsService, 'list', (async () => ({ status: 1, data: [] })) as never)
  mock.method(taskCompetenciesService, 'roles', (async () => ({ status: 1, data: [] })) as never)
  mock.method(competencyDefinitionsService, 'list', (async () => ({ status: 1, data: [] })) as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: [] })) as never)

  const user = { id: '28', email: 'a@b.c', name: 'Person', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(CmFrameworkMapping, null)), 150)
  return screen
}

type Screen = Awaited<ReturnType<typeof openScreen>>

const button = (screen: Screen, name: string) => screen.k.all('button').find((b) => (b.getAttribute('aria-label') ?? textOf(b)) === name || textOf(b) === name)

function noteInput(screen: Screen) {
  const label = screen.k.all('label').map((l) => l as HTMLLabelElement).find((l) => textOf(l).startsWith(NOTE.label))
  return screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === label?.htmlFor)
}

describe('competency framework custom fields', () => {
  it('shows the shared custom section in the existing Create framework dialog and sends its answer with the framework', async () => {
    const screen = await openScreen()
    const create = button(screen, 'Create framework')
    assert.ok(create, 'the existing Create framework action is drawn')
    await screen.k.click(create)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the framework custom field')
    assert.ok(screen.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), 'a person who may manage fields is shown the link to Field settings')
    await typeInto(screen.k, screen.k.one('#fw-name')!, 'Sales capability model')
    await typeInto(screen.k, noteInput(screen)!, 'Owner note')

    await screen.k.click(button(screen, 'Create')!)
    await waitFor(screen.k, () => screen.to('/competency/frameworks').some((call) => call.method === 'POST'), 'the framework save')
    const request = screen.to('/competency/frameworks').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '94': 'Owner note' })
    assert.equal((request.body as { name?: unknown }).name, 'Sales capability model')
  })

  it('does not send a framework while a required custom answer is empty', async () => {
    const screen = await openScreen()
    await screen.k.click(button(screen, 'Create framework')!)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the framework custom field')
    await typeInto(screen.k, screen.k.one('#fw-name')!, 'Sales capability model')

    await screen.k.click(button(screen, 'Create')!)
    await screen.k.tick(100)

    assert.equal(screen.to('/competency/frameworks').some((call) => call.method === 'POST'), false, 'the request was not sent')
    assert.ok(textOf(screen.k.all('[role="dialog"]')[0]).includes('This field is required.'), 'the missing answer is named beside its field')
  })

  it('sends a changed answer with the edit and says so when the answers could not be saved', async () => {
    const screen = await openScreen({ put: { status: 1, message: 'Framework updated successfully', data: { id: 7 }, custom_fields: { error: 'The write failed.' } } })
    const list = screen.k.all('button').find((b) => b.getAttribute('aria-label') === 'All frameworks')
    assert.ok(list, 'the existing list of frameworks is drawn')
    await screen.k.press('Enter', list)
    await waitFor(screen.k, () => button(screen, `Edit ${FRAMEWORK.name}`) !== undefined, 'the Edit action of a framework')
    await screen.k.click(button(screen, `Edit ${FRAMEWORK.name}`)!)

    await waitFor(screen.k, () => noteInput(screen)?.value === 'Old note', 'the stored answer')
    await typeInto(screen.k, noteInput(screen)!, 'New note')
    await screen.k.click(button(screen, 'Save')!)
    await waitFor(screen.k, () => screen.to('/competency/frameworks/7').some((call) => call.method === 'PUT'), 'the framework edit')

    const request = screen.to('/competency/frameworks/7').find((call) => call.method === 'PUT')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '94': 'New note' })
    await waitFor(screen.k, () => screen.k.bodyText().includes('Its custom fields were NOT saved: The write failed.'), 'the notice about the unsaved answers')
  })

  it('hides the Field settings link from a person who may not manage fields', async () => {
    const screen = await openScreen({ canManage: false })
    await screen.k.click(button(screen, 'Create framework')!)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the framework custom field')
    assert.equal(screen.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), false)
  })
})
