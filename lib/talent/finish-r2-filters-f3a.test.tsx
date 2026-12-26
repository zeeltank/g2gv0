/**
 * THE REVIEWS TAB ON THE ONE FILTER ROW (26 Dec 2026, Talent round 2, track F3a): the real Performance & Rewards Center in the fake browser, only `fetch` replaced.
 *
 * Before: three 170 px dropdowns with no visible label, a search that asked the server on every keystroke, a "More Filters" button that opened a Sheet (Stage, Job role, Min / Max rating,
 * Overdue; a draft, "Apply Filters", "Reset all"), a "Saved Views" menu and three icon buttons for the views, and no "Clear filters" outside the Sheet.
 * Now (CONTRACT-F): ONE row (`DashboardFilters`): the search, Department / Manager / Status each with a label, one "More filters (n)" popover (Stage, Job role, Rating from, Rating to, Overdue
 * only) that applies at once, "Clear filters" while anything is filtered, and at the right end the real "Saved views" menu and the view switch.
 *
 * Pinned:
 *   - the row: a group named "Review filters", the search first, three labelled dropdowns whose first option is "All", "More filters" and no "Clear filters" on a quiet page;
 *   - "More filters" applies at once (no Apply, no Sheet, no draft), counts what is on in the button's name, and keeps the rating limits the old Sheet had (0 to POINTS_MAX, step 0.1);
 *   - the request: the same params for the same choices as before (names, values, `page`, `per_page`, the sort), a search sent once typing pauses, a number sent once typing pauses;
 *   - "Clear filters" clears all nine values, the request loses their params, it keeps the sort, the page size and the ticked rows, it goes back to page 1 and it drops a number still being typed;
 *   - the Saved views menu still opens, applies a view (including the numbers) and saves the filters of the row;
 *   - the view switch is in the row, and the ticked rows are shared by the views.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose as chooseNative, settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const PATH = '/module/talent-management/performance-reviews-and-appraisals'
const SOURCE = readFileSync(new URL('../../components/domain/talent/performance/performance-center.tsx', import.meta.url), 'utf8')

const REVIEW = {
  id: 9, employee: { id: 7, name: 'Asha Rao', employee_no: 'E-7', initials: 'AR', image: null, joined_date: null, joined_label: null, location: 'Surat' },
  department_id: 4, department: 'Accounts', jobrole: 'Accountant', manager_id: 11, manager: 'Bela Shah', manager_initials: 'BS', cycle_id: 3, cycle: 'FY2026 Mid-Year Review', cycle_type: 'annual',
  cycle_type_label: 'Annual', stage: 'manager_review', stage_label: 'Manager Review', status: 'in_progress', status_label: 'In Progress', self_rating: null, manager_rating: null, calibrated_rating: null,
  overall_rating: null, overall_rating_label: null, potential_rating: null, potential_rating_label: null, is_draft: false, self_comments: null, manager_comments: null, due_date: '2027-01-12',
  due_label: '12 Jan 2027', is_overdue: true, self_submitted_label: null, manager_submitted_label: null, calibrated_label: null, finalized_label: null, last_reminder_label: null, updated_at: null,
  updated_label: null, updated_by_id: null, updated_by: null, updated_by_initials: null,
}

const OPTIONS = {
  cycles: [{ value: '3', label: 'FY2026 Mid-Year Review', status: 'active', cycle_type: 'annual', period_label: "Jan'26-Jun'26" }],
  departments: [{ value: '4', label: 'Accounts' }, { value: '5', label: 'Sales' }],
  managers: [{ value: '11', label: 'Bela Shah' }],
  employees: [],
  jobroles: [{ value: 'Accountant', label: 'Accountant' }, { value: 'Executive', label: 'Executive' }],
  stages: [{ value: 'self_review', label: 'Self Review' }, { value: 'manager_review', label: 'Manager Review' }],
  statuses: [{ value: 'in_progress', label: 'In Progress' }, { value: 'completed', label: 'Completed' }],
  decision_statuses: [], goal_categories: [], recommendations: [], revision_types: [], bonus_types: [],
  cycle_types: [{ value: 'annual', label: 'Annual' }], default_rating_scale_max: 5,
}

const SAVED_VIEW = {
  id: 31, name: 'Overdue in Accounts', tab: 'reviews', filters: { department_id: '4', overdue_only: '1', rating_min: '3' }, is_shared: false, is_default: false, user_id: 2, owner: null, is_mine: true, created_at: null,
}

/** The query keys the Reviews list has always sent; the rest of the query (the organisation, the user) is not what this test is about. */
const KEYS = ['cycle_id', 'search', 'department_id', 'manager_id', 'status', 'stage', 'jobrole', 'rating_min', 'rating_max', 'overdue_only', 'sort_by', 'sort_dir', 'page', 'per_page']
const BASE = { cycle_id: '3', sort_by: 'due_date', sort_dir: 'asc', page: '1', per_page: '25' }

const paramsOf = (call: Call) => Object.fromEntries(Array.from(call.query.entries()).filter(([key]) => KEYS.includes(key)))

async function openCenter() {
  const created: Array<Record<string, unknown>> = []
  const screen = await screenKit({
    pathname: PATH,
    respond: (call: Call) => {
      const { method, path } = call
      if (method === 'GET' && path.endsWith('/performance/filters')) return { status: 1, data: OPTIONS }
      if (method === 'GET' && path.endsWith('/performance/overview')) return { status: 1, data: { kpis: [], totals: { total_employees: 0, total_reviews: 0, comp_pending: 0, bonus_pending: 0 } } }
      if (method === 'GET' && path.endsWith('/performance/reviews')) {
        const perPage = Number(call.query.get('per_page') ?? 25)
        return { status: 1, data: [REVIEW], pagination: { page: Number(call.query.get('page') ?? 1), per_page: perPage, total: 60, last_page: Math.ceil(60 / perPage) } }
      }
      if (method === 'GET' && path.endsWith('/performance/reviews/board')) return { status: 1, data: [] }
      if (method === 'GET' && path.endsWith('/performance/saved-views')) return { status: 1, data: [SAVED_VIEW] }
      if (method === 'POST' && path.endsWith('/performance/saved-views')) {
        created.push(call.body as Record<string, unknown>)
        return { status: 1, message: 'Saved view created', data: { ...SAVED_VIEW, id: 32, name: String((call.body as { name?: string }).name) } }
      }
      if (method === 'GET' && /\/performance\/(goals|compensation|appraisals|bonus|calibration-sessions)$/.test(path)) return { status: 1, data: [], summary: null, pagination: { page: 1, per_page: 25, total: 0, last_page: 1 } }
      return undefined
    },
  })
  active = screen
  const { PerformanceManagementCenter } = await import('../../components/domain/talent/performance/performance-center')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(PerformanceManagementCenter)), 80)
  await settle(screen.k, 12, 20)
  return { ...screen, created }
}

async function onReviews() {
  const s = await openCenter()
  const tab = s.k.all('[role="tab"]').find((candidate) => textOf(candidate) === 'Reviews')
  assert.ok(tab, 'the Reviews tab is drawn')
  await s.k.click(tab)
  await settle(s.k, 10, 20)
  return s
}

type Screen = Awaited<ReturnType<typeof onReviews>>

const reads = (s: Screen) => s.to('/performance/reviews').filter((call) => call.method === 'GET')
const lastRead = (s: Screen) => paramsOf(reads(s)[reads(s).length - 1])
const row = (k: Kit) => k.one('[role="group"][aria-label="Review filters"]') as HTMLElement
const searchBox = (k: Kit) => row(k).querySelector('input[type="search"]') as HTMLInputElement
const moreButton = (k: Kit) => row(k).querySelector('button[aria-label^="More filters"]') as HTMLButtonElement
const popover = (k: Kit) => k.one('[role="dialog"][aria-label="More filters"]')
const button = (scope: ParentNode, name: string) => Array.from(scope.querySelectorAll('button')).find((candidate) => textOf(candidate) === name || candidate.getAttribute('aria-label') === name) as HTMLButtonElement | undefined

/** Chooses an option of one of the product's selects (the dropdowns of the row, "Rows per page"). */
async function pick(k: Kit, label: string, option: string) {
  const trigger = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === label)
  assert.ok(trigger, `the "${label}" dropdown is drawn`)
  await k.click(trigger)
  await settle(k, 4)
  const found = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
  assert.ok(found, `${option} is offered: ${k.all('[role="option"]').map((candidate) => textOf(candidate)).join(' | ')}`)
  await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(k, 8, 30)
}

async function openMore(k: Kit) {
  if (!popover(k)) {
    await k.click(moreButton(k))
    await settle(k, 4, 20)
  }
  const dialog = popover(k)
  assert.ok(dialog, 'the "More filters" popover is open')
  return dialog
}

/** A field of the popover, found by its visible label (the way a person finds it). */
function fieldOf(k: Kit, dialog: Element, label: string) {
  const named = Array.from(dialog.querySelectorAll('label')).find((candidate) => textOf(candidate) === label)
  assert.ok(named, `"${label}" has a visible label in the popover`)
  const control = k.w.document.getElementById(named.getAttribute('for') ?? '')
  assert.ok(control, `"${label}" label points at a control`)
  return control as HTMLInputElement & HTMLSelectElement
}

async function settleRequests(k: Kit) {
  await k.tick(450)
  await settle(k, 6, 20)
}

describe('the filter row', () => {
  it('is ONE row: a group named "Review filters" with the search first, then Department, Manager and Status each with a visible label, then "More filters"', async () => {
    const s = await onReviews()
    const group = row(s.k)
    assert.ok(group, 'the row is drawn')
    assert.equal(s.k.all('[role="group"][aria-label="Review filters"]').length, 1)

    const box = searchBox(s.k)
    assert.equal(box.getAttribute('aria-label'), 'Search employee')
    assert.equal(box.getAttribute('placeholder'), 'Search employee')

    const labels = ['Department', 'Manager', 'Status']
    const triggers = labels.map((label) => group.querySelector(`button[role="combobox"][aria-label="${label}"]`))
    for (const [index, trigger] of triggers.entries()) assert.ok(trigger, `${labels[index]} is a dropdown named by its label`)
    for (const label of labels) {
      assert.ok(Array.from(group.querySelectorAll('span')).some((span) => textOf(span) === label), `${label} is written above its dropdown`)
    }

    const order = Array.from(group.querySelectorAll('input[type="search"], button[role="combobox"], button[aria-label^="More filters"]')).map((el) => el.getAttribute('aria-label'))
    assert.deepEqual(order, ['Search employee', 'Department', 'Manager', 'Status', 'More filters'])
  })

  it('has a first option "All" on every dropdown, the real names after it, and none of the old "All Departments / All Managers / All Status"', async () => {
    const s = await onReviews()
    const listed = async (label: string) => {
      const trigger = s.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === label)!
      await s.k.click(trigger)
      await settle(s.k, 4)
      const options = s.k.all('[role="option"]')
      const names = options.map((option) => textOf(option))
      // closes the list the way a person does: by choosing "All" again (which changes nothing)
      await s.k.act(async () => { options[0].dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
      await settle(s.k, 6, 20)
      return names
    }
    assert.deepEqual(await listed('Department'), ['All', 'Accounts', 'Sales'])
    assert.deepEqual(await listed('Manager'), ['All', 'Bela Shah'])
    assert.deepEqual(await listed('Status'), ['All', 'In Progress', 'Completed'])
    assert.doesNotMatch(s.k.bodyText(), /All Departments|All Managers|All Status/)
  })

  it('draws no "Clear filters" on a quiet page, and no "More filters" count', async () => {
    const s = await onReviews()
    assert.equal(button(row(s.k), 'Clear filters'), undefined)
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters')
    assert.equal(textOf(moreButton(s.k)), 'More filters')
    assert.deepEqual(lastRead(s), BASE)
  })

  it('has no "More Filters" Sheet, no draft, no "Apply Filters" and no "Reset all": the old Sheet is gone from the screen and from the source', async () => {
    const s = await onReviews()
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'nothing is open on the first look')
    const dialog = await openMore(s.k)
    assert.equal(s.k.all('[role="dialog"]').length, 1, 'only the popover')
    assert.doesNotMatch(s.k.bodyText(), /More Filters|Apply Filters|Reset all|Min rating|Max rating|Overdue reviews only|All Stages|All Job Roles/)
    assert.equal(Array.from(dialog.querySelectorAll('button')).length, 0, 'no button inside the popover: nothing to apply, nothing to reset')
    assert.doesNotMatch(SOURCE, /MoreFiltersSheet|Apply Filters|Reset all|moreFiltersOpen|setMoreFiltersOpen/)
  })
})

describe('"More filters"', () => {
  it('holds Stage, Job role, Rating from, Rating to and Overdue only, each with its label, and keeps the rating limits the Sheet had: 0 to the top of the scale, step 0.1', async () => {
    const { POINTS_MAX } = await import('../master-setup/rating-scale')
    const s = await onReviews()
    const dialog = await openMore(s.k)
    for (const label of ['Stage', 'Job role', 'Rating from', 'Rating to', 'Overdue only']) assert.ok(fieldOf(s.k, dialog, label), `${label} is there`)

    const stage = fieldOf(s.k, dialog, 'Stage') as unknown as HTMLSelectElement
    assert.deepEqual(Array.from(stage.options).map((option) => option.textContent), ['All', 'Self Review', 'Manager Review'])
    const jobrole = fieldOf(s.k, dialog, 'Job role') as unknown as HTMLSelectElement
    assert.deepEqual(Array.from(jobrole.options).map((option) => option.textContent), ['All', 'Accountant', 'Executive'])

    for (const label of ['Rating from', 'Rating to']) {
      const box = fieldOf(s.k, dialog, label)
      assert.equal(box.getAttribute('type'), 'number')
      assert.equal(box.getAttribute('min'), '0')
      assert.equal(box.getAttribute('max'), String(POINTS_MAX))
      assert.equal(box.getAttribute('step'), '0.1', 'a rating like 3.7 is valid on a 10-point scale')
    }
    assert.equal(fieldOf(s.k, dialog, 'Overdue only').getAttribute('type'), 'checkbox')
  })

  it('applies at once, with no Apply: the request carries each choice the moment it is made, and the button says how many are on in words', async () => {
    const s = await onReviews()
    const dialog = await openMore(s.k)

    await chooseNative(s.k, fieldOf(s.k, dialog, 'Stage'), 'manager_review')
    await settle(s.k, 6, 20)
    assert.deepEqual(lastRead(s), { ...BASE, stage: 'manager_review' }, 'the stage is asked for at once')
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 1 applied')
    assert.match(textOf(moreButton(s.k)), /More filters\s*1/)

    await s.k.click(fieldOf(s.k, dialog, 'Overdue only'))
    await settle(s.k, 6, 20)
    assert.deepEqual(lastRead(s), { ...BASE, stage: 'manager_review', overdue_only: '1' }, 'the switch is read at once, as "1" like the old checkbox')
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 2 applied')

    await chooseNative(s.k, fieldOf(s.k, dialog, 'Job role'), 'Accountant')
    await settle(s.k, 6, 20)
    assert.deepEqual(lastRead(s), { ...BASE, stage: 'manager_review', overdue_only: '1', jobrole: 'Accountant' })
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 3 applied')

    // choosing "All" again takes the param away (the screen's own word for "all" is 'all', which the query drops)
    await chooseNative(s.k, fieldOf(s.k, dialog, 'Stage'), 'all')
    await settle(s.k, 6, 20)
    assert.deepEqual(lastRead(s), { ...BASE, overdue_only: '1', jobrole: 'Accountant' })
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 2 applied')
  })

  it('shows "Clear filters" as soon as one field of the popover is on, and a dropdown of the row does not change the popover\'s count', async () => {
    const s = await onReviews()
    await pick(s.k, 'Department', 'Accounts')
    assert.ok(button(row(s.k), 'Clear filters'), 'a dropdown of the row turns it on')
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters', 'the popover counts only its own fields')
    assert.deepEqual(lastRead(s), { ...BASE, department_id: '4' })
  })

  it('sends a rating once typing pauses: 3.5 typed as 3 then 3.5 is ONE request, and the button counts it at once', async () => {
    const s = await onReviews()
    const dialog = await openMore(s.k)
    const before = reads(s).length
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating from'), '3')
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating from'), '3.5')
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 1 applied', 'the count follows the box at once')
    assert.equal(reads(s).length, before, 'nothing is asked while the person is still typing')

    await settleRequests(s.k)
    const fresh = reads(s).slice(before)
    assert.equal(fresh.length, 1, 'one request for the whole number')
    assert.equal(paramsOf(fresh[0]).rating_min, '3.5')
    assert.ok(!reads(s).some((call) => call.query.get('rating_min') === '3'), 'the half-typed 3 was never sent')
    assert.equal((fieldOf(s.k, dialog, 'Rating from') as HTMLInputElement).value, '3.5', 'the box still shows what was typed')
  })

  it('sends the search once typing pauses (not on every keystroke), trimmed, and takes the page back to 1', async () => {
    const s = await onReviews()
    const before = reads(s).length
    await typeInto(s.k, searchBox(s.k), 'a')
    await typeInto(s.k, searchBox(s.k), 'as')
    await typeInto(s.k, searchBox(s.k), ' asha ')
    assert.equal(reads(s).length, before, 'nothing yet')
    await settleRequests(s.k)
    const fresh = reads(s).slice(before)
    assert.equal(fresh.length, 1, 'one request')
    assert.deepEqual(paramsOf(fresh[0]), { ...BASE, search: 'asha' })
  })
})

describe('"Clear filters"', () => {
  async function everythingOn() {
    const s = await onReviews()
    await typeInto(s.k, searchBox(s.k), 'asha')
    await s.k.tick(350)
    await pick(s.k, 'Department', 'Accounts')
    await pick(s.k, 'Manager', 'Bela Shah')
    await pick(s.k, 'Status', 'In Progress')
    const dialog = await openMore(s.k)
    await chooseNative(s.k, fieldOf(s.k, dialog, 'Stage'), 'manager_review')
    await chooseNative(s.k, fieldOf(s.k, dialog, 'Job role'), 'Accountant')
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating from'), '3.5')
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating to'), '4.5')
    await s.k.click(fieldOf(s.k, dialog, 'Overdue only'))
    await settleRequests(s.k)
    return { s, dialog }
  }

  it('sends the same params for the same nine choices as the old screen did: the same names, the same values, `page`, `per_page` and the sort', async () => {
    const { s } = await everythingOn()
    assert.deepEqual(lastRead(s), {
      cycle_id: '3', search: 'asha', department_id: '4', manager_id: '11', status: 'in_progress', stage: 'manager_review', jobrole: 'Accountant',
      rating_min: '3.5', rating_max: '4.5', overdue_only: '1', sort_by: 'due_date', sort_dir: 'asc', page: '1', per_page: '25',
    })
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 5 applied')
    assert.ok(button(row(s.k), 'Clear filters'))
  })

  it('clears all nine values at once: the request loses every param, the box and the dropdowns show nothing, and the button goes', async () => {
    const { s, dialog } = await everythingOn()
    const before = reads(s).length
    await s.k.click(button(row(s.k), 'Clear filters')!)
    await settleRequests(s.k)

    assert.deepEqual(lastRead(s), BASE, 'the request has only the cycle, the sort and the page')
    assert.equal(reads(s).length - before, 1, 'one request, not one per filter')
    assert.equal(searchBox(s.k).value, '', 'the search box is empty')
    for (const label of ['Department', 'Manager', 'Status']) {
      assert.equal(textOf(row(s.k).querySelector(`button[role="combobox"][aria-label="${label}"]`)), 'All', `${label} shows "All"`)
    }
    assert.equal((fieldOf(s.k, dialog, 'Stage') as HTMLSelectElement).value, 'all')
    assert.equal((fieldOf(s.k, dialog, 'Job role') as HTMLSelectElement).value, 'all')
    assert.equal((fieldOf(s.k, dialog, 'Rating from') as HTMLInputElement).value, '')
    assert.equal((fieldOf(s.k, dialog, 'Rating to') as HTMLInputElement).value, '')
    assert.equal((fieldOf(s.k, dialog, 'Overdue only') as HTMLInputElement).checked, false)
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters')
    assert.equal(button(row(s.k), 'Clear filters'), undefined, 'nothing is left to clear')
  })

  it('keeps the sort and the page size, and goes back to page 1', async () => {
    const s = await onReviews()
    await pick(s.k, 'Rows per page', '50 per page')
    await s.k.click(s.k.all('thead button').find((candidate) => textOf(candidate).startsWith('Employee'))!)
    await settle(s.k, 6, 20)
    await pick(s.k, 'Department', 'Accounts')
    await s.k.click(s.k.all('button').find((candidate) => textOf(candidate) === '2')!)
    await settle(s.k, 6, 20)
    assert.deepEqual(lastRead(s), { ...BASE, department_id: '4', sort_by: 'employee', per_page: '50', page: '2' })

    await s.k.click(button(row(s.k), 'Clear filters')!)
    await settle(s.k, 8, 20)
    assert.deepEqual(lastRead(s), { ...BASE, sort_by: 'employee', per_page: '50', page: '1' }, 'no department, page 1, and the sort and the 50 rows stay')
  })

  it('also drops a rating that is still being typed: it is not sent after the click', async () => {
    const s = await onReviews()
    const dialog = await openMore(s.k)
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating from'), '3')
    assert.ok(button(row(s.k), 'Clear filters'), 'a number being typed already counts as a filter')
    await s.k.click(button(row(s.k), 'Clear filters')!)
    await settleRequests(s.k)
    assert.ok(!reads(s).some((call) => call.query.has('rating_min')), 'no request ever carried the rating')
    assert.equal((fieldOf(s.k, dialog, 'Rating from') as HTMLInputElement).value, '')
    assert.deepEqual(lastRead(s), BASE)
  })

  it('does not tick off the selected rows: "Clear Selection" is theirs', async () => {
    const s = await onReviews()
    await s.k.click(s.k.one('input[type="checkbox"][aria-label="Select Asha Rao"]')!)
    await settle(s.k, 3)
    assert.match(s.k.bodyText(), /1 selected/)
    await pick(s.k, 'Department', 'Accounts')
    await s.k.click(button(row(s.k), 'Clear filters')!)
    await settle(s.k, 6, 20)
    assert.match(s.k.bodyText(), /1 selected/, 'still selected after Clear filters')
    assert.ok(button(s.k.one('body')!, 'Clear Selection'), 'its own button is still there')
    await s.k.click(button(s.k.one('body')!, 'Clear Selection')!)
    await settle(s.k, 3)
    assert.doesNotMatch(s.k.bodyText(), /1 selected/)
  })
})

describe('the Saved views menu (the real one, kept exactly)', () => {
  const openMenu = async (s: Screen) => {
    const trigger = button(row(s.k), 'Saved views')
    assert.ok(trigger, '"Saved views" is at the right end of the row')
    await s.k.click(trigger)
    await settle(s.k, 6, 20)
  }

  it('is in the row, still opens, lists the saved views of the server, and offers "Save the current filters as a view"', async () => {
    const s = await onReviews()
    assert.equal(button(row(s.k), 'Saved Views'), undefined, 'one word in sentence case')
    await openMenu(s)
    assert.ok(s.k.bodyText().includes('Overdue in Accounts'), 'the server\'s view is listed')
    assert.ok(s.k.bodyText().includes('Save the current filters as a view'))
    assert.ok(button(s.k.one('body')!, 'Save View'), 'and its button')
    assert.ok(s.calls.some((call) => call.path.endsWith('/performance/saved-views') && call.method === 'GET'), 'read from the server')
  })

  it('applies a saved view to the whole row, the numbers too, with one request carrying exactly its filters', async () => {
    const s = await onReviews()
    await openMenu(s)
    const before = reads(s).length
    await s.k.click(Array.from(s.k.all('button')).find((candidate) => textOf(candidate).startsWith('Overdue in Accounts'))!)
    await settle(s.k, 8, 20)

    assert.deepEqual(lastRead(s), { ...BASE, department_id: '4', overdue_only: '1', rating_min: '3' })
    assert.equal(reads(s).length - before, 1, 'one request')
    assert.equal(textOf(row(s.k).querySelector('button[role="combobox"][aria-label="Department"]')), 'Accounts')
    assert.equal(moreButton(s.k).getAttribute('aria-label'), 'More filters, 2 applied', 'the overdue switch and the rating from')
    const dialog = await openMore(s.k)
    assert.equal((fieldOf(s.k, dialog, 'Rating from') as HTMLInputElement).value, '3', 'the rating box shows the view\'s number')
    assert.equal((fieldOf(s.k, dialog, 'Overdue only') as HTMLInputElement).checked, true)
    assert.ok(button(row(s.k), 'Clear filters'))
  })

  it('saves the filters of the row as they are, with the names the server has always read', async () => {
    const s = await onReviews()
    await pick(s.k, 'Department', 'Accounts')
    const dialog = await openMore(s.k)
    await s.k.click(fieldOf(s.k, dialog, 'Overdue only'))
    await typeInto(s.k, fieldOf(s.k, dialog, 'Rating from'), '3')
    await settleRequests(s.k)

    await openMenu(s)
    const name = s.k.all('input').find((input) => input.getAttribute('placeholder') === 'View name') as HTMLInputElement
    assert.ok(name, 'the name box of the menu')
    await typeInto(s.k, name, 'My view')
    await s.k.click(button(s.k.one('body')!, 'Save View')!)
    await settle(s.k, 8, 20)

    assert.equal(s.created.length, 1)
    const body = s.created[0] as { name: string; tab: string; is_shared: boolean; filters: Record<string, string> }
    assert.equal(body.name, 'My view')
    assert.equal(body.tab, 'reviews')
    assert.equal(body.is_shared, false)
    assert.deepEqual(body.filters, { department_id: '4', overdue_only: '1', rating_min: '3' })
  })
})

describe('the view switch and the ticked rows', () => {
  it('puts the three views in the row as one switch of buttons that say which is pressed, and no icon buttons are left', async () => {
    const s = await onReviews()
    const group = row(s.k).querySelector('[role="group"][aria-label="Reviews view"]')
    assert.ok(group, 'the switch is inside the filter row')
    const buttons = Array.from(group.querySelectorAll('button'))
    assert.deepEqual(buttons.map((candidate) => textOf(candidate)), ['Employee list', 'Review board', 'Cycle timeline'])
    assert.deepEqual(buttons.map((candidate) => candidate.getAttribute('aria-pressed')), ['true', 'false', 'false'])
    assert.equal(s.k.all('button').filter((candidate) => /^(Employee List|Review Board|Cycle Timeline)$/.test(textOf(candidate))).length, 0, 'the old Title Case buttons are gone')
  })

  it('opens the board with the SAME filters the list had, and keeps the ticked rows when the view changes', async () => {
    const s = await onReviews()
    await pick(s.k, 'Department', 'Accounts')
    await s.k.click(s.k.one('input[type="checkbox"][aria-label="Select Asha Rao"]')!)
    await settle(s.k, 3)
    assert.match(s.k.bodyText(), /1 selected/)

    await s.k.click(button(row(s.k), 'Review board')!)
    await settle(s.k, 8, 20)
    const boards = s.to('/performance/reviews/board')
    assert.ok(boards.length > 0, 'the board is read')
    assert.deepEqual(paramsOf(boards[boards.length - 1]), { ...BASE, department_id: '4' }, 'the board follows the row')
    assert.equal(boards[boards.length - 1].query.get('column_limit'), '50')
    assert.equal(button(row(s.k), 'Review board')!.getAttribute('aria-pressed'), 'true')
    assert.match(s.k.bodyText(), /1 selected/, 'the selection is shared by the views')

    await s.k.click(button(row(s.k), 'Employee list')!)
    await settle(s.k, 6, 20)
    assert.equal((s.k.one('input[type="checkbox"][aria-label="Select Asha Rao"]') as HTMLInputElement).checked, true, 'the row is still ticked in the list')
  })
})
