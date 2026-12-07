import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { DevelopmentPlan, PlanMetrics } from '../../services/competency/development-career'

/**
 * THE PLAN WORKSPACE, REAL, FOR EACH ROLE (UI-1, 7 Dec 2026; owner decisions 3, 4, 5 and 6).
 *
 * Plans, plan actions and learning assignments are written by the people managers (`subject:people_managers`: administrator, HR, reporting manager, department head); career paths by the
 * HR and administrator roles (the matrix lock). The workspace used to draw "Create development plan", "Create career path" and "Assign learning" for everybody, a row menu of writes on every
 * plan and a Delete that asked nothing of the menu itself. Here the real workspace is rendered as an executive (reads), a reporting manager (plans and learning, not paths) and an HR manager
 * (all), with only the service calls replaced by fakes in the shape the back end sends. The same render proves the two numbers that used to lie: the ring draws what it says and a flat
 * count has no arrow.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const METRICS: PlanMetrics = {
  active_plans: 4, active_plans_delta: 0, in_progress: 2, in_progress_percent: 50, completed: 3, completed_delta: 0, career_paths: 2, career_paths_delta: 0,
  learning_assigned: 5, learning_delta: 0, total_plans: 7, overdue: 0, on_hold: 0, pending_approval: 0,
}

const PLAN: DevelopmentPlan = {
  id: 5, title: 'Leadership plan', user_id: 63, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-63', jobrole: 'Full Stack Developer', department_id: 1, department: 'Engineering',
  status: 'active', status_label: 'In Progress', progress: 40, start_date: null, due_date: null, start_date_label: null, due_date_label: null, approver_id: 28, owner_name: 'Scholar Clone',
  owner_initials: 'SC', approval_status: 'approved', competency_id: null, framework_id: null, career_path_id: null, completed_at: null,
}

async function mountWorkspace(role: string, metrics: Partial<PlanMetrics> = {}) {
  const k = await kit()
  const router = await routerHarness('', '/module/talent-management/development-and-career-paths')
  // `require`, not `import()`: the screen's hooks load the CommonJS build of these, and a second copy would be a second context (as in archived-picker.test.tsx).
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { developmentCareerService, competencyCommandCenterService } = await import('../../services/competency')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { CmDevelopmentCareer } = await import('../../components/domain/competency/cm-development-career')

  const writes: string[] = []
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: [] })) as never)
  mock.method(competencyCommandCenterService, 'getFilters', (async () => ({ status: 1, data: { departments: [] } })) as never)
  mock.method(developmentCareerService, 'getMetrics', (async () => ({ status: 1, data: { ...METRICS, ...metrics } })) as never)
  mock.method(developmentCareerService, 'getOwners', (async () => ({ status: 1, data: [] })) as never)
  mock.method(developmentCareerService, 'getEmployees', (async () => ({ status: 1, data: [] })) as never)
  mock.method(developmentCareerService, 'listPlans', (async () => ({ status: 1, data: [PLAN], pagination: { page: 1, per_page: 10, total: 1, last_page: 1 } })) as never)
  mock.method(developmentCareerService, 'listCareerPaths', (async () => ({
    status: 1,
    data: [{ id: 3, name: 'Engineering path', status: 'active', roles: ['Developer', 'Lead'], step_count: 2, linked_plans: 1, created_at: '1 Dec 2026', requirements_summary: null }],
  })) as never)
  mock.method(developmentCareerService, 'listLearning', (async () => ({
    status: 1,
    data: [{ id: 9, course_name: 'Data basics', course_type: 'Online', employee_name: 'Asha Rao', employee_initials: 'AR', assignment_type: 'Mandatory', status: 'Not Started', progress: 0, due_date_label: null, plan_title: null }],
    pagination: { page: 1, per_page: 10, total: 1, last_page: 1 },
  })) as never)
  mock.method(developmentCareerService, 'getExplorer', (async () => ({ status: 1, data: null })) as never)
  mock.method(developmentCareerService, 'deletePlan', (async () => { writes.push('deletePlan'); return { status: 1, message: 'Deleted' } }) as never)

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmDevelopmentCareer, null)),
  )))
  await k.tick(80)
  return { k, writes }
}

const names = (k: Awaited<ReturnType<typeof kit>>) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim())

async function openTab(k: Awaited<ReturnType<typeof kit>>, label: string) {
  await k.click(k.withText(label)!)
  await k.tick(60)
}

async function openRowMenu(k: Awaited<ReturnType<typeof kit>>, label: string) {
  const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === label)
  assert.ok(trigger, `a menu button named "${label}"`)
  await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
  await k.tick(20)
  return k.all('[role="menuitem"]').map((i) => i.textContent?.trim() ?? '')
}

describe('an executive, who reads plans and writes none', () => {
  it('is drawn no create or assign button on the header, and a plan menu with the details only', async () => {
    const { k } = await mountWorkspace('executive')
    assert.match(k.bodyText(), /Leadership plan/, 'the list is there')
    const all = names(k)
    for (const write of ['Create development plan', 'Create career path', 'Assign learning']) assert.ok(!all.includes(write), `no "${write}"`)
    assert.deepEqual(await openRowMenu(k, 'Actions for Leadership plan'), ['View details'])
  })

  it('has no writes on the Career paths and Learning assignments tabs either', async () => {
    const { k } = await mountWorkspace('executive')
    await openTab(k, 'Career paths')
    assert.match(k.bodyText(), /Engineering path/)
    assert.ok(!names(k).includes('New career path'))
    assert.deepEqual(await openRowMenu(k, 'Actions for Engineering path'), ['View in explorer'])

    await openTab(k, 'Learning assignments')
    assert.match(k.bodyText(), /Data basics/)
    assert.ok(!names(k).includes('Assign learning'))
    assert.ok(!names(k).includes('Actions for Data basics'), 'every item of that menu writes, so there is no menu')
  })
})

describe('a reporting manager, who writes plans and learning but not career paths', () => {
  it('is drawn the plan and learning buttons and not the career-path one', async () => {
    const { k } = await mountWorkspace('reporting_manager')
    const all = names(k)
    assert.ok(all.includes('Create development plan'))
    assert.ok(all.includes('Assign learning'))
    assert.ok(!all.includes('Create career path'))
    await openTab(k, 'Career paths')
    assert.ok(!names(k).includes('New career path'))
  })
})

describe('an HR manager, who writes everything here', () => {
  it('is drawn all three buttons and the full plan menu', async () => {
    const { k } = await mountWorkspace('hr_manager')
    const all = names(k)
    for (const write of ['Create development plan', 'Create career path', 'Assign learning']) assert.ok(all.includes(write), `"${write}" is offered`)
    assert.deepEqual(await openRowMenu(k, 'Actions for Leadership plan'), ['View details', 'Edit plan', 'Assign learning', 'Delete plan'])
  })

  it('asks before deleting a plan from the list: Cancel changes nothing, the destructive button deletes once', async () => {
    const { k, writes } = await mountWorkspace('hr_manager')
    await openRowMenu(k, 'Actions for Leadership plan')
    await k.click(k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Delete plan')!)
    await k.tick(40)
    assert.match(k.one('[role="alertdialog"]')?.textContent ?? '', /Delete “Leadership plan”\?/)
    assert.deepEqual(writes, [])
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(writes, [], 'Cancel changes nothing')

    await openRowMenu(k, 'Actions for Leadership plan')
    await k.click(k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Delete plan')!)
    await k.tick(40)
    await k.click(k.withText('Delete', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(writes, ['deletePlan'])
  })
})

describe('the two numbers that used to lie, on the real workspace', () => {
  it('draws the ring for 50 percent as half of its own circle', async () => {
    const { k } = await mountWorkspace('administrator', { in_progress: 2, in_progress_percent: 50 })
    const arc = k.all('[data-testid="ring"] circle')[1]
    assert.ok(arc, 'the ring is drawn')
    const circumference = 2 * Math.PI * Number(arc.getAttribute('r'))
    const drawn = Number(arc.getAttribute('stroke-dasharray')) - Number(arc.getAttribute('stroke-dashoffset'))
    assert.ok(Math.abs(drawn / circumference - 0.5) < 0.001, `half of the ring, not ${Math.round((drawn / circumference) * 100)} percent`)
    assert.equal(k.one('[data-testid="ring"]')?.getAttribute('aria-label'), '50 percent')
  })

  it('shows no arrow beside a number that did not change, and an arrow only beside one that did', async () => {
    const flat = await mountWorkspace('administrator')
    assert.equal(flat.k.all('[data-testid="trend"][data-trend="up"], [data-testid="trend"][data-trend="down"]').length, 0, 'four flat counts: no arrows')
    assert.equal(flat.k.all('[data-testid="trend"][data-trend="flat"]').length, 4)
    await disposeAll()
    const moved = await mountWorkspace('administrator', { completed_delta: 2 })
    assert.equal(moved.k.all('[data-testid="trend"][data-trend="up"]').length, 1)
    assert.equal(moved.k.all('[data-testid="trend"][data-trend="flat"]').length, 3)
  })
})
