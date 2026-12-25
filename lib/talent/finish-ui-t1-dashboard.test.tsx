import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { ALL_LINKS, ONBOARDING, SUMMARY, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * The Talent dashboard after the UI rework of 25 Dec 2026 (track T1): a Center filter that is the organisation's real centers (sent as `location_id`, and nothing else),
 * and the three cards at the foot of the page rebuilt from the dashboard kit, each failing on its own. The REAL page, hooks, services and API client; only `fetch` is a stand-in.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const RECRUITMENT_LINK = '/module/talent-management/recruitment'
const WITH_RECRUITMENT = [...ALL_LINKS, RECRUITMENT_LINK]

const CENTERS = [
  { id: 3, name: 'Adajan', status: 1 },
  { id: 4, name: 'Bopal', status: 1 },
]

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

const ACTION_ITEMS = [
  { key: 'requisitions', label: 'Job Openings Closing This Week', count: 3, tone: 'danger', menu: 'recruitment' },
  { key: 'interviews', label: 'Interview Feedback Pending', count: 1, tone: 'warning', menu: 'recruitment' },
  { key: 'offers', label: 'Offer Approvals', count: 0, tone: 'danger', menu: 'recruitment' },
  { key: 'reviews', label: 'Performance Reviews Pending', count: 5, tone: 'warning', menu: 'performance' },
  { key: 'onboarding', label: 'Onboarding Tasks Pending', count: 7, tone: 'primary', menu: 'onboarding' },
  { key: 'clearances', label: 'Clearances Pending', count: 8, tone: 'danger', menu: 'offboarding' },
]

const ACTIVITY = [
  { id: 'app-1', type: 'application', text: 'Kavya Iyer moved to Interview Scheduled', context: 'Mathematics Teacher', tone: 'neutral', at: '2026-12-20 09:00:00' },
  { id: 'perf-4', type: 'performance', text: 'Hema Rao updated the review for Asha Patel', context: 'Performance', tone: 'neutral', at: '2026-12-19 09:00:00' },
  { id: 'exit-2', type: 'offboarding', text: 'Ravi Shah submitted voluntary', context: 'Offboarding', tone: 'danger', at: '2026-12-18 09:00:00' },
  { id: 'onb-3', type: 'onboarding', text: 'Meera Joshi is at first day', context: 'Accountant', tone: 'success', at: '2026-12-17 09:00:00' },
]

const dashboardData = (over: Record<string, unknown> = {}) => ({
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
  action_items: clone(ACTION_ITEMS),
  activity: clone(ACTIVITY),
  section_errors: {},
  ...over,
})

interface Options {
  role?: string
  links?: string[]
  centers?: Array<{ id: number; name: string; status: number }>
  /** What `GET /talent/dashboard` answers, given the call (the default narrows nothing). */
  dashboard?: (call: Call) => { data?: Record<string, unknown>; meta?: Record<string, unknown> } | unknown
}

async function openDashboard(opts: Options = {}) {
  const dashboardCalls: Call[] = []
  const screen = await myTalentScreen({
    role: opts.role ?? 'hr_manager',
    links: opts.links ?? WITH_RECRUITMENT,
    pathname: '/module/talent-management/talent-dashboard',
    respond: async (call) => {
      if (call.path.endsWith('/org-locations')) return { status: 1, message: 'ok', data: opts.centers ?? CENTERS }
      if (call.path.endsWith('/talent/dashboard/filters')) return { status: 1, message: 'ok', data: { departments: [{ id: 11, department: 'Science' }], locations: ['Surat'], business_units: [], business_units_available: false } }
      if (call.path.endsWith('/talent/dashboard')) {
        dashboardCalls.push(call)
        const own = opts.dashboard ? await opts.dashboard(call) : undefined
        const answer = (own ?? {}) as { data?: Record<string, unknown>; meta?: Record<string, unknown> }
        return { status: 1, message: 'Success', data: answer.data ?? dashboardData(), meta: { from: '2026-12-01', to: '2026-12-31', center: null, center_scope: { applied: [], not_applied: [] }, ...(answer.meta ?? {}) } }
      }
      return undefined
    },
  })
  active = screen
  const { TalentDashboard } = await import('../../components/domain/talent/dashboard/talent-dashboard')
  await screen.mount(screen.k.h(TalentDashboard, null), 150)
  return { screen, dashboardCalls }
}

const page = (screen: Screen) => textOf(screen.k.w.document.body)
const combo = (screen: Screen, label: string) => screen.k.one(`button[role="combobox"][aria-label="${label}"]`)
const region = (screen: Screen, testId: string) => screen.k.one(`[data-testid="${testId}"]`)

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

describe('the Center filter', () => {
  it('offers the organisation\'s centers, and the free-text Location filter is gone', async () => {
    const { screen } = await openDashboard()

    assert.ok(combo(screen, 'Filter by center'), 'a Center filter')
    assert.equal(combo(screen, 'Filter by location'), null, 'no Location filter')
    assert.doesNotMatch(page(screen), /\bLocation\b/)

    await screen.k.click(combo(screen, 'Filter by center')!)
    await screen.k.tick(10)
    assert.deepEqual(screen.k.all('[role="option"]').map((node) => textOf(node)), ['All', 'Adajan', 'Bopal'])
  })

  it('asks for the organisation\'s centers once, from the centers screen\'s own list', async () => {
    const { screen } = await openDashboard()
    const asked = screen.to('/org-locations')

    assert.equal(asked.length, 1)
    assert.equal(asked[0].method, 'GET')
    assert.equal(asked[0].query.get('status'), '1', 'only the active centers')
  })

  it('first asks with no center and no location at all', async () => {
    const { dashboardCalls } = await openDashboard()

    assert.equal(dashboardCalls.length, 1)
    assert.equal(dashboardCalls[0].query.has('location_id'), false)
    assert.equal(dashboardCalls[0].query.has('location'), false)
    assert.equal(dashboardCalls[0].query.get('from') !== null, true, 'the date range is still sent')
  })

  it('sends the chosen center\'s id as location_id, and never a location', async () => {
    const { screen, dashboardCalls } = await openDashboard()

    await choose(screen, 'Filter by center', 'Adajan')

    const last = dashboardCalls[dashboardCalls.length - 1]
    assert.equal(last.query.get('location_id'), '3', 'the id of Adajan, not its name')
    assert.equal(last.query.has('location'), false, 'no free-text location')
    assert.ok(dashboardCalls.every((call) => !call.query.has('location')), 'not in any request')
  })

  it('goes back to the whole organisation with All, sending no center', async () => {
    const { screen, dashboardCalls } = await openDashboard()

    await choose(screen, 'Filter by center', 'Bopal')
    assert.equal(dashboardCalls[dashboardCalls.length - 1].query.get('location_id'), '4')
    await choose(screen, 'Filter by center', 'All')

    assert.equal(dashboardCalls[dashboardCalls.length - 1].query.has('location_id'), false)
  })

  it('keeps the filter on the page while the new answer comes (the page is not swapped for a skeleton)', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    const { screen } = await openDashboard({
      dashboard: async (call) => {
        if (call.query.get('location_id') === '3') await held
        return undefined
      },
    })

    await choose(screen, 'Filter by center', 'Adajan')
    assert.ok(combo(screen, 'Filter by center'), 'the filter is still there while the answer is awaited')
    assert.equal(screen.k.one('[aria-busy="true"][aria-label="Loading talent dashboard"]'), null, 'no whole-page skeleton')
    assert.match(page(screen), /My action items/, 'and so are the cards')
    release()
    await screen.k.tick(100)
  })

  it('is switched off, with the reason, and says "None set up" when the organisation has no centers', async () => {
    const { screen } = await openDashboard({ centers: [] })
    const trigger = combo(screen, 'Filter by center')!

    assert.equal((trigger as HTMLButtonElement).disabled, true)
    assert.match(textOf(trigger), /None set up/)
    assert.equal(trigger.closest('[title]')?.getAttribute('title'), 'No centers are set up for this organisation yet. Add them under Organization Setup > Centers.')
  })

  it('does not draw the note while no center is chosen', async () => {
    const { screen } = await openDashboard()

    assert.equal(region(screen, 'talent-center-note'), null)
    assert.doesNotMatch(page(screen), /does not apply to hiring figures/)
  })

  it('prints the note once the server answers for a center, and says what it narrowed', async () => {
    const { screen } = await openDashboard({
      dashboard: (call) => (call.query.get('location_id') === '3'
        ? { meta: { center: { id: 3, name: 'Adajan' }, center_scope: { applied: ['performance'], not_applied: ['candidates'] } } }
        : undefined),
    })

    await choose(screen, 'Filter by center', 'Adajan')

    const note = textOf(region(screen, 'talent-center-note'))
    assert.match(note, /^The Center filter does not apply to hiring figures: open positions, candidates, the hiring pipeline, interviews and offers are for all centers\./)
    assert.match(note, /the people at Adajan/)
    assert.match(note, /people with no center are left out/)
  })

  it('does not draw the note for a center the server did not accept (it answers null)', async () => {
    const { screen } = await openDashboard({ dashboard: () => ({ meta: { center: null } }) })

    await choose(screen, 'Filter by center', 'Adajan')
    assert.equal(region(screen, 'talent-center-note'), null)
  })

  it('drops the hiring rows of the activity feed and says "All centers" on the hiring action rows, while a center is chosen', async () => {
    const { screen } = await openDashboard({
      dashboard: (call) => (call.query.get('location_id') === '3'
        ? { meta: { center: { id: 3, name: 'Adajan' } } }
        : undefined),
    })
    assert.match(page(screen), /Kavya Iyer moved to Interview Scheduled/, 'with no center the hiring row is there')

    await choose(screen, 'Filter by center', 'Adajan')

    const feed = textOf(region(screen, 'talent-recent-activity'))
    assert.doesNotMatch(feed, /Kavya Iyer/, 'no candidate rows')
    assert.match(feed, /Ravi Shah submitted voluntary/, 'the rows about people stay')
    assert.match(feed, /People at Adajan\. Hiring is not shown here\./)

    const actions = textOf(region(screen, 'talent-action-items'))
    assert.match(actions, /3 job openings close this week All centers\. Check the deadline/)
    assert.match(actions, /5 performance reviews have not been started At Adajan\. Remind the reviewers/)
  })
})

describe('an employee\'s own Talent screen never asks for the organisation\'s centers', () => {
  it('asks for nothing of the management dashboard, the filters or the centers', async () => {
    const screen = await myTalentScreen({
      role: 'employee',
      pathname: '/module/talent-management/talent-dashboard',
      respond: (call) => (call.path.endsWith('/me/talent/summary') ? ok(SUMMARY) : call.path.endsWith('/me/talent/onboarding') ? ok(ONBOARDING) : undefined),
    })
    active = screen
    const { TalentDashboard } = await import('../../components/domain/talent/dashboard/talent-dashboard')
    await screen.mount(screen.k.h(TalentDashboard, null), 100)

    assert.match(page(screen), /My Talent/)
    assert.equal(screen.to('/org-locations').length, 0, 'no list of centers')
    assert.equal(screen.calls.filter((call) => /\/talent\/dashboard/.test(call.path)).length, 0, 'no management dashboard')
  })
})

describe('My action items', () => {
  it('says what to do in sentences with the count agreeing, the three most worrying first and numbered, the rest under "Also open", and leaves out a row with nothing to do', async () => {
    const { screen } = await openDashboard()
    const card = region(screen, 'talent-action-items')!
    // a numbered row is [its number][its sentence and its next step]; the number is its own mark, so it is read apart from the sentence
    const numbered = Array.from(card.querySelectorAll('ol > li')).map((node) => {
      const [number, body] = Array.from(node.querySelectorAll('button > span')) as HTMLElement[]
      return `${number.textContent} | ${textOf(body)}`
    })
    const more = Array.from(card.querySelectorAll('ul > li')).map((node) => textOf(node as HTMLElement))

    assert.deepEqual(numbered, [
      '1 | 8 exit clearances are pending Chase the teams that have not signed off',
      '2 | 3 job openings close this week Check the deadline, then extend or close',
      '3 | 5 performance reviews have not been started Remind the reviewers, or reassign the review',
    ])
    assert.deepEqual(more, ['1 interview is waiting for feedback', '7 onboarding tasks are still open'])
    assert.doesNotMatch(textOf(card), /offer/i, 'the row with a count of 0 is not drawn')
    assert.match(textOf(card), /Also open/)
    assert.equal(card.querySelector('h2')?.textContent, 'My action items')
  })

  it('has no "View All" that only opens Recruitment', async () => {
    const { screen } = await openDashboard()

    assert.doesNotMatch(textOf(region(screen, 'talent-action-items')!), /View All/i)
    assert.equal(screen.k.all('button').filter((b) => textOf(b) === 'View All').length, 0)
  })

  it('opens the tab of the row, and the screen of the row', async () => {
    const { screen } = await openDashboard()
    const row = (title: string) => screen.k.all('[data-action] button').find((b) => textOf(b).includes(title))!

    await screen.k.click(row('3 job openings close'))
    assert.equal(screen.router.written.at(-1), `${RECRUITMENT_LINK}?tab=job-openings`)
    await screen.k.click(row('5 performance reviews'))
    assert.equal(screen.router.written.at(-1), '/module/talent-management/performance-reviews-and-appraisals?tab=reviews')
    await screen.k.click(row('8 exit clearances'))
    assert.equal(screen.router.written.at(-1), '/module/talent-management/offboarding')
  })

  it('says so, in a sentence, when there is nothing to do', async () => {
    const { screen } = await openDashboard({ dashboard: () => ({ data: dashboardData({ action_items: clone(ACTION_ITEMS).map((row) => ({ ...row, count: 0 })) }) }) })
    const card = region(screen, 'talent-action-items')!

    assert.match(textOf(card), /Nothing needs your attention right now\./)
    assert.equal(card.querySelectorAll('ol').length, 0)
  })
})

describe('Recent activity', () => {
  it('has the server\'s sentence on the first line, "Module - context" on the second and the time on the right, each row opening its module', async () => {
    const { screen } = await openDashboard()
    const card = region(screen, 'talent-recent-activity')!
    const rows = Array.from(card.querySelectorAll('ul > li')).map((node) => textOf(node as HTMLElement))

    assert.equal(rows.length, 4)
    assert.match(rows[0], /^Kavya Iyer moved to Interview Scheduled.* Recruitment - Mathematics Teacher$/)
    assert.match(rows[1], /Hema Rao updated the review for Asha Patel.* Performance$/)
    assert.doesNotMatch(rows[1], /Performance - Performance/, 'the module is said once')
    assert.match(rows[3], /Accountant$/)
    assert.equal(card.querySelector('h2')?.textContent, 'Recent activity')

    await screen.k.click(card.querySelectorAll('ul > li button')[2] as HTMLElement)
    assert.equal(screen.router.written.at(-1), '/module/talent-management/offboarding', 'the exit row opens Offboarding')
  })

  it('says the full date on hover over the short time', async () => {
    const { screen } = await openDashboard()
    const times = Array.from(region(screen, 'talent-recent-activity')!.querySelectorAll('li span[title]')).map((node) => node.getAttribute('title') ?? '')

    assert.ok(times.some((title) => /20 Dec 2026/.test(title)), times.join(' | '))
  })

  it('gives a done row and a worrying row a word and an icon, not only a colour', async () => {
    const { screen } = await openDashboard()
    const card = region(screen, 'talent-recent-activity')!
    const exit = Array.from(card.querySelectorAll('ul > li')).find((node) => textOf(node as HTMLElement).includes('Ravi Shah'))!
    const done = Array.from(card.querySelectorAll('ul > li')).find((node) => textOf(node as HTMLElement).includes('Meera Joshi'))!

    assert.match(exit.querySelector('.sr-only')?.textContent ?? '', /Needs attention\./)
    assert.match(done.querySelector('.sr-only')?.textContent ?? '', /Completed\./)
    assert.ok(exit.querySelector('svg'), 'with an icon')
    assert.equal(card.querySelectorAll('ul > li')[1].querySelector('.sr-only'), null, 'an ordinary row has neither')
  })

  it('has a Refresh in its header that asks the server again', async () => {
    const { screen, dashboardCalls } = await openDashboard()
    const before = dashboardCalls.length
    const refresh = screen.k.all('button').find((b) => b.getAttribute('aria-label') === 'Refresh recent activity')

    assert.ok(refresh)
    await screen.k.click(refresh)
    await screen.k.tick(100)
    assert.ok(dashboardCalls.length > before, 'asked again')
  })

  it('says what will appear here when nothing has happened yet', async () => {
    const { screen } = await openDashboard({ dashboard: () => ({ data: dashboardData({ activity: [] }) }) })

    assert.match(textOf(region(screen, 'talent-recent-activity')!), /Nothing has happened yet\. Actions across the talent modules appear here\./)
  })
})

describe('each card fails on its own', () => {
  const broken = () => ({ data: dashboardData({ action_items: [], section_errors: { action_items: 'This could not be loaded right now.' } }) })

  it('a list the server could not build shows its own sentence and "Try again", while the rest of the page is intact', async () => {
    const { screen } = await openDashboard({ dashboard: broken })
    const card = region(screen, 'talent-action-items')!

    assert.match(textOf(card), /This could not be loaded right now\./)
    assert.ok(Array.from(card.querySelectorAll('button')).some((b) => textOf(b) === 'Try again'))
    assert.ok(card.querySelector('[role="alert"]'))
    assert.doesNotMatch(textOf(card), /Nothing needs your attention/, 'a failure is not "nothing to do"')

    assert.match(textOf(region(screen, 'talent-recent-activity')!), /Kavya Iyer moved/, 'the feed is intact')
    assert.match(page(screen), /Open positions/, 'and so are the figures')
    assert.ok(region(screen, 'talent-quick-links'))
  })

  it('Try again asks the server again, and the card is whole when the answer is', async () => {
    let calls = 0
    const { screen } = await openDashboard({ dashboard: () => { calls += 1; return calls === 1 ? broken() : undefined } })

    await screen.k.click(Array.from(region(screen, 'talent-action-items')!.querySelectorAll('button')).find((b) => textOf(b) === 'Try again')!)
    await screen.k.tick(100)

    assert.equal(calls, 2)
    assert.match(textOf(region(screen, 'talent-action-items')!), /8 exit clearances are pending/)
  })

  it('a feed that could not be built fails alone as well', async () => {
    const { screen } = await openDashboard({ dashboard: () => ({ data: dashboardData({ activity: [], section_errors: { activity: 'This could not be loaded right now.' } }) }) })

    assert.match(textOf(region(screen, 'talent-recent-activity')!), /This could not be loaded right now\./)
    assert.match(textOf(region(screen, 'talent-action-items')!), /8 exit clearances are pending/)
  })

  it('a server that sends no section_errors at all (an older one) draws the cards as usual', async () => {
    const { screen } = await openDashboard({ dashboard: () => { const data = dashboardData(); delete (data as { section_errors?: unknown }).section_errors; return { data } } })

    assert.match(textOf(region(screen, 'talent-action-items')!), /8 exit clearances are pending/)
  })
})

describe('a card that is still waiting for its list', () => {
  it('says so in its own place, whatever the others show: "Loading <title>" for each of the three', async () => {
    const k = await kit()
    const { ActionItemsCard, QuickLinksCard, RecentActivityCard } = await import('../../components/domain/talent/dashboard/talent-dashboard-cards')
    const nothing = () => undefined

    await k.render(k.h('div', null,
      k.h(ActionItemsCard, { items: [], centerName: null, loading: true, onRetry: nothing, onOpen: nothing }),
      k.h(RecentActivityCard, { entries: [], centerName: null, loading: true, onRefresh: nothing, onOpen: nothing }),
      k.h(QuickLinksCard, { canOpen: () => true, isHrAdmin: true, onOpen: nothing }),
    ))

    assert.ok(k.one('[role="status"][aria-label="Loading My action items"]'))
    assert.ok(k.one('[role="status"][aria-label="Loading Recent activity"]'))
    assert.equal(k.all('[role="status"]').length, 2, 'the quick links need nothing from the server, so they are never "loading"')
    assert.match(k.bodyText(), /Create requisition/, 'and are drawn')
    assert.doesNotMatch(k.bodyText(), /Nothing needs your attention|Nothing has happened yet/, 'a list on its way is not an empty list')
  })
})

describe('Quick links', () => {
  const rowsOf = (screen: Screen) => Array.from(region(screen, 'talent-quick-links')!.querySelectorAll('li')).map((node) => textOf(node as HTMLElement))
  const headings = (screen: Screen) => Array.from(region(screen, 'talent-quick-links')!.querySelectorAll('h3')).map((node) => textOf(node as HTMLElement))

  it('groups seven create shortcuts Hiring, People and Performance for an HR manager', async () => {
    const { screen } = await openDashboard({ role: 'hr_manager' })

    assert.deepEqual(headings(screen), ['Hiring', 'People', 'Performance'])
    assert.deepEqual(rowsOf(screen), [
      'Create requisition', 'Add candidate', 'Schedule interview', 'Start an onboarding journey', 'Post an internal job', 'Record an exit', 'Launch a review cycle',
    ])
    assert.equal(region(screen, 'talent-quick-links')!.querySelector('h2')?.textContent, 'Quick links')
  })

  it('opens each screen on its own create form, through the ?action= contract', async () => {
    const { screen } = await openDashboard({ role: 'hr_manager' })
    const press = async (label: string) => {
      const button = Array.from(region(screen, 'talent-quick-links')!.querySelectorAll('button')).find((b) => textOf(b) === label)
      assert.ok(button, label)
      await screen.k.click(button)
      return screen.router.written.at(-1)
    }

    assert.equal(await press('Create requisition'), `${RECRUITMENT_LINK}?tab=requisitions&action=job`)
    assert.equal(await press('Add candidate'), `${RECRUITMENT_LINK}?tab=candidates&action=candidate`)
    assert.equal(await press('Schedule interview'), `${RECRUITMENT_LINK}?tab=interviews&action=interview`)
    assert.equal(await press('Start an onboarding journey'), '/module/talent-management/onboarding?action=new-journey')
    assert.equal(await press('Post an internal job'), '/module/talent-management/mobility-and-succession?action=create-job')
    assert.equal(await press('Record an exit'), '/module/talent-management/offboarding?action=create-case')
    assert.equal(await press('Launch a review cycle'), '/module/talent-management/performance-reviews-and-appraisals?action=create-cycle')
  })

  it('gives a person who may not create "Open <screen>" instead, one row per screen', async () => {
    const { screen } = await openDashboard({ role: 'reporting_manager' })

    assert.deepEqual(rowsOf(screen), ['Open Recruitment', 'Open Onboarding', 'Open Mobility', 'Open Offboarding', 'Open Performance'])
    const button = Array.from(region(screen, 'talent-quick-links')!.querySelectorAll('button')).find((b) => textOf(b) === 'Open Offboarding')!
    await screen.k.click(button)
    assert.equal(screen.router.written.at(-1), '/module/talent-management/offboarding', 'no action in the address')
  })

  it('shows no shortcut to a screen the person\'s menu does not hold', async () => {
    const { screen } = await openDashboard({ role: 'hr_manager', links: WITH_RECRUITMENT.filter((link) => !/recruitment|mobility/.test(link)) })

    assert.deepEqual(headings(screen), ['People', 'Performance'])
    assert.deepEqual(rowsOf(screen), ['Start an onboarding journey', 'Record an exit', 'Launch a review cycle'])
  })

  it('says so when no shortcut is available', async () => {
    const { screen } = await openDashboard({ role: 'hr_manager', links: ['/module/talent-management/talent-dashboard'] })
    const card = region(screen, 'talent-quick-links')!

    assert.match(textOf(card), /No shortcuts are available for your role\./)
    assert.equal(card.querySelectorAll('li').length, 0)
  })
})

describe('the three cards are laid out as one row', () => {
  it('sit in one twelve-column grid, 5, 4 and 3 wide, each as tall as its own content', async () => {
    const { screen } = await openDashboard()
    const grid = region(screen, 'talent-dashboard-cards')!

    assert.match(grid.className, /lg:grid-cols-12/)
    assert.match(grid.className, /items-start/)
    assert.deepEqual(Array.from(grid.children).map((child) => /lg:col-span-(\d+)/.exec(child.className)?.[1]), ['5', '4', '3'])
  })

  it('draws the cards with no uppercase labels, gradients or glass, and no text under 12px', async () => {
    const { screen } = await openDashboard()
    const html = region(screen, 'talent-dashboard-cards')!.innerHTML

    assert.doesNotMatch(html, /uppercase|tracking-(wide|wider|widest)|gradient|backdrop-blur|text-\[(9|10|11)px\]|bg-red-|bg-destructive\//i)
  })
})
