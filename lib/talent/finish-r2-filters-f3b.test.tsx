/**
 * ONE FILTER ROW on three more Talent screens (26 Dec 2026, Talent round 2, builder F3b): the five Performance tabs (the shared `TabFilters`, here through Calibration and Goals), the 9-Box
 * switch "Rating from" and the Hiring team panel. The real components in the fake browser; only `fetch` is a stand-in.
 *
 * Pinned:
 *   - a tab's row is the kit's: a search box first ("Search sessions" on Calibration, "Search employee" elsewhere), a labelled dropdown for each select whose first option is "All" (and
 *     only one "All"), "Clear filters" only while something is on, and the tab's Add button at the right end; it sits below the summary counters and above the table;
 *   - nothing a tab stores or sends changed: each change is one patch with the tab's own value ("all" for no filter) and `page: 1`; Clear filters sends one such patch for each thing that
 *     was on, and leaves the sort and the page size alone;
 *   - the 9-Box "Rating from" switch is inside the filter row's group, at its right end, and still reads the cycle that was asked for;
 *   - the Hiring team row: search, Role, Status (Active / Inactive), Clear filters, and Manage roles + Add member at the right end, all client-side (no second read of the roster), with
 *     no empty right-hand box for a person who may press neither button.
 */
import assert from 'node:assert/strict'
import * as React from 'react'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const USER = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }

/** The product Select with this accessible name. */
const combo = (k: Kit, scope: ParentNode, label: string) =>
  Array.from(scope.querySelectorAll('button[role="combobox"]')).find((candidate) => candidate.getAttribute('aria-label') === label) as HTMLElement | undefined

/** Opens a product Select and returns the options it has just drawn. */
async function openList(k: Kit, trigger: HTMLElement | undefined) {
  assert.ok(trigger, 'the dropdown is drawn')
  const before = new Set(k.all('[role="option"]'))
  await k.click(trigger)
  await settle(k, 4)
  return k.all('[role="option"]').filter((option) => !before.has(option))
}

async function optionsOf(k: Kit, trigger: HTMLElement | undefined) {
  const texts = (await openList(k, trigger)).map((option) => textOf(option))
  await k.press('Escape')
  await settle(k, 4)
  return texts
}

async function choose(k: Kit, trigger: HTMLElement | undefined, optionText: string) {
  const option = (await openList(k, trigger)).find((candidate) => textOf(candidate) === optionText)
  assert.ok(option, `${optionText} is offered`)
  await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(k, 8, 30)
}

const buttonIn = (scope: ParentNode, name: string) => Array.from(scope.querySelectorAll('button')).find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined

/** True when `first` comes before `second` in the page. A plain boolean on purpose: a failed assert.equal on two DOM nodes would try to print both. */
const before = (k: Kit, first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & k.w.Node.DOCUMENT_POSITION_FOLLOWING)

const rowOf = (k: Kit, name = 'Filters') => k.one(`[role="group"][aria-label="${name}"]`) as HTMLElement

/** The right-hand end of a filter row: the kit's trailing slot. */
const trailingOf = (group: HTMLElement) => group.lastElementChild as HTMLElement | null

/* ------------------------------------------------------------------ *
 * The five Performance tabs
 * ------------------------------------------------------------------ */

const OPTIONS = {
  cycles: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], recommendations: [], decision_statuses: [],
  departments: [{ value: '3', label: 'Accounts' }, { value: '4', label: 'Sales' }],
  goal_categories: [{ value: 'kra', label: 'KRA' }],
  employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
}

const SESSION = {
  id: 8, name: 'Engineering calibration', cycle_id: 3, cycle: 'Half 2026', department_id: null, department: null, facilitator_id: null, facilitator: null, facilitator_initials: null,
  scheduled_at: null, scheduled_label: null, status: 'scheduled', status_label: 'Scheduled', participant_count: 4, calibrated_count: 0, calibrated_pct: 0, average_rating: null,
  distribution_target: { '5': 10, '4': 20, '3': 50, '2': 15, '1': 5 }, notes: null, locked_at: null, locked_label: null, is_locked: false,
}

// A page that is not the first, a sort and a page size of its own: Clear filters must put the page back to 1 and touch neither of the others.
const CALIBRATION_FILTERS = { search: '', department_id: 'all', status: 'all', sort_by: 'name', sort_dir: 'desc' as const, page: 3, per_page: 50 }

async function openCalibration() {
  const screen = await screenKit({ pathname: '/module/talent-management/performance-reviews-and-appraisals' })
  active = screen
  const { CalibrationTab } = await import('../../components/domain/talent/performance/performance-tabs')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const patches: Array<Record<string, unknown>> = []

  function Harness() {
    const [filters, setFilters] = React.useState(CALIBRATION_FILTERS)
    return screen.k.h('div', null,
      screen.k.h(CalibrationTab, {
        sessions: [SESSION], summary: { total: 1, scheduled: 1, in_progress: 0, completed: 0, locked: 0 }, pagination: { page: 1, per_page: 25, total: 1, last_page: 1 }, loading: false, error: null,
        retry: () => undefined, options: OPTIONS, filters,
        onFilterChange: (patch: Record<string, unknown>) => { patches.push(patch); setFilters((state) => ({ ...state, ...patch })) },
        onCreate: async () => ({ ok: true, message: 'ok' }), onUpdate: async () => ({ ok: true, message: 'ok' }), onLock: () => undefined, onDelete: () => undefined, onCalibrate: () => undefined,
        grid: null, gridLoading: false, gridError: null, openSessionId: null, onOpenSession: () => undefined, saving: false, cycleId: '3',
      } as never),
      screen.k.h('pre', { id: 'state' }, JSON.stringify(filters)),
    )
  }

  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user: USER } as never }, screen.k.h(Harness)), 80)
  const { k } = screen
  const state = () => JSON.parse(textOf(k.one('#state'))) as typeof CALIBRATION_FILTERS
  return { ...screen, patches, state }
}

describe('a Performance tab (Calibration): the shared filter row', () => {
  it('draws the search box first, then a labelled dropdown for each select with "All" as its one first option, and the Add button at the right end', async () => {
    const s = await openCalibration()
    const { k } = s
    const group = rowOf(k)
    assert.ok(group, 'the row is drawn')

    const search = group.querySelector('input[type="search"]') as HTMLInputElement
    assert.equal(search.getAttribute('aria-label'), 'Search sessions', 'the server searches the session name and its department, not people')
    assert.equal(search.getAttribute('placeholder'), 'Search sessions')

    const boxes = Array.from(group.querySelectorAll('button[role="combobox"]'))
    assert.deepEqual(boxes.map((box) => box.getAttribute('aria-label')), ['Department', 'Status'])
    assert.ok(before(k, search, boxes[0]), 'the search box comes before the dropdowns')
    const visible = textOf(group)
    assert.ok(visible.includes('Department') && visible.includes('Status'), 'each dropdown has a label you can see')

    assert.deepEqual(await optionsOf(k, combo(k, group, 'Department')), ['All', 'Accounts', 'Sales'])
    assert.deepEqual(await optionsOf(k, combo(k, group, 'Status')), ['All', 'Scheduled', 'In Progress', 'Completed', 'Locked'], 'one "All", not the tab\'s own "All Status" as well')

    assert.equal(buttonIn(group, 'Clear filters'), undefined, 'nothing is filtered, so nothing to clear')
    const trailing = trailingOf(group)
    assert.match(trailing?.className ?? '', /ml-auto/)
    assert.ok(trailing && buttonIn(trailing, 'New Session'), 'the Add button is the last thing in the row')
    assert.equal((buttonIn(group, 'New Session') as HTMLButtonElement).disabled, false, 'it is on while a cycle is selected')
  })

  it('sits below the summary counters and above the table', async () => {
    const s = await openCalibration()
    const { k } = s
    const group = rowOf(k)
    const counter = k.all('span').find((candidate) => textOf(candidate) === 'Total') as HTMLElement
    assert.ok(counter, 'the summary counters are drawn')
    assert.ok(before(k, counter, group), 'the counters come first')
    assert.ok(before(k, group, k.one('table') as HTMLElement), 'the row is directly above the list')
  })

  it('sends one patch with the tab\'s own value and page 1 for each change, shows Clear filters while one is on, and Clear filters leaves the sort and the page size alone', async () => {
    const s = await openCalibration()
    const { k } = s
    const group = () => rowOf(k)

    await typeInto(k, group().querySelector('input[type="search"]') as HTMLInputElement, 'eng')
    await k.tick(450)
    await settle(k, 4)
    assert.deepEqual(s.patches, [{ search: 'eng', page: 1 }], 'the search is sent once typing pauses, with the page back at 1')
    assert.equal(s.state().page, 1)
    assert.ok(buttonIn(group(), 'Clear filters'), 'a search that is on can be cleared')

    await choose(k, combo(k, group(), 'Department'), 'Accounts')
    await choose(k, combo(k, group(), 'Status'), 'Locked')
    assert.deepEqual(s.patches.slice(1), [{ department_id: '3', page: 1 }, { status: 'locked', page: 1 }])
    assert.deepEqual(s.state(), { search: 'eng', department_id: '3', status: 'locked', sort_by: 'name', sort_dir: 'desc', page: 1, per_page: 50 })

    const sent = s.patches.length
    await k.click(buttonIn(group(), 'Clear filters') as HTMLElement)
    await settle(k, 8, 30)
    assert.deepEqual(s.patches.slice(sent), [{ search: '', page: 1 }, { department_id: 'all', page: 1 }, { status: 'all', page: 1 }], 'one patch for each thing that was on')
    assert.deepEqual(s.state(), { search: '', department_id: 'all', status: 'all', sort_by: 'name', sort_dir: 'desc', page: 1, per_page: 50 }, 'the sort and the page size stay')
    assert.equal(buttonIn(group(), 'Clear filters'), undefined, 'nothing left to clear')
    assert.equal((group().querySelector('input[type="search"]') as HTMLInputElement).value, '', 'the search box is emptied too')
    assert.equal(textOf(combo(k, group(), 'Department')), 'All')
    assert.equal(textOf(combo(k, group(), 'Status')), 'All')
  })

  it('sends "all" when a dropdown goes back to "All", and Clear filters touches only what is on', async () => {
    const s = await openCalibration()
    const { k } = s
    await choose(k, combo(k, rowOf(k), 'Department'), 'Sales')
    await choose(k, combo(k, rowOf(k), 'Department'), 'All')
    assert.deepEqual(s.patches, [{ department_id: '4', page: 1 }, { department_id: 'all', page: 1 }])
    assert.equal(buttonIn(rowOf(k), 'Clear filters'), undefined, 'back to "All" is back to nothing filtered')

    await choose(k, combo(k, rowOf(k), 'Status'), 'Completed')
    const sent = s.patches.length
    await k.click(buttonIn(rowOf(k), 'Clear filters') as HTMLElement)
    await settle(k, 8, 30)
    assert.deepEqual(s.patches.slice(sent), [{ status: 'all', page: 1 }], 'the search and the department were not on, so nothing was sent for them')
  })
})

describe('a Performance tab (Goals): the default search words and its own dropdowns', () => {
  it('says "Search employee", labels Department, Category and Goal status, and offers one "All" first in each', async () => {
    const screen = await screenKit({
      pathname: '/module/talent-management/performance-reviews-and-appraisals',
      respond: (call: Call) => (call.path.includes('/field-settings/resolve/')
        ? { success: true, message: 'ok', data: { entity: 's_performance_goals', surface: 'create', can_manage: false, fields: [] } }
        : undefined),
    })
    active = screen
    const { GoalsTab } = await import('../../components/domain/talent/performance/performance-tabs')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const tab = screen.k.h(GoalsTab, {
      goals: [], summary: null, pagination: { page: 1, per_page: 25, total: 0, last_page: 1 }, loading: false, error: null, retry: () => undefined, options: OPTIONS,
      filters: { search: '', department_id: 'all', category: 'all', goal_status: 'all', sort_by: 'due_date', sort_dir: 'asc' as const, page: 1, per_page: 25 }, onFilterChange: () => undefined,
      onCreate: async () => ({ ok: true, message: 'ok' }), onUpdate: async () => ({ ok: true, message: 'ok' }), onDelete: () => undefined, saving: false, cycleId: '3',
    } as never)
    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user: USER } as never }, tab), 80)
    const { k } = screen
    const group = rowOf(k)

    assert.equal((group.querySelector('input[type="search"]') as HTMLInputElement).getAttribute('aria-label'), 'Search employee')
    assert.deepEqual(Array.from(group.querySelectorAll('button[role="combobox"]')).map((box) => box.getAttribute('aria-label')), ['Department', 'Category', 'Goal status'])
    assert.deepEqual(await optionsOf(k, combo(k, group, 'Category')), ['All', 'KRA'])
    assert.deepEqual(await optionsOf(k, combo(k, group, 'Goal status')), ['All', 'Draft', 'In Progress', 'Achieved', 'Partially Achieved', 'Missed', 'Cancelled'])
    assert.ok(trailingOf(group) && buttonIn(trailingOf(group) as HTMLElement, 'Add Goal'), 'Add Goal is at the right end of the row')
  })
})

/* ------------------------------------------------------------------ *
 * The 9-Box
 * ------------------------------------------------------------------ */

const BANDS = { performance: { low: 2.5, medium: 3.5 }, capability: { low: 2.5, medium: 3.5 } }
const PERSON = (id: number, name: string, box: string, department: string) => ({
  user_id: id, name, performance: 4, capability: 3.8, box, competencies_required: 4, department_id: id, department, jobrole: null, center_id: null, center: null,
})

async function openGrid(props: Record<string, unknown> = {}) {
  const asked: Array<string | null> = []
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.endsWith('/competency/nine-box')) {
        asked.push(call.query.get('cycle_id'))
        const employees = [PERSON(1, 'Asha Rao', 'high:high', 'Accounts'), PERSON(2, 'Cara Dey', 'high:high', 'Sales')]
        return { status: 1, data: { employees, grid: {}, unplaced: 0, placed: 2, bands: BANDS } }
      }
      if (call.path.endsWith('/org-locations')) return { status: 1, data: [] }
      return undefined
    },
  })
  active = screen
  const { NineBoxGrid } = await import('../../components/domain/talent/performance/nine-box-grid')
  await screen.mount(screen.k.h(NineBoxGrid, props as never), 60)
  await settle(screen.k, 6)
  return { k: screen.k, asked }
}

describe('the 9-Box: "Rating from" is part of the filter row', () => {
  it('puts the switch inside the row\'s group, at its right end, and it still asks for the cycle', async () => {
    const { k, asked } = await openGrid({ cycleId: '3', cycleName: 'FY2026 Mid-Year Review' })
    const group = rowOf(k, '9-Box filters')
    assert.ok(group, 'the row is drawn')

    const toggle = group.querySelector('[role="group"][aria-label="Rating from"]') as HTMLElement
    assert.ok(toggle, 'the switch is inside the row')
    assert.deepEqual(Array.from(group.querySelectorAll('button[role="combobox"]')).map((box) => box.getAttribute('aria-label')), ['Department', 'Center', 'Role'])
    const trailing = trailingOf(group) as HTMLElement
    assert.match(trailing.className, /ml-auto/)
    assert.ok(trailing.contains(toggle), 'the switch is the right end of the row')
    assert.match(textOf(trailing), /^Rating from Latest rating Selected cycle$/)
    assert.equal(k.all('[aria-label="Rating from"]').length, 1, 'there is one such switch')

    await k.click(k.withText('Selected cycle')!)
    await settle(k, 8)
    assert.deepEqual(asked, [null, '3'])
    assert.match(textOf(trailingOf(rowOf(k, '9-Box filters')) as HTMLElement), /^Rating from: FY2026 Mid-Year Review Latest rating Selected cycle$/)
  })

  it('keeps the switch at the right end when Clear filters appears, and draws no right-hand box without a selected cycle', async () => {
    const withCycle = await openGrid({ cycleId: '3', cycleName: 'FY2026 Mid-Year Review' })
    assert.equal(buttonIn(rowOf(withCycle.k, '9-Box filters'), 'Clear filters'), undefined)
    await choose(withCycle.k, combo(withCycle.k, rowOf(withCycle.k, '9-Box filters'), 'Department'), 'Sales')
    const group = rowOf(withCycle.k, '9-Box filters')
    assert.ok(buttonIn(group, 'Clear filters'), 'a filter that is on can be cleared')
    assert.ok((trailingOf(group) as HTMLElement).querySelector('[aria-label="Rating from"]'), 'the switch is still last')
    assert.ok(before(withCycle.k, buttonIn(group, 'Clear filters') as HTMLElement, trailingOf(group) as HTMLElement), 'Clear filters comes before it')
    await disposeAll()
    active?.restore()

    const without = await openGrid()
    const bare = rowOf(without.k, '9-Box filters')
    assert.equal(bare.querySelector('.ml-auto'), null, 'no cycle, no right-hand box')
    assert.equal(without.k.withText('Rating from'), null)
  })
})

/* ------------------------------------------------------------------ *
 * The Hiring team panel
 * ------------------------------------------------------------------ */

const role = (id: number, key: string, name: string) => ({
  id, role_key: key, name, can_recruit: true, can_interview: true, profile_id: null, profile_name: null, sort_order: id * 10, active: true, member_count: 0,
})
const ROLES = [role(11, 'hr_manager', 'HR Manager'), role(12, 'recruiter', 'Recruiter'), role(13, 'interviewer', 'Interviewer')]
const member = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id, user_id: 100 + id, name, initials: name.split(' ').map((part) => part[0]).join(''), employee_no: `E-${id}`, email: null, department_id: null, department: null,
  role: 'Recruiter', role_id: 12, role_key: 'recruiter', role_active: true, can_recruit: true, can_interview: true, active: true, added_on: '2026-12-21',
  system_role: { id: 22, name: 'Recruiter', key: 'recruiter' }, can_open_recruitment: true, ...over,
})
const EVERYTHING = { can_manage: true, can_add: true, can_edit: true, can_delete: true }
const NOTHING = { can_manage: false, can_add: false, can_edit: false, can_delete: false }

async function openPanel(permissions = EVERYTHING) {
  const screen = await screenKit({
    pathname: '/module/talent-management/administration',
    respond: (call: Call) => {
      if (call.path.endsWith('/talent/hiring-team') && call.method === 'GET') {
        return {
          status: 1,
          message: 'ok',
          data: {
            members: [
              member(31, 'Ana Patel', { department: 'Accounts' }),
              member(32, 'Bo Mehta', { role: 'Interviewer', role_id: 13, role_key: 'interviewer', active: false, department: 'Sales' }),
              member(33, 'Cy Nair', { role: 'Interviewer', role_id: 13, role_key: 'interviewer', department: 'Sales' }),
            ],
            summary: { total: 3, active: 2, by_role: { 'HR Manager': 0, Recruiter: 1, Interviewer: 2 } },
            roles: ROLES,
            rolesEditable: true,
            assignable: [],
            assignable_total: 0,
            assignable_capped: false,
            departments: [],
            permissions,
          },
        }
      }
      if (call.path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { entity: 'talent_team_members', surface: 'create', can_manage: false, fields: [] } }
      return undefined
    },
  })
  active = screen
  const { HiringTeamPanel } = await import('../../components/domain/talent/administration/hiring-team-panel')
  await screen.mount(screen.k.h(HiringTeamPanel), 80)
  const { k } = screen
  const reads = () => screen.calls.filter((call) => call.path.endsWith('/talent/hiring-team') && call.method === 'GET').length
  const names = () => k.all('tbody tr').map((row) => textOf(row).split(' ').slice(1, 3).join(' '))
  return { k, reads, names }
}

describe('the Hiring team panel: one filter row', () => {
  it('draws search, Role, Status, and Manage roles + Add member at the right end, in the words the owner asked for', async () => {
    const { k } = await openPanel()
    const group = rowOf(k, 'Hiring team filters')
    assert.ok(group, 'the row is drawn')

    const search = group.querySelector('input[type="search"]') as HTMLInputElement
    assert.equal(search.getAttribute('aria-label'), 'Search the hiring team')
    assert.equal(search.getAttribute('placeholder'), 'Search name, department or employee number')
    assert.deepEqual(Array.from(group.querySelectorAll('button[role="combobox"]')).map((box) => box.getAttribute('aria-label')), ['Role', 'Status'])
    assert.equal(k.all('[aria-label="Filter by role"]').length, 0, 'the old dropdown is gone')

    assert.deepEqual(await optionsOf(k, combo(k, group, 'Role')), ['All', 'HR Manager', 'Recruiter', 'Interviewer'], 'the roles are the server\'s own list')
    assert.deepEqual(await optionsOf(k, combo(k, group, 'Status')), ['All', 'Active', 'Inactive'])

    const trailing = trailingOf(group) as HTMLElement
    assert.match(trailing.className, /ml-auto/)
    assert.deepEqual(Array.from(trailing.querySelectorAll('button')).map((button) => textOf(button)), ['Manage roles', 'Add member'], 'both buttons are in the row, in this order')
    assert.equal(buttonIn(group, 'Clear filters'), undefined, 'nothing is filtered, so nothing to clear')
  })

  it('filters on the page without a second read: Status, Role and the search, and Clear filters puts all three back', async () => {
    const { k, reads, names } = await openPanel()
    const group = () => rowOf(k, 'Hiring team filters')
    const first = reads()
    assert.deepEqual(names(), ['Ana Patel', 'Bo Mehta', 'Cy Nair'])

    await choose(k, combo(k, group(), 'Status'), 'Inactive')
    assert.deepEqual(names(), ['Bo Mehta'], 'Inactive keeps the person who is switched off')
    assert.ok(buttonIn(group(), 'Clear filters'), 'a filter that is on can be cleared')

    await choose(k, combo(k, group(), 'Status'), 'Active')
    assert.deepEqual(names(), ['Ana Patel', 'Cy Nair'])

    await choose(k, combo(k, group(), 'Role'), 'Interviewer')
    assert.deepEqual(names(), ['Cy Nair'], 'Active and Interviewer together')

    await choose(k, combo(k, group(), 'Role'), 'HR Manager')
    assert.equal(names().length, 0)
    assert.match(k.bodyText(), /No one matches that filter\. 3 people are on the team\./, 'the empty answer is still said, with the row above it to clear')

    await choose(k, combo(k, group(), 'Role'), 'All')
    await typeInto(k, group().querySelector('input[type="search"]') as HTMLInputElement, 'sales')
    await k.tick(450)
    await settle(k, 4)
    assert.deepEqual(names(), ['Cy Nair'], 'the search reads the department too, and Status is still Active')

    await k.click(buttonIn(group(), 'Clear filters') as HTMLElement)
    await settle(k, 8, 30)
    assert.deepEqual(names(), ['Ana Patel', 'Bo Mehta', 'Cy Nair'])
    assert.equal((group().querySelector('input[type="search"]') as HTMLInputElement).value, '')
    assert.equal(textOf(combo(k, group(), 'Role')), 'All')
    assert.equal(textOf(combo(k, group(), 'Status')), 'All')
    assert.equal(buttonIn(group(), 'Clear filters'), undefined)
    assert.equal(reads(), first, 'the roster is a team, not a dataset: every filter works on what was read')
  })

  it('draws no right-hand box for a person who may press neither button, and Add member opens the dialog from the row', async () => {
    const none = await openPanel(NOTHING)
    const quiet = rowOf(none.k, 'Hiring team filters')
    assert.equal(quiet.querySelector('.ml-auto'), null, 'nothing to press, no empty box')
    assert.equal(buttonIn(quiet, 'Add member'), undefined)
    assert.equal(buttonIn(quiet, 'Manage roles'), undefined)
    assert.deepEqual(Array.from(quiet.querySelectorAll('button[role="combobox"]')).map((box) => box.getAttribute('aria-label')), ['Role', 'Status'], 'the filters are still there')
    await disposeAll()
    active?.restore()

    const all = await openPanel()
    await all.k.click(buttonIn(rowOf(all.k, 'Hiring team filters'), 'Add member') as HTMLElement)
    await settle(all.k, 10)
    assert.ok(all.k.one('[role="dialog"]'), 'the dialog opens from the row')
  })
})
