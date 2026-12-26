import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { ALL_LINKS, myTalentScreen, type Call } from './my-talent-kit'

/**
 * ONE FILTER ROW ON THE TALENT DASHBOARD (Talent round 2, 25 Dec 2026, track F1, the part that is converted).
 *
 * The real page, hooks, services and API client; only `fetch` is a stand-in. Pinned: Department and Center are labelled dropdowns in the shared filter row (their accessible name is their
 * label), the period is two dates inside "More filters" (empty means this month, and the count on the button counts only what somebody changed), the period in force is said in words
 * under the title, "Clear filters" is drawn only while something is changed and brings the page back to the way it opened, and no "Filter by", "Reset filters" or "..." menu is left.
 * The other F1 screens (Recruitment, Candidate assessments, the interview drawers) are not converted yet; see F1_report.md.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const DATA = {
  kpis: {
    open_positions: 4, critical_positions: 1, candidates: 20, candidate_trend_pct: null, onboarding: 3, preboarding: 1, performance: 12, pending_reviews: 5, mobility: 2, mobility_applications: 1,
    offboarding: 2, clearances_pending: 8,
  },
  pipeline: {
    stages: [
      { key: 'requisition', label: 'Requisition', value: 4 }, { key: 'screening', label: 'Screened', value: 10 }, { key: 'interview', label: 'Interview', value: 5 },
      { key: 'offer', label: 'Offer', value: 2 }, { key: 'hired', label: 'Hired', value: 1 },
    ],
    avg_time_to_hire_days: null, offer_acceptance_rate: null, offer_acceptance_basis: 0,
  },
  performance_cycle: { cycle_id: 1, cycle_name: 'FY 2026', cycle_status: 'active', period_start: '2026-04-01', period_end: '2027-03-31', completed: 2, in_progress: 3, not_started: 7, total: 12, completed_pct: 17 },
  onboarding_progress: { completed: 1, in_progress: 2, not_started: 0, total: 3, completed_pct: 33, avg_completion_days: null },
  action_items: [],
  activity: [],
  section_errors: {},
}

async function openDashboard() {
  const dashboardCalls: Call[] = []
  const screen = await myTalentScreen({
    role: 'hr_manager',
    links: [...ALL_LINKS, '/module/talent-management/recruitment'],
    pathname: '/module/talent-management/talent-dashboard',
    respond: (call) => {
      if (call.path.endsWith('/org-locations')) return { status: 1, message: 'ok', data: [{ id: 3, name: 'Adajan', status: 1 }] }
      if (call.path.endsWith('/talent/dashboard/filters')) return { status: 1, message: 'ok', data: { departments: [{ id: 11, department: 'Science' }], locations: [], business_units: [], business_units_available: false } }
      if (call.path.endsWith('/talent/dashboard')) {
        dashboardCalls.push(call)
        return { status: 1, message: 'Success', data: DATA, meta: { from: '2026-12-01', to: '2026-12-31', center: null, center_scope: { applied: [], not_applied: [] } } }
      }
      return undefined
    },
  })
  active = screen
  const { TalentDashboard } = await import('../../components/domain/talent/dashboard/talent-dashboard')
  await screen.mount(screen.k.h(TalentDashboard, null), 150)
  return { screen, dashboardCalls }
}

const combo = (screen: Screen, label: string) => screen.k.one(`button[role="combobox"][aria-label="${label}"]`)
const clearButton = (screen: Screen) => screen.k.withText('Clear filters')
const moreButton = (screen: Screen) => screen.k.all('button').find((node) => (node.getAttribute('aria-label') ?? '').startsWith('More filters')) ?? null

/** Chooses an option of the product Select the way a person does: open it, press the option. */
async function choose(screen: Screen, label: string, optionText: string) {
  const trigger = combo(screen, label)
  assert.ok(trigger, `the "${label}" filter is drawn`)
  await screen.k.click(trigger)
  await screen.k.tick(10)
  const option = screen.k.all('[role="option"]').find((node) => textOf(node) === optionText)
  assert.ok(option, `"${optionText}" is offered`)
  await screen.k.act(async () => { option.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await screen.k.tick(200)
}

async function openMore(screen: Screen) {
  const button = moreButton(screen)
  assert.ok(button, 'the More filters button is drawn')
  await screen.k.click(button)
  await screen.k.tick(20)
  const dialog = screen.k.one('[aria-label="More filters"][role="dialog"]')
  assert.ok(dialog, 'the popover is open')
  return dialog
}

describe('the Dashboard filter row', () => {
  it('is one labelled row: Department and Center, then More filters, with the Refresh button at the right, and no Clear filters while nothing is changed', async () => {
    const { screen } = await openDashboard()
    const row = screen.k.one('[role="group"][aria-label="Talent dashboard filters"]')

    assert.ok(row, 'the row is drawn')
    assert.ok(row.contains(combo(screen, 'Department')) && row.contains(combo(screen, 'Center')), 'both dropdowns are in it, named by their label')
    assert.equal(textOf(combo(screen, 'Department')), 'All')
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters', 'nothing counted: the period is this month until somebody changes it')
    assert.equal(clearButton(screen), null, 'Clear filters is drawn only while something is changed')
    const refresh = screen.k.withText('Refresh')
    assert.ok(refresh && (row.lastElementChild as HTMLElement).contains(refresh), 'Refresh is the right end of the row')
  })

  it('says the period in force in words under the title, and holds From and To in More filters, empty while the page shows this month', async () => {
    const { screen } = await openDashboard()

    assert.match(textOf(screen.k.one('[data-testid="talent-period"]')), /^Period: \d{1,2} [A-Za-z]{3} - \d{1,2} [A-Za-z]{3} \d{4}$/)
    const dialog = await openMore(screen)
    assert.deepEqual(Array.from(dialog.querySelectorAll('label')).map((node) => textOf(node)), ['Period from', 'Period to'])
    assert.deepEqual(Array.from(dialog.querySelectorAll('input[type="date"]')).map((node) => (node as HTMLInputElement).value), ['', ''])
  })

  it('a chosen date is sent, counts on the button, shows Clear filters, and Clear filters brings this month back', async () => {
    const { screen, dashboardCalls } = await openDashboard()
    const opened = { from: dashboardCalls[0].query.get('from'), to: dashboardCalls[0].query.get('to') }
    assert.ok(opened.from && opened.to, 'the page opens on a period')

    const dialog = await openMore(screen)
    await typeInto(screen.k, dialog.querySelector('input[type="date"]')!, '2020-05-05')
    await screen.k.tick(150)
    assert.equal(dashboardCalls.at(-1)?.query.get('from'), '2020-05-05')
    assert.equal(dashboardCalls.at(-1)?.query.get('to'), opened.to, 'the other end is as it was')
    assert.equal(moreButton(screen)?.getAttribute('aria-label'), 'More filters, 1 applied')
    assert.match(textOf(screen.k.one('[data-testid="talent-period"]')), /^Period: 5 May - \d{1,2} [A-Za-z]{3} \d{4}$/, 'and the words follow')

    await screen.k.click(clearButton(screen)!)
    await screen.k.tick(150)
    assert.equal(dashboardCalls.at(-1)?.query.get('from'), opened.from)
    assert.equal(dashboardCalls.at(-1)?.query.get('to'), opened.to)
    assert.equal(clearButton(screen), null)
  })

  it('a range never runs backwards: a From after To carries To along with it', async () => {
    const { screen, dashboardCalls } = await openDashboard()

    const dialog = await openMore(screen)
    await typeInto(screen.k, dialog.querySelector('input[type="date"]')!, '2090-01-15')
    await screen.k.tick(150)

    assert.equal(dashboardCalls.at(-1)?.query.get('from'), '2090-01-15')
    assert.equal(dashboardCalls.at(-1)?.query.get('to'), '2090-01-15')
  })

  it('a department narrows the request, shows Clear filters, and Clear filters takes it off', async () => {
    const { screen, dashboardCalls } = await openDashboard()

    await choose(screen, 'Department', 'Science')
    assert.equal(dashboardCalls.at(-1)?.query.get('department_id'), '11')
    assert.ok(clearButton(screen), 'Clear filters is drawn')

    await screen.k.click(clearButton(screen)!)
    await screen.k.tick(150)
    assert.equal(dashboardCalls.at(-1)?.query.has('department_id'), false)
    assert.equal(textOf(combo(screen, 'Department')), 'All')
    assert.equal(clearButton(screen), null)
  })

  it('has no "Filter by", "Reset filters" or "Dashboard actions" left, and no hidden menu to find Clear in', async () => {
    const { screen } = await openDashboard()
    const html = screen.k.w.document.body.innerHTML

    assert.doesNotMatch(html, /Filter by|Reset filters|Dashboard actions|Refresh data/)
    assert.equal(screen.k.one('button[aria-haspopup="menu"][aria-label="Dashboard actions"]'), null)
  })
})
