/**
 * ONE FILTER ROW ON MOBILITY, ONBOARDING AND OFFBOARDING (round 2, 25 Dec 2026, track F2): the real screens in a fake browser, as HR, with a stand-in server (only `fetch` is replaced).
 *
 * What the owner asked: every Talent screen filters the same way (a row of labelled dropdowns, one "More filters" popover, "Clear filters" only while something is filtered), with no
 * drawer for filters. Pinned here, on one screen of each module:
 *   - the row has its search box and its labelled dropdowns, and the dead controls are gone ("Save View", "Saved views", "No Filters", the disabled Business Unit, the "Filters" button
 *     and the "Refine Exit Cases" / "More Filters" sheets, the eight status pills);
 *   - the search is sent once typing pauses, not on every keystroke, and each choice is sent at once, with the SAME request parameters the screen sent before;
 *   - a field of "More filters" applies at once and is counted on the button;
 *   - "Clear filters" appears only after a filter is set and clears the search, the dropdowns and "More filters" together;
 *   - the key figures of Offboarding still toggle a filter, and the Status dropdown shows it; the journey sheet of Onboarding has a row of its own without "More filters".
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { routerHarness } from '../signals/router-harness'
import { myTalentScreen, type Call } from './my-talent-kit'
import { buttonNamed, callsTo, mobilityList, ok, pageText, textOf, typeInto, type Answerer } from './my-test-kit'

/** Whatever screen was mounted: its fake browser is all the helpers below need. */
type Page = { k: Awaited<ReturnType<typeof kit>> }

/** What the old rows, sheets and pills said and the one row does not. */
const BANNED_WORDS = ['Save View', 'Saved views', 'No Filters', 'Business Unit', 'Refine Exit Cases', 'Apply filters', 'Reset all', 'Clear the search and department']

const comboOf = (t: Page, label: string) => t.k.one(`button[role="combobox"][aria-label="${label}"]`) as HTMLButtonElement | null
const rowOf = (t: Page, label: string) => t.k.one(`[role="group"][aria-label="${label}"]`)
const moreButton = (t: Page) => t.k.one('button[aria-label^="More filters"]')

/** Picks `text` in one of the row's dropdowns the way the other screen tests do (the list answers a pointer-down). */
async function choose(t: Page, label: string, text: string) {
  const trigger = comboOf(t, label)
  assert.ok(trigger, `the ${label} filter is in the row`)
  await t.k.click(trigger)
  await t.k.tick(10)
  const option = t.k.all('[role="option"]').find((candidate) => textOf(candidate) === text)
  assert.ok(option, `${text} is offered by ${label}: ${t.k.all('[role="option"]').map((candidate) => textOf(candidate)).join(' | ')}`)
  await t.k.act(async () => { option.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
}

/** Opens the "More filters" popover and returns it. */
async function openMore(t: Page) {
  const button = moreButton(t)
  assert.ok(button, 'there is a "More filters" button')
  await t.k.click(button)
  await t.k.tick(20)
  const popover = t.k.one('[role="dialog"][aria-label="More filters"]')
  assert.ok(popover, 'the popover is open')

  return popover
}

/** Sets a native field of the popover the way a person does: the control's own value setter, then the event React listens to. */
async function setField(t: Page, field: Element, value: string) {
  const proto = field.tagName === 'SELECT' ? t.k.w.HTMLSelectElement.prototype : t.k.w.HTMLInputElement.prototype
  await t.k.act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value)
    field.dispatchEvent(new t.k.w.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

/** The native control of a "More filters" field, found from its visible label. */
const fieldOf = (popover: Element, label: string): HTMLInputElement => {
  const name = Array.from(popover.querySelectorAll('label')).find((candidate) => (candidate.textContent ?? '').trim() === label)
  assert.ok(name, `${label} has a visible label`)
  const found = popover.ownerDocument.getElementById(name.getAttribute('for') ?? '')
  assert.ok(found, `the field of ${label} is in the popover`)

  return found as HTMLInputElement
}

function assertNoDeadControls(t: Page) {
  const text = pageText(t)
  for (const word of BANNED_WORDS) assert.ok(!text.includes(word), `"${word}" is gone`)
  assert.equal(buttonNamed(t, 'Filters'), null, 'no "Filters" button that opens a drawer')
}

// ── MOBILITY, the Overview tab ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Mobility: the filter row of the jobs list', () => {
  afterEach(cleanup)

  const PATH = '/module/talent-management/mobility-and-succession'
  const OVERVIEW = {
    kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
    charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
  }
  const job = (id: number, title: string) => ({
    id, job_id: `INT-2027-00${id}`, title, department_id: 11, department: 'Development', location: 'Surat Campus', grade: 'G2', job_type: 'Permanent',
    posted_on: '2026-12-10', deadline: '2027-01-31', hiring_manager_id: 3, hiring_manager_name: 'Meera Test', current_incumbent: null, vacancies: 1,
    relocation_required: 'No', description: 'Builds things.', status: 'Open', applications_count: 0,
  })
  const FILTERS = {
    departments: [{ value: '11', label: 'Development' }],
    employees: [],
    jobroles: [],
    locations: [{ value: 'Surat Campus', label: 'Surat Campus' }],
    grades: [{ value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }],
    job_types: [{ value: 'Permanent', label: 'Permanent' }],
    grade_ladder: [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: 'Executive' }],
  }

  const answer: Answerer = (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: FILTERS })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'GET /mobility/jobs') return mobilityList([job(101, 'Platform Engineer'), job(102, 'Data Analyst')])
    if (key === 'GET /org-locations') return ok({ status: 1, message: 'Success', data: [{ id: 4, name: 'Surat Campus', status: 1 }] })
    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])

    return null
  }

  async function mount() {
    const t = await harness({ pathname: PATH, session: { token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 5 }, delegate: answer })
    const router = await routerHarness('', PATH)
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
    const { MobilityCenter } = require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')
    const user = { id: '28', email: 'person@example.test', name: 'Test Person', role: 'hr_manager' }
    await t.k.render(router.wrap(t.k.h(QueryClientProvider, { client: t.client }, t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(MobilityCenter, null)))))
    await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/jobs').length > 0 && callsTo(t, 'GET', '/org-locations').length > 0, 'the screen', 80)
    await t.k.tick(60)

    return t
  }

  const jobs = (t: Awaited<ReturnType<typeof mount>>) => callsTo(t, 'GET', '/mobility/jobs')
  const last = (t: Awaited<ReturnType<typeof mount>>) => jobs(t)[jobs(t).length - 1].query

  it('is one row: the search, Department, Center and Status, "More filters", then the view switch and the sort; nothing dead', async () => {
    const t = await mount()
    const row = rowOf(t, 'Internal job filters')
    assert.ok(row, 'the row is drawn once, above the list')

    assert.ok(row.querySelector('input[type="search"][aria-label="Search jobs"]'), 'the search box comes first')
    for (const label of ['Department', 'Center', 'Status']) assert.ok(row.querySelector(`button[role="combobox"][aria-label="${label}"]`), `${label} is a labelled dropdown`)
    assert.equal(row.querySelector('button[role="combobox"][aria-label="Grade"]'), null, 'Grade and Job type are under "More filters"')
    assert.equal(row.querySelector('button[aria-label="More filters"]')?.textContent?.trim(), 'More filters')
    assert.equal(buttonNamed(t, 'Clear filters'), null, 'a quiet row has nothing to clear')

    const views = row.querySelector('[role="group"][aria-label="Jobs view"]')
    assert.deepEqual(Array.from(views?.querySelectorAll('button') ?? []).map((button) => textOf(button)), ['Table', 'Board', 'Timeline'])
    assert.ok(textOf(row).includes('Sort by:'), 'the sort is a labelled control at the right end')
    assert.equal(t.k.all('[role="group"][aria-label="Internal job filters"]').length, 1)
    assertNoDeadControls(t)
  })

  it('sends the search once typing pauses and every choice at once, with the same request parameters as before, and the first page again', async () => {
    const t = await mount()
    const before = jobs(t).length
    const box = t.k.one('input[type="search"][aria-label="Search jobs"]')!

    for (const typed of ['p', 'pl', 'pla']) await typeInto(t, box, typed)
    await t.k.tick(60)
    assert.equal(jobs(t).length, before, 'nothing is asked for while the person is still typing')
    await waitFor(t.k, () => jobs(t).length === before + 1, 'one request once typing paused', 60)
    assert.equal(last(t).get('search'), 'pla')

    await choose(t, 'Department', 'Development')
    await choose(t, 'Status', 'Open')
    await choose(t, 'Center', 'Surat Campus')
    await waitFor(t.k, () => last(t).get('location') === 'Surat Campus' && last(t).get('status') === 'Open', 'the three choices', 80)

    const asked = last(t)
    assert.deepEqual(
      Object.fromEntries(asked.entries()),
      { ...Object.fromEntries(asked.entries()), page: '1', search: 'pla', department: '11', location: 'Surat Campus', grade: 'All', job_type: 'All', status: 'Open' },
      'the parameters the screen has always sent: the department id, the center NAME, "All" for what is not chosen',
    )
    assert.ok(buttonNamed(t, 'Clear filters'), 'and now there is something to clear')
  })

  it('"More filters" applies at once and counts; "Clear filters" empties the search, the dropdowns and "More filters" together', async () => {
    const t = await mount()
    await typeInto(t, t.k.one('input[type="search"][aria-label="Search jobs"]')!, 'engineer')
    await waitFor(t.k, () => last(t).get('search') === 'engineer', 'the search', 60)
    await choose(t, 'Department', 'Development')

    const popover = await openMore(t)
    const grade = fieldOf(popover, 'Grade') as unknown as HTMLSelectElement
    assert.deepEqual(Array.from(grade.options).map((option) => option.textContent), ['All', 'G1 - Trainee', 'G2 - Executive'])
    await setField(t, grade, 'G2')
    await waitFor(t.k, () => last(t).get('grade') === 'G2', 'the list to be read for grade G2 at once', 60)
    assert.equal(moreButton(t)?.getAttribute('aria-label'), 'More filters, 1 applied')
    await setField(t, fieldOf(popover, 'Job type'), 'Permanent')
    await waitFor(t.k, () => last(t).get('job_type') === 'Permanent', 'the list to be read for the job type', 60)
    assert.equal(moreButton(t)?.getAttribute('aria-label'), 'More filters, 2 applied')
    assert.equal(last(t).get('page'), '1')

    await t.k.click(buttonNamed(t, 'Clear filters')!)
    await waitFor(t.k, () => last(t).get('grade') === 'All' && last(t).get('department') === 'All', 'the list to be read without a filter', 80)

    const cleared = last(t)
    for (const key of ['department', 'location', 'grade', 'job_type', 'status']) assert.equal(cleared.get(key), 'All', key)
    assert.ok(!cleared.get('search'), 'the search is empty')
    assert.equal((t.k.one('input[type="search"][aria-label="Search jobs"]') as HTMLInputElement).value, '', 'and the box shows it')
    assert.equal(comboOf(t, 'Department')?.textContent?.trim(), 'All')
    assert.equal(moreButton(t)?.getAttribute('aria-label'), 'More filters', 'the count is gone')
    assert.equal(buttonNamed(t, 'Clear filters'), null, 'and so is the button')
  })
})

// ── OFFBOARDING, the Exit Cases tab ────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Offboarding: the filter row of the exit cases', () => {
  type Screen = Awaited<ReturnType<typeof myTalentScreen>>
  let active: Screen | null = null

  afterEach(async () => {
    active?.restore()
    active = null
    await disposeAll()
  })

  const FILTERS = {
    departments: [{ value: '11', label: 'Science' }],
    employees: [],
    reasons: [{ value: 'Relocation', label: 'Relocation' }],
    exit_types: [{ value: 'voluntary', label: 'Voluntary' }],
    owners: [],
  }
  const OVERVIEW = {
    kpis: [{ id: 'notice-period', title: 'Notice Period', value: '2', subtitle: 'people serving notice' }],
    totals: { total_exits: 2, resignations: 2, notice_period: 2, clearance_pending: 0, exit_interviews: 0, closed: 0 },
  }
  const exitCase = (n: number) => ({
    id: String(n), caseId: `EC-2026-0000${n}`,
    employee: { name: `Person ${n}`, id: `E-${n}`, initials: 'PN', title: 'Teacher', manager: 'N/A', doj: '01 Jan 2020' },
    department: 'Science', location: 'Adajan', exitReason: 'Relocation', exitType: 'voluntary', status: 'Notice Period', withdrawal: null,
    owner: 'HR Specialist', updatedOn: '20 Dec 2026', noticeDate: '2026-12-01', lastWorkingDay: '31 Dec 2026', clearance_tasks: [],
  })

  async function mount(): Promise<Screen> {
    const screen = await myTalentScreen({
      role: 'hr_manager',
      pathname: '/module/talent-management/offboarding',
      respond: (call: Call) => {
        if (call.path.endsWith('/offboarding/filters')) return { status: 1, message: 'ok', data: FILTERS }
        if (call.path.endsWith('/offboarding/overview')) return { status: 1, message: 'ok', data: OVERVIEW }
        if (call.method === 'GET' && call.path.endsWith('/offboarding/cases')) {
          return { status: 1, message: 'ok', data: [exitCase(1), exitCase(2)], pagination: { page: 1, per_page: 10, total: 2, last_page: 1 } }
        }

        return undefined
      },
    })
    active = screen
    const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
    await screen.mount(screen.k.h(OffboardingCenter, null), 150)
    await waitFor(screen.k, () => pageText(screen).includes('Person 1'), 'the cases', 80)

    return screen
  }

  const cases = (screen: Screen) => screen.to('/offboarding/cases', 'GET')
  const last = (screen: Screen) => cases(screen)[cases(screen).length - 1].query

  it('is ONE row under the tabs: the search, four labelled dropdowns, then the view switch and Export CSV; the pills, "Filters" and "Saved views" are gone', async () => {
    const screen = await mount()
    const row = rowOf(screen, 'Exit case filters')
    assert.ok(row, 'the row is there')

    assert.ok(row.querySelector('input[type="search"][aria-label="Search exit cases"]'))
    for (const label of ['Department', 'Exit reason', 'Exit type', 'Status']) assert.ok(row.querySelector(`button[role="combobox"][aria-label="${label}"]`), label)
    assert.deepEqual(Array.from(row.querySelectorAll('[role="group"][aria-label="Exit case view"] button')).map((button) => textOf(button)), ['List', 'Board', 'History'])
    assert.ok(Array.from(row.querySelectorAll('button')).some((button) => textOf(button) === 'Export CSV'), 'Export CSV is in the row')
    assert.equal(buttonNamed(screen, 'Clear filters'), null)
    assert.equal(moreButton(screen), null, 'this screen needs no "More filters"')
    for (const pill of ['Resignation Submitted', 'Awaiting F&F', 'Withdrawn']) {
      assert.ok(!screen.k.all('button').some((button) => textOf(button) === pill), `"${pill}" is a Status choice now, not a pill`)
    }
    assertNoDeadControls(screen)
  })

  it('sends the search once typing pauses, each choice at once with the same parameters, and keeps the page at the first', async () => {
    const screen = await mount()
    const before = cases(screen).length
    const box = screen.k.one('input[type="search"][aria-label="Search exit cases"]')!

    for (const typed of ['p', 'pe', 'per']) await typeInto(screen, box, typed)
    await screen.k.tick(60)
    assert.equal(cases(screen).length, before, 'no request per keystroke')
    await waitFor(screen.k, () => cases(screen).length > before, 'the search once typing paused', 60)
    assert.equal(last(screen).get('search'), 'per')

    await choose(screen, 'Department', 'Science')
    await choose(screen, 'Exit reason', 'Relocation')
    await choose(screen, 'Exit type', 'Voluntary')
    await choose(screen, 'Status', 'Withdrawn')
    await waitFor(screen.k, () => last(screen).get('status') === 'Withdrawn' && last(screen).get('exit_type') === 'voluntary', 'every choice', 80)

    const asked = last(screen)
    assert.equal(asked.get('search'), 'per')
    assert.equal(asked.get('department_id'), '11')
    assert.equal(asked.get('exit_reason'), 'Relocation')
    assert.equal(asked.get('exit_type'), 'voluntary')
    assert.equal(asked.get('status'), 'Withdrawn', 'the Withdrawn choice sends what the pill sent')
    assert.equal(asked.get('page'), '1')
    assert.ok(buttonNamed(screen, 'Clear filters'))
  })

  it('a key figure still toggles a filter and the Status dropdown shows it; "Clear filters" empties the search and every dropdown', async () => {
    const screen = await mount()
    const card = screen.k.all('.cursor-pointer').find((node) => textOf(node).includes('Notice Period'))
    assert.ok(card, 'the Notice Period key figure')
    await screen.k.click(card)
    await waitFor(screen.k, () => last(screen).get('status') === 'Notice Period', 'the list for the card', 60)
    assert.equal(comboOf(screen, 'Status')?.textContent?.trim(), 'Notice Period', 'the filter set by the card is visible in the row')
    assert.ok(buttonNamed(screen, 'Clear filters'), 'and it can be cleared there')

    await typeInto(screen, screen.k.one('input[type="search"][aria-label="Search exit cases"]')!, 'asha')
    await choose(screen, 'Department', 'Science')
    await waitFor(screen.k, () => last(screen).get('search') === 'asha' && last(screen).get('department_id') === '11', 'the search and the department', 80)

    await screen.k.click(buttonNamed(screen, 'Clear filters')!)
    await waitFor(screen.k, () => !last(screen).get('status') && !last(screen).get('department_id') && !last(screen).get('search'), 'the list without a filter', 80)

    for (const label of ['Department', 'Exit reason', 'Exit type', 'Status']) assert.equal(comboOf(screen, label)?.textContent?.trim(), 'All', label)
    assert.equal((screen.k.one('input[type="search"][aria-label="Search exit cases"]') as HTMLInputElement).value, '')
    assert.equal(buttonNamed(screen, 'Clear filters'), null)
  })
})

// ── ONBOARDING, Preboarding, the journey sheet and Probation ──────────────────────────────────────────────────────────────────────────────

describe('Onboarding: the filter rows', () => {
  type Screen = Awaited<ReturnType<typeof myTalentScreen>>
  let active: Screen | null = null

  afterEach(async () => {
    active?.restore()
    active = null
    await disposeAll()
  })

  const OPTIONS = {
    journeys: [], departments: [], employees: [], offers: [], document_types: [],
    owners: [{ value: '21', label: 'Kiran Joshi' }],
    categories: [{ value: 'it', label: 'IT' }, { value: 'payroll', label: 'Payroll' }],
    task_statuses: [{ value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }],
    journey_statuses: [{ value: 'in-progress', label: 'In progress' }],
    stages: [{ value: 'preboarding', label: 'Preboarding' }],
    document_statuses: [],
    confirmation_statuses: [{ value: 'pending', label: 'Pending' }, { value: 'confirmed', label: 'Confirmed' }],
  }
  const PAGE = { page: 1, per_page: 25, total: 0, last_page: 1 }
  const list = (data: unknown, extra: Record<string, unknown> = {}) => ({ status: 1, message: 'ok', data, ...extra })

  async function mount(): Promise<Screen> {
    const screen = await myTalentScreen({
      role: 'hr_manager',
      pathname: '/module/talent-management/onboarding',
      respond: (call: Call) => {
        if (call.path.endsWith('/onboarding/filters')) return list(OPTIONS)
        if (call.path.endsWith('/onboarding/overview')) return list({ kpis: [], totals: { total_journeys: 0, open_journeys: 0, total_tasks: 0, completed_tasks: 0, overdue_tasks: 0, completion_pct: 0, probation_due: 0, first_day_thisweek: 0 } })
        if (call.path.endsWith('/onboarding/tasks') && call.method === 'GET') return list([], { pagination: PAGE, summary: { total: 0, completed: 0, pending: 0, sent: 0 } })
        if (call.path.endsWith('/onboarding/journeys') && call.method === 'GET') return list([], { pagination: PAGE })
        if (call.path.endsWith('/onboarding/probation')) return list([], { pagination: PAGE, summary: { total: 0, pending: 0, confirmed: 0, extended: 0, terminated: 0 } })

        return undefined
      },
    })
    active = screen
    const { OnboardingCenter } = await import('../../components/domain/talent/onboarding/onboarding-center')
    await screen.mount(screen.k.h(OnboardingCenter, null), 150)
    await waitFor(screen.k, () => pageText(screen).includes('Preboarding tasks') && screen.to('/onboarding/tasks').length > 0, 'the page', 100)
    await screen.k.tick(60)

    return screen
  }

  const tasks = (screen: Screen) => screen.to('/onboarding/tasks', 'GET')
  const lastTasks = (screen: Screen) => tasks(screen)[tasks(screen).length - 1].query

  it('Preboarding: Category and Owner are labelled dropdowns, the rest is in "More filters" and applies at once, and "Clear filters" empties them all', async () => {
    const screen = await mount()
    const row = rowOf(screen, 'Task filters')
    assert.ok(row, 'the row is above the task table')

    for (const label of ['Category', 'Owner']) assert.ok(row.querySelector(`button[role="combobox"][aria-label="${label}"]`), label)
    assert.equal(row.querySelector('button[aria-label^="Filter by"]'), null, 'no "Filter by ..." names any more')
    assert.equal(buttonNamed(screen, 'Clear filters'), null, 'a quiet row has nothing to clear')
    assert.equal(moreButton(screen)?.textContent?.trim(), 'More filters')

    await choose(screen, 'Category', 'IT')
    await waitFor(screen.k, () => lastTasks(screen).get('category') === 'it', 'the tasks of the category', 60)
    assert.equal(lastTasks(screen).get('page'), '1')
    assert.ok(buttonNamed(screen, 'Clear filters'), 'now there is something to clear')

    const popover = await openMore(screen)
    assert.equal(screen.k.all('[role="dialog"]').filter((dialog) => textOf(dialog).includes('Apply filters')).length, 0, 'no drawer with Apply and Reset')
    await setField(screen, fieldOf(popover, 'Status'), 'pending')
    await waitFor(screen.k, () => lastTasks(screen).get('status') === 'pending', 'the status at once', 60)
    await setField(screen, fieldOf(popover, 'Due from'), '2027-01-05')
    await waitFor(screen.k, () => lastTasks(screen).get('due_from') === '2027-01-05', 'the date at once', 60)
    await screen.k.click(fieldOf(popover, 'Overdue only'))
    await waitFor(screen.k, () => lastTasks(screen).get('overdue_only') === '1', 'the switch at once', 60)
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters, 3 applied')

    await screen.k.click(buttonNamed(screen, 'Clear filters')!)
    await waitFor(screen.k, () => !lastTasks(screen).get('category') && !lastTasks(screen).get('overdue_only'), 'the tasks without a filter', 80)
    for (const key of ['category', 'owner_id', 'status', 'due_from', 'due_to', 'overdue_only']) assert.equal(lastTasks(screen).get(key), null, key)
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters')
    assert.equal(comboOf(screen, 'Category')?.textContent?.trim(), 'All')
    assert.equal(buttonNamed(screen, 'Clear filters'), null)
    assertNoDeadControls(screen)
  })

  it('the journey sheet has a row of its own: the search, Stage and Status, and no "More filters" (a popover fights a sheet)', async () => {
    const screen = await mount()
    const header = screen.k.one('input[aria-label="Search hires"]') as HTMLInputElement
    assert.ok(header, 'the header search is still the launcher')
    await typeInto(screen, header, 'asha')
    await screen.k.act(async () => { header.dispatchEvent(new screen.k.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    await waitFor(screen.k, () => screen.to('/onboarding/journeys', 'GET').length > 0, 'the journeys', 80)

    const sheet = screen.k.one('[role="dialog"]')!
    const row = sheet.querySelector('[role="group"][aria-label="Journey filters"]')
    assert.ok(row, 'the sheet has its row')
    assert.equal((row.querySelector('input[type="search"]') as HTMLInputElement).value, 'asha', 'the row shows what the header search sent')
    for (const label of ['Stage', 'Status']) assert.ok(row.querySelector(`button[role="combobox"][aria-label="${label}"]`), label)
    assert.equal(row.querySelector('button[aria-label^="More filters"]'), null, 'no popover inside a sheet')
    const asked = () => screen.to('/onboarding/journeys', 'GET')
    assert.equal(asked()[asked().length - 1].query.get('search'), 'asha')

    await choose(screen, 'Stage', 'Preboarding')
    await waitFor(screen.k, () => asked()[asked().length - 1].query.get('stage') === 'preboarding', 'the stage at once', 60)
    await screen.k.click(Array.from(row.querySelectorAll('button')).find((button) => textOf(button) === 'Clear filters')!)
    await waitFor(screen.k, () => !asked()[asked().length - 1].query.get('search'), 'the list without the search', 80)
    assert.equal((row.querySelector('input[type="search"]') as HTMLInputElement).value, '')
    assert.equal(Array.from(row.querySelectorAll('button')).some((button) => textOf(button) === 'Clear filters'), false)
  })

  it('Probation: the search and Decision are in the row, the due date is under "More filters", and Clear empties them', async () => {
    const screen = await mount()
    await screen.k.click(screen.k.all('[role="tab"]').find((tab) => textOf(tab) === 'Probation and confirmation')!)
    await waitFor(screen.k, () => screen.to('/onboarding/probation').length > 0, 'the probation list', 80)
    await screen.k.tick(40)
    const asked = () => screen.to('/onboarding/probation', 'GET')
    const row = rowOf(screen, 'Probation filters')
    assert.ok(row, 'the row is above the table')
    assert.ok(row.querySelector('input[type="search"][aria-label="Search hires"]'))
    assert.ok(row.querySelector('button[role="combobox"][aria-label="Decision"]'))
    assert.equal(buttonNamed(screen, 'Clear filters'), null)

    await choose(screen, 'Decision', 'Pending')
    await waitFor(screen.k, () => asked()[asked().length - 1].query.get('confirmation_status') === 'pending', 'the decision at once', 60)
    const popover = await openMore(screen)
    const due = fieldOf(popover, 'Due date') as unknown as HTMLSelectElement
    assert.deepEqual(Array.from(due.options).map((option) => option.textContent), ['Any due date', 'Due in 7 days', 'Due in 30 days', 'Due in 90 days'])
    await setField(screen, due, '30')
    await waitFor(screen.k, () => asked()[asked().length - 1].query.get('due_in_days') === '30', 'the due date at once', 60)
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters, 1 applied')

    await screen.k.click(buttonNamed(screen, 'Clear filters')!)
    await waitFor(screen.k, () => asked()[asked().length - 1].query.get('due_in_days') === 'all', 'the list without a filter', 80)
    assert.equal(asked()[asked().length - 1].query.get('confirmation_status'), 'all')
    assert.equal(comboOf(screen, 'Decision')?.textContent?.trim(), 'All')
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters')
  })
})
