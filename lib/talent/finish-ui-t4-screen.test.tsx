/**
 * THE ONBOARDING CENTER, REWORKED (25 Dec 2026, Talent UI rework, track T4): the real screen as HR, with a stand-in server (only the network is replaced).
 *
 * Pinned on the screen itself:
 *   - no hire chosen: ONE empty state (in the task table), the task table takes the whole width, no sidebar, no stage panel, no hire strip, no breadcrumb, no dollar icon;
 *   - a hire chosen: the hire strip (name, role, department and center, joining date, stage, stages done, Documents / Contacts / Notes with their counts that open the sheets), the task table at
 *     eight twelfths beside the stage panel, and a Readiness list of the five workstreams with no icon tiles; the key figures once above four real tabs, whole-card buttons;
 *   - the Payroll step: the hire's terms from the offer, "Salary structure: set for <year> / not set", the link to HRIT only when the person's menu has it, the three deduction flags in
 *     HRIT's words (Y ticks the box, an older 1 too) saved as booleans the server writes as Y / N, and one plain sentence for a journey with no employee;
 *   - the other three tabs show what they showed before (stages, probation rows, timeline) in the new layout;
 *   - `?action=new-journey` opens the New journey sheet once and takes the key out of the address; an unknown key is ignored.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ReactElement } from 'react'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { h } from '../scaffolds/h'
import { routerHarness } from '../signals/router-harness'
import { waitFor } from '../screen-access/harness'
import { menuWith, ALL_LINKS, PROFILE, TENANT, type Call } from './my-talent-kit'
import { buttonNamed, pageText, textOf } from './my-test-kit'

interface Screen {
  k: Awaited<ReturnType<typeof kit>>
  router: Awaited<ReturnType<typeof routerHarness>>
  calls: Call[]
  to: (suffix: string, method?: string) => Call[]
  mount: (element: ReactElement, settle?: number) => Promise<void>
  restore: () => void
}

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

/** The real screen's fake browser: the same as myTalentScreen, with the address the page is opened on (which `?action=` needs) and the menu links the person has. */
async function openScreen(opts: { search?: string; links?: string[]; respond: (call: Call) => unknown }): Promise<Screen> {
  const k = await kit()
  const router = await routerHarness(opts.search ?? '', '/module/talent-management/onboarding')
  /* eslint-disable @typescript-eslint/no-require-imports -- the screens load these through the same loader, see lib/talent/my-talent-kit.ts */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: TENANT, user_id: 28, user_profile_id: PROFILE, syear: 2026 }))
  k.w.sessionStorage.clear()
  k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data: menuWith(opts.links ?? ALL_LINKS) }))
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: k.w.localStorage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: k.w.sessionStorage, configurable: true, writable: true })

  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, search: url.search, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers ?? {} }
    calls.push(call)
    const answer = opts.respond(call)
    const body = answer === undefined ? { status: 1, message: 'ok', data: [] } : answer
    const status = (body as { __status?: number }).__status ?? 200
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const wrap = (element: ReactElement) =>
    router.wrap(h(QueryClientProvider, { client }, h(AuthContext.Provider, { value: { user: { id: '28', email: 'hr@example.test', name: 'HR', role: 'hr_manager' } } as never }, element)))

  const screen: Screen = {
    k, router, calls,
    to: (suffix, method) => calls.filter((call) => call.path.endsWith(suffix) && (!method || call.method === method)),
    mount: async (element, settle = 150) => { await k.render(wrap(element)); await k.tick(settle) },
    restore: () => { globalThis.fetch = original; client.clear() },
  }
  active = screen
  return screen
}

// ── what the server says ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ok = (data: unknown, extra: Record<string, unknown> = {}) => ({ status: 1, message: 'ok', data, ...extra })
const PAGE = { page: 1, per_page: 25, total: 2, last_page: 1 }

const OPTIONS = {
  journeys: [{ value: '77', label: 'Asha Rao', journey_code: 'ONB-77', position: 'Teacher', stage: 'preboarding', status: 'in-progress', joining_date: '2027-01-12' }],
  departments: [], owners: [], employees: [], offers: [], document_types: [],
  categories: [{ value: 'it', label: 'IT' }, { value: 'payroll', label: 'Payroll' }, { value: 'compliance', label: 'Compliance' }],
  task_statuses: [], journey_statuses: [], stages: [], document_statuses: [],
  confirmation_statuses: [{ value: 'pending', label: 'Pending' }, { value: 'confirmed', label: 'Confirmed' }],
}

const KPIS = [
  { id: 'active-onboardings', title: 'Active onboardings', value: '4', subtitle: 'journeys in flight', icon: 'users', filter: { status: 'in-progress' } },
  { id: 'probation-due', title: 'Probation due', value: '3', subtitle: 'in the next 30 days', icon: 'shield', filter: { probation_due: '30' } },
  { id: 'onboarding-completion', title: 'Onboarding completion', value: '33%', subtitle: 'of all tasks', icon: 'check-circle', progress: 33, filter: {} },
]

const TOTALS = { total_journeys: 9, open_journeys: 4, total_tasks: 60, completed_tasks: 20, overdue_tasks: 5, completion_pct: 33, probation_due: 3, first_day_thisweek: 2 }

const JOURNEY = {
  id: 77, journey_code: 'ONB-77', name: 'Asha Rao', initials: 'AR', email: 'asha.rao@example.test', employee_no: 'E-77', image: null, employee_id: 5, offer_id: null, application_id: null,
  position: 'Teacher', department_id: 3, department: 'Science', location: 'Surat Campus', joining_date: '2027-01-12', joining_date_label: '12 Jan 2027',
  stage: 'preboarding', stage_label: 'Preboarding', status: 'in-progress', status_label: 'In progress', manager_id: 9, manager_name: 'Meera Shah', buddy_id: null, buddy_name: null,
  probation_start: null, probation_end: null, probation_label: '12 Jan 2027 to 12 Jul 2027', extension_end: null, confirmation_status: 'pending', confirmation_label: 'Pending', confirmed_on: null,
  completed_at: null, task_total: 4, task_completed: 1, progress_pct: 25, created_at: null,
}

const STAGES = [
  { id: 1, journey_id: 77, stage_key: 'offer_accepted', title: 'Offer accepted', start_date: null, end_date: null, date_label: '2 Jan 2027', status: 'completed', status_label: 'Completed', sort_order: 1, completed_at: null, notes: null },
  { id: 2, journey_id: 77, stage_key: 'preboarding', title: 'Preboarding', start_date: null, end_date: null, date_label: '5 Jan 2027', status: 'in_progress', status_label: 'In progress', sort_order: 2, completed_at: null, notes: 'Waiting for the laptop' },
  { id: 3, journey_id: 77, stage_key: 'first_day', title: 'First day', start_date: null, end_date: null, date_label: '12 Jan 2027', status: 'pending', status_label: 'Pending', sort_order: 3, completed_at: null, notes: null },
]

const TASKS = [
  { id: 1, journey_id: 77, title: 'Issue a laptop', description: null, category: 'it', category_label: 'IT', owner_id: 21, owner_label: 'IT', owner_name: 'Kiran Joshi', owner_initials: 'KJ', owner_image: null, task_id: null, due_date: '2027-01-10', due_date_label: '10 Jan 2027', status: 'pending', status_label: 'Pending', is_overdue: true, completed_at: null, sort_order: 1 },
  { id: 2, journey_id: 77, title: 'Collect bank details', description: null, category: 'payroll', category_label: 'Payroll', owner_id: null, owner_label: 'Finance', owner_name: 'Finance', owner_initials: '?', owner_image: null, task_id: null, due_date: '2027-01-11', due_date_label: '11 Jan 2027', status: 'completed', status_label: 'Completed', is_overdue: false, completed_at: null, sort_order: 2 },
]

const WORKSTREAMS = [
  { id: 'it', category: 'it', title: 'IT Provisioning', icon: 'it', description: 'Devices and access', status: 'In Progress', total: 4, completed: 1, progress_pct: 25 },
  { id: 'learning', category: 'learning', title: 'Learning & Training', icon: 'learning', description: 'Courses', status: 'Not Started', total: 2, completed: 0, progress_pct: 0 },
  { id: 'payroll', category: 'payroll', title: 'Payroll Setup', icon: 'payroll', description: 'Bank, PAN and UAN', status: 'In Progress', total: 4, completed: 1, progress_pct: 25 },
  { id: 'benefits', category: 'benefits', title: 'Benefits Enrollment', icon: 'benefits', description: 'Cover and nominee', status: 'Not Started', total: 2, completed: 0, progress_pct: 0 },
  { id: 'compliance', category: 'compliance', title: 'Compliance', icon: 'compliance', description: 'Policies', status: 'Completed', total: 3, completed: 3, progress_pct: 100 },
]

const HIRE_TERMS = {
  employee_id: 5, employment_type: 'Full-Time', designation: 'Senior Teacher', grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 }, salary_structure: { exists: true, latest_year: 2026 },
}

function workstreamData(payroll: Record<string, unknown>) {
  return {
    journey_id: 77, employee_id: 5, assets: [], benefits: [], policies: [],
    payroll: { employee_id: 5, fields: {}, complete: false, missing: ['bank_name', 'pan_no'], salary_structure: { exists: true, latest_year: 2026 }, ...payroll },
    learning: { total: 0, completed: 0, courses: [] },
    options: { asset_types: {}, asset_statuses: [], benefit_types: {}, benefit_statuses: [] },
  }
}

interface Setup {
  /** No journeys at all: nothing is chosen. */
  empty?: boolean
  payroll?: Record<string, unknown>
  journey?: Record<string, unknown>
}

function server(setup: Setup = {}) {
  return (call: Call): unknown => {
    const path = call.path
    if (path.endsWith('/onboarding/filters')) return ok(setup.empty ? { ...OPTIONS, journeys: [] } : OPTIONS)
    if (path.endsWith('/onboarding/overview')) return ok({ kpis: KPIS, totals: TOTALS })
    if (path.endsWith('/onboarding/tasks') && call.method === 'GET') return ok(setup.empty ? [] : TASKS, { pagination: PAGE, summary: { total: 2, completed: 1, pending: 1, sent: 0 } })
    if (path.endsWith('/onboarding/workstreams')) return ok(WORKSTREAMS)
    if (path.endsWith('/onboarding/journeys/77/workstream-data')) return ok(workstreamData(setup.payroll ?? {}))
    if (path.endsWith('/onboarding/journeys/77/stages')) return ok({ stages: STAGES, total: 3, completed: 1, progress_pct: 33 })
    if (path.endsWith('/onboarding/journeys/77/contacts')) return ok([{ id: 'm-9', role: 'Manager', name: 'Meera Shah', email: 'meera@example.test', mobile: null, initials: 'MS', user_id: 9, designation: 'Head of Science', department: 'Science' }])
    if (path.endsWith('/onboarding/journeys/77/notes')) return ok([])
    if (path.endsWith('/onboarding/journeys/77/documents')) {
      return ok([
        { id: 1, journey_id: 77, title: 'Address proof', document_type_id: null, document_type: null, file_name: null, file_path: null, url: null, status: 'pending', status_label: 'Pending', is_mandatory: true, due_date: null, due_date_label: null, requested_at: null, submitted_at: null, verified_at: null, remarks: null, sort_order: 1 },
        { id: 2, journey_id: 77, title: 'Passport photo', document_type_id: null, document_type: null, file_name: null, file_path: null, url: null, status: 'verified', status_label: 'Verified', is_mandatory: false, due_date: null, due_date_label: null, requested_at: null, submitted_at: null, verified_at: null, remarks: null, sort_order: 2 },
      ], { summary: { total: 2, pending: 1, sent: 0, received: 0, verified: 1 } })
    }
    if (path.endsWith('/onboarding/journeys/77/timeline')) {
      return ok({
        milestones: [{ id: 'joining-2027-01-12', type: 'joining', title: 'Date of Joining', detail: 'Teacher', date: '2027-01-12', date_label: '12 Jan 2027', source: 'milestone' }],
        activity: [{ id: 'activity-1', type: 'task', title: 'Completed task', detail: 'Collect bank details', actor: 'Asha HR', changes: null, date: '2026-12-30', date_label: '30 Dec 2026, 10:00', source: 'activity' }],
      })
    }
    if (path.endsWith('/onboarding/probation')) {
      return ok(
        [{ id: 77, journey_code: 'ONB-77', name: 'Asha Rao', initials: 'AR', email: null, employee_id: 5, employee_no: 'E-77', position: 'Teacher', department: 'Science', department_id: 3, manager_name: null, joining_date: '2027-01-12', joining_date_label: '12 Jan 2027', probation_start: null, probation_end: null, probation_label: '12 Jan to 12 Jul', extension_end: null, days_remaining: -4, is_overdue: true, confirmation_status: 'pending', confirmation_label: 'Pending', confirmed_on: null, confirmed_on_label: null, confirmed_by: null, confirmed_by_name: null, confirmation_notes: null }],
        { pagination: PAGE, summary: { total: 7, pending: 3, confirmed: 2, extended: 1, terminated: 1 } },
      )
    }
    if (/\/onboarding\/journeys\/\d+$/.test(path) && call.method === 'GET') return ok({ ...JOURNEY, ...(setup.journey ?? {}) })
    if (/\/employees-management\/5\/hire-terms$/.test(path)) return ok(HIRE_TERMS)
    return undefined
  }
}

async function mountCentre(setup: Setup = {}, extra: { search?: string; links?: string[] } = {}): Promise<Screen> {
  const screen = await openScreen({ ...extra, respond: server(setup) })
  const { OnboardingCenter } = await import('../../components/domain/talent/onboarding/onboarding-center')
  await screen.mount(screen.k.h(OnboardingCenter, null), 150)
  await waitFor(screen.k, () => pageText(screen).includes('Preboarding tasks') && screen.to('/onboarding/tasks').length > 0, 'the page', 100)
  await screen.k.tick(60)
  return screen
}

const one = (screen: Screen, testId: string) => screen.k.one(`[data-testid="${testId}"]`)
const countOf = (text: string, word: string) => text.split(word).length - 1

// ── no hire chosen ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the screen with no hire chosen', () => {
  it('has ONE empty state, in the task table, and none of the old cards, trail or icons', async () => {
    const screen = await mountCentre({ empty: true })
    const text = pageText(screen)

    assert.equal(countOf(text, 'Choose a hire'), 1, 'said once, in the table')
    assert.ok(textOf(one(screen, 'onboarding-tasks')).includes('Choose a hire'), 'in the task table')
    assert.ok(!/No hire selected/.test(text) && !/Choose an onboarding journey to see their profile/.test(text), 'the old card is gone')
    assert.ok(!/New Hire Journey/.test(text) && !/Onboarding & Lifecycle/.test(text), 'the trail of crumbs is gone')
    assert.equal(screen.k.all('svg.lucide-dollar-sign').length, 0, 'no dollar icon')
    assert.equal(one(screen, 'onboarding-hire-strip'), null)
    assert.equal(one(screen, 'onboarding-stage-panel'), null)
    assert.equal(one(screen, 'onboarding-readiness'), null)
  })

  it('gives the task table the whole width, with no sidebar column beside it', async () => {
    const screen = await mountCentre({ empty: true })
    const tasks = one(screen, 'onboarding-tasks')!

    assert.ok(tasks.className.includes('lg:col-span-12'), tasks.className)
    assert.ok(!tasks.className.includes('lg:col-span-8'))
    assert.equal(screen.k.all('[class*="xl:col-span-3"]').length, 0, 'no right-hand column')
  })

  it('offers what the empty state needs: New journey (and no Browse button while there are no journeys)', async () => {
    const screen = await mountCentre({ empty: true })
    const table = one(screen, 'onboarding-tasks')!
    const names = Array.from(table.querySelectorAll('button')).map((button) => textOf(button))

    assert.ok(names.includes('New journey'), names.join(' | '))
    assert.ok(!names.includes('Browse journeys'))
  })

  it('says the same thing once, in a card, on the Journey and Timeline tabs, and nothing on Probation', async () => {
    const screen = await mountCentre({ empty: true })
    const tab = (name: string) => screen.k.all('[role="tab"]').find((node) => textOf(node) === name)!

    await screen.k.click(tab('Onboarding journey'))
    await screen.k.tick(40)
    assert.ok(textOf(one(screen, 'onboarding-no-hire')).includes('Choose a hire'))
    assert.equal(countOf(pageText(screen), 'Choose a hire'), 1)

    await screen.k.click(tab('Lifecycle timeline'))
    await screen.k.tick(40)
    assert.ok(one(screen, 'onboarding-no-hire'))

    await screen.k.click(tab('Probation and confirmation'))
    await waitFor(screen.k, () => screen.to('/onboarding/probation').length > 0, 'the probation list', 80)
    await screen.k.tick(40)
    assert.equal(one(screen, 'onboarding-no-hire'), null, 'probation is a list across all hires and reads right with none chosen')
  })
})

// ── a hire chosen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the screen with a hire chosen', () => {
  it('shows the hire strip in place of the sidebar: name, role, department and center, joining date, stage, stages done and the three counts', async () => {
    const screen = await mountCentre()
    await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-hire-strip')), 'the hire strip', 100)
    const strip = textOf(one(screen, 'onboarding-hire-strip'))

    for (const part of ['Asha Rao', 'Teacher', 'Science • Surat Campus', '12 Jan 2027', 'ONB-77', 'Preboarding', '1 of 3 (33%)', 'asha.rao@example.test']) assert.ok(strip.includes(part), `${part} in: ${strip}`)
    const buttons = Array.from(one(screen, 'onboarding-hire-strip')!.querySelectorAll('button')).map((button) => textOf(button))
    for (const name of ['Documents 2', 'Contacts 1', 'Notes 0', 'Edit journey', 'Open Employee Directory', 'Change hire']) assert.ok(buttons.includes(name), `${name} in: ${buttons.join(' | ')}`)
    assert.equal(screen.k.all('[class*="xl:col-span-3"]').length, 0, 'no right-hand column')
  })

  it('opens the existing Documents sheet from its count', async () => {
    const screen = await mountCentre()
    await waitFor(screen.k, () => Boolean(buttonNamed(screen, 'Documents 2')), 'the Documents button', 100)
    await screen.k.click(buttonNamed(screen, 'Documents 2')!)
    await waitFor(screen.k, () => Boolean(screen.k.one('[role="dialog"]')), 'the sheet', 60)

    assert.ok(textOf(screen.k.one('[role="dialog"]')).includes('Documents — Asha Rao'))
    assert.ok(textOf(screen.k.one('[role="dialog"]')).includes('Address proof'))
  })

  it('puts the task table at eight twelfths beside the stage panel, and lists the five workstreams as readiness, with no icon tile', async () => {
    const screen = await mountCentre()
    await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-stage-panel')) && Boolean(one(screen, 'onboarding-readiness')), 'the panels', 100)

    assert.ok(one(screen, 'onboarding-tasks')!.className.includes('lg:col-span-8'))
    const stage = textOf(one(screen, 'onboarding-stage-panel'))
    assert.ok(stage.includes('1 of 3 stages complete') && stage.includes('Offer accepted') && stage.includes('Not started'))

    const readiness = textOf(one(screen, 'onboarding-readiness'))
    for (const row of ['IT Provisioning', 'Learning & Training', 'Payroll Setup', 'Benefits Enrollment', 'Compliance', '1 of 4 tasks done', '3 of 3 tasks done']) assert.ok(readiness.includes(row), `${row} in: ${readiness}`)
    assert.equal(screen.k.all('svg.lucide-dollar-sign').length, 0, 'the Payroll row has no dollar icon')
    assert.equal(one(screen, 'onboarding-readiness')!.querySelectorAll('svg').length, 0, 'no icon at all on a workstream row')
  })

  it('draws the key figures once, as whole-card buttons that say where they lead, and no "View all"', async () => {
    const screen = await mountCentre()
    await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-kpi-probation-due')), 'the key figures', 100)

    assert.ok(/Open the list/.test(one(screen, 'onboarding-kpi-active-onboardings')!.querySelector('button')!.getAttribute('aria-label') ?? ''))
    assert.ok(/Show the pending tasks/.test(one(screen, 'onboarding-kpi-onboarding-completion')!.querySelector('button')!.getAttribute('aria-label') ?? ''))
    assert.equal(screen.k.all('[data-testid^="onboarding-kpi-"]').length, 3, 'one row of figures, once')
    assert.ok(!/View all/.test(pageText(screen)))
    assert.ok(textOf(one(screen, 'onboarding-summary')).startsWith('4 people are being onboarded: 2 start this week, 5 tasks are overdue and 3 probation decisions are due.'))

    await screen.k.click(one(screen, 'onboarding-kpi-active-onboardings')!.querySelector('button')!)
    await waitFor(screen.k, () => screen.to('/onboarding/journeys', 'GET').some((call) => call.path.endsWith('/onboarding/journeys')), 'the list it counts', 80)
  })

  it('has four real tabs', async () => {
    const screen = await mountCentre()
    const tabs = screen.k.all('[role="tab"]')

    assert.equal(screen.k.all('[role="tablist"]').length, 1)
    assert.deepEqual(tabs.map((tab) => textOf(tab)), ['Preboarding', 'Onboarding journey', 'Probation and confirmation', 'Lifecycle timeline'])
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
  })

  it('keeps what the task table could do: filters, selection with bulk actions, the row menu and the pager', async () => {
    const screen = await mountCentre()
    const table = one(screen, 'onboarding-tasks')!
    const labels = Array.from(table.querySelectorAll('[aria-label]')).map((node) => node.getAttribute('aria-label'))

    for (const label of ['Filter by category', 'Filter by owner', 'More filters', 'Select all tasks', 'Select Issue a laptop', 'Actions for Issue a laptop']) assert.ok(labels.includes(label), `${label} in: ${labels.join(' | ')}`)
    await screen.k.click(table.querySelector('[aria-label="Select all tasks"]')!)
    await screen.k.tick(20)
    const bulk = textOf(one(screen, 'onboarding-tasks'))
    for (const word of ['2 selected', 'Mark complete', 'Record reminder activity', 'Delete', 'Clear']) assert.ok(bulk.includes(word), `${word} in: ${bulk}`)
    assert.ok(/Overdue/.test(textOf(table.querySelector('tbody tr')!)), 'a late task says so in a word, not only in a colour')
  })
})

// ── the payroll step ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const HRIT = '/module/hrit-solutions/payroll-management/salary-structure'

async function openPayroll(setup: Setup = {}, links?: string[]): Promise<Screen> {
  const screen = await mountCentre(setup, { links })
  await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-readiness')), 'the readiness list', 100)
  await screen.k.click(screen.k.all('span').find((node) => textOf(node) === 'Payroll Setup' && node.children.length === 0)!)
  await waitFor(screen.k, () => screen.to('/onboarding/journeys/77/workstream-data').length > 0 && pageText(screen).includes('Deductions'), 'the payroll sheet', 120)
  await screen.k.tick(60)
  return screen
}

const sheet = (screen: Screen) => textOf(screen.k.one('[role="dialog"]'))
const flagBox = (screen: Screen, label: string) => screen.k.all('[role="dialog"] label').find((node) => textOf(node).startsWith(label))?.querySelector('input[type="checkbox"]') as HTMLInputElement

describe('the Payroll Setup step', () => {
  it('opens in a sheet and shows what the hire was hired on, and the salary structure fact', async () => {
    const screen = await openPayroll({ payroll: { fields: { pf_deduction: 'Y', tds_deduction: 'N', pt_deduction: null } } })
    await waitFor(screen.k, () => sheet(screen).includes('Hired on an offer'), 'the hire terms', 80)

    assert.ok(textOf(screen.k.one('[role="dialog"] h2, [role="dialog"] [role="heading"]')).includes('Payroll Setup — Asha Rao'))
    assert.ok(sheet(screen).includes('Salary structure: set for 2026.'))
    assert.ok(sheet(screen).includes('Payroll cannot run yet - still missing Bank name, PAN.'), 'the missing parts are named in words, not as column names')
    assert.equal(screen.k.all('svg.lucide-dollar-sign').length, 0)
  })

  it('says "not set" when HRIT holds no structure', async () => {
    const screen = await openPayroll({ payroll: { salary_structure: { exists: false, latest_year: null } } })
    assert.ok(sheet(screen).includes('Salary structure: not set.'))
  })

  it('offers the link to HRIT only to a person whose menu has it, and goes there', async () => {
    const without = await openPayroll()
    assert.ok(!buttonNamed(without, 'Open salary structure'), 'no HRIT row in the menu: no link')
    without.restore()
    await disposeAll()

    const screen = await openPayroll({}, [...ALL_LINKS, HRIT])
    const link = buttonNamed(screen, 'Open salary structure')
    assert.ok(link, 'the menu has it: the link is there')
    await screen.k.click(link)
    assert.ok(screen.router.written.includes(HRIT), screen.router.written.join(' | '))
  })

  it('shows the three flags in words and ticks a Y, and an older 1, as eligible', async () => {
    const screen = await openPayroll({ payroll: { fields: { pf_deduction: 'Y', tds_deduction: 'N', pt_deduction: '1' } } })

    assert.equal(flagBox(screen, 'Provident fund (PF)').checked, true, 'Y is ticked')
    assert.equal(flagBox(screen, 'Tax deducted at source (TDS)').checked, false, 'N is not')
    assert.equal(flagBox(screen, 'Professional tax (PT)').checked, true, 'an older 1 is read as yes')
    const words = screen.k.all('[role="dialog"] label').map((node) => textOf(node))
    assert.ok(words.some((word) => word.startsWith('Provident fund (PF)') && word.endsWith('Eligible') && !word.endsWith('Not eligible')))
    assert.ok(words.some((word) => word.startsWith('Tax deducted at source (TDS)') && word.endsWith('Not eligible')))
    assert.ok(words.some((word) => word.startsWith('Professional tax (PT)') && word.endsWith('Eligible') && !word.endsWith('Not eligible')))
  })

  it('says "Not set" for a flag the column says nothing about, and sends only what changed, as a boolean', async () => {
    const screen = await openPayroll({ payroll: { fields: { pf_deduction: 'Y', tds_deduction: null, pt_deduction: null } } })
    const words = screen.k.all('[role="dialog"] label').map((node) => textOf(node))
    assert.ok(words.some((word) => word.startsWith('Tax deducted at source (TDS)') && word.endsWith('Not set')))
    assert.ok(buttonNamed(screen, 'Saved')?.hasAttribute('disabled'), 'nothing changed: nothing to save')

    await screen.k.click(flagBox(screen, 'Provident fund (PF)'))
    await screen.k.click(flagBox(screen, 'Tax deducted at source (TDS)'))
    await screen.k.tick(20)
    await screen.k.click(buttonNamed(screen, 'Save 2 changes')!)
    await waitFor(screen.k, () => screen.to('/onboarding/journeys/77/payroll', 'PUT').length > 0, 'the save', 80)

    const body = screen.to('/onboarding/journeys/77/payroll', 'PUT')[0].body as Record<string, unknown>
    assert.equal(body.pf_deduction, false)
    assert.equal(body.tds_deduction, true)
    assert.ok(!('pt_deduction' in body) && !('bank_name' in body), 'an untouched field is never sent')
  })

  it('says one plain sentence, and draws no terms or link, for a journey with no employee record', async () => {
    const screen = await openPayroll({ payroll: { employee_id: null, fields: {}, salary_structure: null, missing: [] } }, [...ALL_LINKS, HRIT])

    assert.ok(sheet(screen).includes('This journey has no employee record yet, so payroll details have nowhere to be written.'))
    assert.ok(!sheet(screen).includes('Hired on an offer') && !sheet(screen).includes('Salary structure'))
    assert.ok(!buttonNamed(screen, 'Open salary structure'))
  })
})

// ── the other tabs ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the other tabs show what they showed, in the new layout', () => {
  const tab = (screen: Screen, name: string) => screen.k.all('[role="tab"]').find((node) => textOf(node) === name)!

  it('Onboarding journey: one progress bar, the stepper, the stage rows with their checkboxes and edit buttons, and the details', async () => {
    const screen = await mountCentre()
    await screen.k.click(tab(screen, 'Onboarding journey'))
    await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-journey-stages')), 'the stages', 80)
    const panel = one(screen, 'onboarding-journey-stages')!
    const text = textOf(panel)

    assert.ok(text.includes('1 of 3 stages complete') && text.includes('33%'))
    assert.equal(panel.querySelectorAll('ol[aria-label="Journey stages in order"] li').length, 3, 'the stepper')
    assert.equal(panel.querySelectorAll('tbody tr').length, 3, 'the rows')
    assert.ok(panel.querySelector('[aria-label="Mark Offer accepted complete"]') && panel.querySelector('[aria-label="Edit First day"]'))
    assert.equal(panel.querySelectorAll('[aria-hidden="true"] > .bg-primary').length, 1, 'ONE progress bar in the stages card')
    assert.equal(screen.k.all('[data-testid="onboarding-journey-details"] [aria-hidden="true"] > .bg-primary').length, 0, 'and none in the details card')
    assert.ok(textOf(one(screen, 'onboarding-journey-details')).includes('Meera Shah'), 'the details panel keeps the manager')

    await screen.k.click(panel.querySelector('[aria-label="Mark Offer accepted complete"]')!)
    await waitFor(screen.k, () => screen.to('/complete', 'POST').length > 0 || screen.calls.some((call) => call.method === 'POST' && /stages\/\d+\/complete/.test(call.path)), 'the toggle', 60)
  })

  it('Probation and confirmation: a sentence, the filters, the counts as a line of links, the rows and their actions', async () => {
    const screen = await mountCentre()
    await screen.k.click(tab(screen, 'Probation and confirmation'))
    await waitFor(screen.k, () => Boolean(one(screen, 'probation-sentence')) && pageText(screen).includes('Asha Rao'), 'the probation list', 100)

    assert.equal(textOf(one(screen, 'probation-sentence')), '7 hires have a probation window: 3 are waiting for a decision, 2 confirmed, 1 extended and 1 terminated.')
    const glance = screen.k.one('nav[aria-label="Show hires by decision"]')!
    assert.deepEqual(Array.from(glance.querySelectorAll('button')).map((button) => textOf(button)), ['7 in total', '3 waiting for a decision', '2 confirmed', '1 extended', '1 terminated'])
    const row = textOf(screen.k.one('[data-testid="onboarding-probation"] tbody tr')!)
    assert.ok(row.includes('4 days overdue'), 'overdue is a word')
    for (const action of ['Window', 'Confirm', 'Extend', 'Terminate']) assert.ok(buttonNamed(screen, action), action)
    assert.equal(screen.k.all('svg.lucide-shield-check').length, 0, 'the icon boxes of the old counters are gone')

    await screen.k.click(Array.from(glance.querySelectorAll('button')).find((button) => textOf(button) === '2 confirmed')!)
    await waitFor(screen.k, () => screen.to('/onboarding/probation').some((call) => call.query.get('confirmation_status') === 'confirmed'), 'the filtered read', 80)
  })

  it('Lifecycle timeline: one list under a heading for each month, newest first, with a switch for the kind', async () => {
    const screen = await mountCentre()
    await screen.k.click(tab(screen, 'Lifecycle timeline'))
    await waitFor(screen.k, () => Boolean(one(screen, 'onboarding-timeline')) && pageText(screen).includes('Date of Joining'), 'the timeline', 100)
    const panel = one(screen, 'onboarding-timeline')!

    assert.deepEqual(Array.from(panel.querySelectorAll('h3')).map((heading) => textOf(heading)), ['January 2027', 'December 2026'])
    assert.ok(textOf(panel).includes('Milestone') && textOf(panel).includes('Activity') && textOf(panel).includes('by Asha HR'))

    await screen.k.click(buttonNamed(screen, 'Milestones')!)
    await screen.k.tick(20)
    assert.deepEqual(Array.from(one(screen, 'onboarding-timeline')!.querySelectorAll('h3')).map((heading) => textOf(heading)), ['January 2027'])
  })
})

// ── ?action=new-journey ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('?action=new-journey', () => {
  it('opens the New journey sheet once and takes the key out of the address', async () => {
    const screen = await mountCentre({}, { search: 'action=new-journey' })
    await waitFor(screen.k, () => pageText(screen).includes('New onboarding journey'), 'the sheet', 100)

    assert.equal(countOf(pageText(screen), 'New onboarding journey') >= 1, true)
    assert.equal(screen.router.written.length, 1, 'the address was cleaned once')
    assert.equal(screen.router.written[0], '/module/talent-management/onboarding')
    assert.ok(!/action=/.test(screen.router.written.join(' ')))
  })

  it('keeps the other things in the address', async () => {
    const screen = await mountCentre({}, { search: 'action=new-journey&keep=1' })
    await waitFor(screen.k, () => pageText(screen).includes('New onboarding journey'), 'the sheet', 100)
    assert.equal(screen.router.written[0], '/module/talent-management/onboarding?keep=1')
  })

  it('ignores a key it does not know: nothing opens and the address is left alone', async () => {
    const screen = await mountCentre({}, { search: 'action=create-cycle' })
    await screen.k.tick(80)

    assert.ok(!pageText(screen).includes('New onboarding journey'))
    assert.deepEqual(screen.router.written, [])
  })

  it('is the same sheet as More actions > New journey', async () => {
    const screen = await mountCentre()
    await screen.k.press('Enter', buttonNamed(screen, /More actions/)!)
    await screen.k.tick(40)
    const item = screen.k.all('[role="menuitem"]').find((node) => textOf(node) === 'New journey')
    assert.ok(item)
    await screen.k.click(item)
    await waitFor(screen.k, () => pageText(screen).includes('New onboarding journey'), 'the sheet', 80)
  })
})
