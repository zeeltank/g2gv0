import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type {
  CommandCenterCalendarEvent, CommandCenterData, CompetencyFilterOptions, CompetencyFilters,
} from '../../services/competency/command-center'
import { quickActionsFor } from '../../components/domain/competency/cm-dashboard-targets'
import {
  DEV_TENANT_6, IN_ORDER, LIVE_TENANT_6, NO_CENTERS, NOBODY, QUIET_QUEUES, TWO_CENTERS, WITH_CENTERS, payload,
} from './dashboard-fixtures'

/**
 * The capability Dashboard, redesigned (8 Dec 2026), rendered for real and clicked.
 *
 * What the owner said was wrong: it "looks hard to understand", the Business unit dropdown, a closed dropdown "Figures, work queues and recent activity" that held almost everything,
 * and a calendar that "is not working" (it was never a calendar: one line of text and a button). So this file pins: the page answers its questions at once with nothing behind a closed
 * section; the free-text filters are gone and Center, Department and Job role remain; every card is on screen together and fails on its own; the calendar is real; and every link
 * still opens a screen that exists in the menu. The data is shaped like the real dev organisation 6 (11 people, 5 who can be assessed, 12 requirements with 3 met, 56 ratings of which 30
 * are self-ratings).
 */

afterEach(disposeAll)

const TODAY = new Date(2026, 11, 8)
const MONTH = new Date(2026, 11, 1)

const EVENTS: CommandCenterCalendarEvent[] = [
  { date: '2026-11-23', kind: 'plan_due', count: 1, label: '1 plan due', overdue: true },
  { date: '2026-12-08', kind: 'assessment_due', count: 2, label: '2 assessments due', overdue: false },
  { date: '2026-12-12', kind: 'credential_expiry', count: 1, label: '1 credential expires', overdue: false },
  { date: '2026-12-15', kind: 'learning_due', count: 3, label: '3 learning assignments due', overdue: false },
  { date: '2026-12-18', kind: 'cycle_end', count: 1, label: 'Q4 review ends', overdue: false },
]

interface Opened { link: string; query?: string; name?: string }

type CalendarOver = Partial<{
  status: 'loading' | 'ready' | 'error' | 'unavailable'
  events: CommandCenterCalendarEvent[]
}>

async function mount(over: {
  data?: CommandCenterData | null
  filterOptions?: CompetencyFilterOptions
  filters?: CompetencyFilters
  notice?: string | null
  loading?: boolean
  error?: string | null
  /** false = the caller gives no calendar at all (an older caller). */
  calendar?: CalendarOver | false
} = {}) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  const opened: Opened[] = []
  const changed: Array<[string, string]> = []
  const flags = { dismissed: 0, reset: 0, retried: 0, calendarRetried: 0 }
  const months: Date[] = []
  const days: Array<Date | undefined> = []

  const calendar = over.calendar === false
    ? undefined
    : {
        status: over.calendar?.status ?? 'ready',
        events: over.calendar?.events ?? EVENTS,
        month: MONTH,
        onMonthChange: (m: Date) => { months.push(m) },
        selected: undefined,
        onSelect: (d: Date | undefined) => { days.push(d) },
        onRetry: () => { flags.calendarRetried++ },
      }

  await k.render(k.h(CommandCenterView, {
    filters: over.filters ?? {},
    onFilterChange: (key: string, value: string) => { changed.push([key, value]) },
    onReset: () => { flags.reset++ },
    loading: over.loading ?? false,
    error: over.error ?? null,
    onRetry: () => { flags.retried++ },
    data: over.data === undefined ? payload() : over.data,
    filterOptions: over.filterOptions ?? NO_CENTERS,
    notice: over.notice ?? null,
    onDismissNotice: () => { flags.dismissed++ },
    onOpen: (link: string, query?: string, name?: string) => { opened.push({ link, query, name }) },
    today: TODAY,
    calendar,
  }))
  return { k, opened, changed, flags, months, days }
}

type Kit = Awaited<ReturnType<typeof kit>>

/** The text of one card, found by its test id. */
const card = (k: Kit, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

const CARDS = ['dash-ready', 'dash-next', 'dash-gaps', 'dash-calendar', 'dash-by-center', 'dash-progress', 'dash-activity']

const LINKS = {
  library: '/module/capability-intelligence/competency-library',
  framework: '/module/capability-intelligence/competency-framework',
  audit: '/module/capability-intelligence/audit',
  assessments: '/module/lms/assessments',
  gapInbox: '/module/lms/training-and-records/capability-gap-inbox',
  certifications: '/module/talent-management/certifications',
  development: '/module/talent-management/development-and-career-paths',
  profiles: '/module/talent-management/employee-profiles',
}

/* ------------------------------------------------------------------ the page */

describe('capability dashboard - a page a person can understand at once', () => {
  it('opens on one plain sentence built from the numbers, then the two questions that matter', async () => {
    const { k } = await mount()

    assert.equal(k.all('h1').length, 1)
    assert.equal(k.one('h1')?.textContent, 'Dashboard')
    assert.match(
      k.bodyText(),
      /25% of 12 role requirements are met\. 46% of the ratings behind this were given by an assessor or a test\. 4 things need you\./,
    )
    assert.match(card(k, 'dash-ready'), /Are we ready\?/)
    assert.match(card(k, 'dash-next'), /Do these next/)
  })

  it('nothing is behind a closed section: every card is on the page at once, and the old dropdown is gone', async () => {
    const { k } = await mount()

    for (const id of CARDS) assert.ok(k.one(`[data-testid="${id}"]`), `${id} is on the page`)
    assert.equal(k.one('#dashboard-more-detail'), null, 'no closed section to open')
    assert.equal(k.all('h2 > button').length, 0, 'no heading is a button that opens something')
    assert.doesNotMatch(k.bodyText(), /Figures, work queues and recent activity|Summary tiles, progress, shortcuts and the assessment calendar|More detail/)
  })

  it('the old fake calendar bar and the six identical counters are gone, the counts are one quiet line', async () => {
    const { k } = await mount()

    assert.doesNotMatch(k.bodyText(), /View Calendar|Assessment Calendar \(Next 60 Days\)|View all|View details|Quick Actions/)
    assert.ok(k.one('nav[aria-label="Library at a glance"]'))
    assert.deepEqual(k.all('nav[aria-label="Library at a glance"] button').map((b) => b.textContent?.trim()), [
      '30 competencies', '10 active frameworks', '3 of 8 job roles mapped', '0 active assessments', '0 valid credentials', '1 active development plan',
    ])
  })

  it('the free-text Business unit, Role location and Job family filters are gone; Center, Department and Job role stay', async () => {
    const { k } = await mount({ filterOptions: TWO_CENTERS })

    for (const gone of ['Business Unit', 'Business unit', 'Role location', 'Job Family', 'Job family', 'Location']) {
      assert.equal(k.one(`button[aria-label="${gone}"]`), null, `${gone} is not offered`)
    }
    for (const kept of ['Center', 'Department', 'Job role']) assert.ok(k.one(`button[aria-label="${kept}"]`), `${kept} is offered`)
    assert.equal(k.all('[role="group"][aria-label="Filters"] button[aria-label]').length, 3, 'exactly three dropdowns')
  })

  it('Clear filters appears only while something is filtered, and clears', async () => {
    const quiet = await mount()
    assert.equal(quiet.k.withText('Clear filters'), null)
    await disposeAll()

    const filtered = await mount({ filters: { jobrole: 'Full Stack Developer' } })
    await filtered.k.click(filtered.k.withText('Clear filters')!)
    assert.equal(filtered.flags.reset, 1)
  })

  it('a whole-page failure shows one retryable error; loading shows a skeleton; neither shows stale cards', async () => {
    const broken = await mount({ data: null, error: 'Server error' })
    assert.match(broken.k.bodyText(), /Couldn’t load the dashboard/)
    await broken.k.click(broken.k.withText('Retry')!)
    assert.equal(broken.flags.retried, 1)
    assert.equal(broken.k.one('[data-testid="dash-ready"]'), null)
    await disposeAll()

    const loading = await mount({ data: null, loading: true })
    assert.ok(loading.k.one('[role="status"][aria-label="Loading the dashboard"]'))
    assert.equal(loading.k.one('[data-testid="dash-ready"]'), null)
  })
})

/* ------------------------------------------------------------------ the shortcuts */

describe('capability dashboard - the Create menu (one place for the shortcuts, not two)', () => {
  it('HR and admin are offered all six, including Rate someone; everyone else keeps five', () => {
    assert.equal(quickActionsFor(true).length, 6)
    assert.ok(quickActionsFor(true).some((q) => /Rate someone/.test(q.label)))

    const others = quickActionsFor(false).map((q) => q.label)
    assert.equal(others.length, 5)
    assert.equal(others.some((l) => /Rate someone/.test(l)), false)
    for (const label of ['Add a competency', 'Set role requirements', 'Launch an assessment', 'Create a development plan', 'Add a certification']) assert.ok(others.includes(label), label)
  })

  it('there is a Create button, and no second Quick Actions card', async () => {
    const { k } = await mount()
    assert.ok(k.withText('Create'))
    assert.doesNotMatch(k.bodyText(), /Quick Actions/)
  })
})

/* ------------------------------------------------------------------ links */

describe('capability dashboard - every link opens a screen that exists in the menu', () => {
  it('the do-these-next rows open the screen that deals with each', async () => {
    const { k, opened } = await mount()

    await k.click(k.one('[data-action="overdue_plans"] button')!)
    await k.click(k.one('[data-action="next_levels"] button')!)
    await k.click(k.one('[data-action="next_verify"] button')!)
    await k.click(k.one('[data-action="next_course"] button')!)

    assert.deepEqual(opened, [
      { link: LINKS.development, query: undefined, name: 'Development & Career Paths' },
      { link: LINKS.framework, query: '?tab=requirements', name: 'Competency Framework' },
      { link: LINKS.assessments, query: undefined, name: 'Assessments' },
      { link: LINKS.gapInbox, query: undefined, name: 'Capability Gap Inbox' },
    ])
    assert.match(k.bodyText(), /Are we ready\?/, 'the dashboard is still standing after the clicks')
  })

  it('each library count, each progress row and the activity link open their own screen, and none uses the old dead module path', async () => {
    const { k, opened } = await mount()

    for (const b of k.all('nav[aria-label="Library at a glance"] button')) await k.click(b)
    for (const b of k.all('[aria-label="Progress"] button')) await k.click(b)
    await k.click(k.one('button[aria-label="See all activity in the audit log"]')!)

    assert.equal(opened.length, 6 + 4 + 1)
    const known = new Set(Object.values(LINKS))
    for (const o of opened) {
      assert.ok(known.has(o.link), `unexpected target ${o.link}`)
      assert.ok(!o.link.includes('competency-management'), 'the old, dead module path must be gone')
    }
    // "job roles mapped" and the roles-mapped progress row both land on the Requirements tab
    assert.deepEqual(opened.filter((o) => o.query).map((o) => o.query), ['?tab=requirements', '?tab=requirements'])
  })

  it('a message about a screen the profile cannot open is shown and can be dismissed', async () => {
    const { k, flags } = await mount({ notice: 'You do not have access to Assessments. Ask an administrator to grant it under Role & Permissions.' })
    assert.match(k.bodyText(), /You do not have access to Assessments/)
    await k.click(k.withText('Dismiss')!)
    assert.equal(flags.dismissed, 1)
  })
})

/* ------------------------------------------------------------------ Center */

describe('capability dashboard - Center', () => {
  it('the filter is disabled, with the reason, when there are no centers; enabled when there are', async () => {
    const none = await mount({ filterOptions: NO_CENTERS })
    const trigger = none.k.one('button[aria-label="Center"]')
    assert.equal(trigger?.hasAttribute('disabled'), true)
    assert.match(trigger?.closest('[title]')?.getAttribute('title') ?? '', /No centers are set up/)
    await disposeAll()

    const some = await mount({ filterOptions: TWO_CENTERS })
    assert.equal(some.k.one('button[aria-label="Center"]')?.hasAttribute('disabled'), false)
  })

  it('shows each center as a share of its assessed people who meet every requirement', async () => {
    const { k } = await mount({ data: payload({ capability: WITH_CENTERS }), filterOptions: TWO_CENTERS })
    const text = card(k, 'dash-by-center')

    assert.match(text, /Adajan.*50%/)
    assert.match(text, /1 of 2 assessed people meet every requirement/)
    assert.match(text, /Pal.*Not assessed/)
    assert.match(text, /3 people have no center\./)
  })

  it('clicking a center filters to it; clicking it again clears the filter; "No center" is not a button', async () => {
    const data = payload({ capability: WITH_CENTERS })
    const first = await mount({ data, filterOptions: TWO_CENTERS })
    const adajan = first.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!
    assert.equal(adajan.getAttribute('aria-pressed'), 'false')
    await first.k.click(adajan)
    assert.deepEqual(first.changed, [['location_id', '54']])
    assert.equal(first.k.all('button').some((b) => b.textContent?.startsWith('No center')), false)
    await disposeAll()

    const second = await mount({ data, filterOptions: TWO_CENTERS, filters: { location_id: '54' } })
    const chosen = second.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!
    assert.equal(chosen.getAttribute('aria-pressed'), 'true')
    await second.k.click(chosen)
    assert.deepEqual(second.changed, [['location_id', 'all']])
  })

  it('with no centers it says so plainly and offers to create one; where the feature is not installed there is nothing to create', async () => {
    const some = await mount()
    assert.match(card(some.k, 'dash-by-center'), /No Centers are set up for this organisation yet/)
    await some.k.click(some.k.withText('Create a Center')!)
    assert.deepEqual(some.opened.map((o) => o.name), ['Centers'])
    await disposeAll()

    const notInstalled = await mount({ data: payload({ scope: { centers_ready: false, location_id: null, center: null, people_in_scope: 11, filter_applied: false } }) })
    assert.match(card(notInstalled.k, 'dash-by-center'), /Centers are not available on this system yet/)
    assert.equal(notInstalled.k.withText('Create a Center'), null)
  })

  it('says which counts ignore the center only once a center is chosen', async () => {
    const off = await mount()
    assert.equal(off.k.one('[data-testid="dash-note"]'), null)
    await disposeAll()

    const on = await mount({
      data: payload({ scope: { centers_ready: true, location_id: 54, center: 'Adajan', people_in_scope: 2, filter_applied: true } }),
      filterOptions: TWO_CENTERS,
      filters: { location_id: '54' },
    })
    assert.match(on.k.one('[data-testid="dash-note"]')?.textContent ?? '', /always cover the whole institute/)
    assert.match(card(on.k, 'dash-ready'), /Adajan/, 'the card says which center it is about')
  })
})

/* ------------------------------------------------------------------ honest figures */

describe('capability dashboard - honest figures', () => {
  it('are we ready: the figure, who is counted, and what is not rated yet', async () => {
    const { k } = await mount()
    const text = card(k, 'dash-ready')

    assert.match(text, /25%/)
    assert.match(text, /of role requirements are met/)
    assert.match(text, /11 people in view/)
    assert.match(text, /0 of 5 people who can be assessed meet every requirement\./)
    assert.match(text, /7 role requirements have not been rated yet\./)
  })

  it('can I trust it: the bar names and counts the checked and the self-ratings, and is described for a screen reader', async () => {
    const { k } = await mount()
    const text = card(k, 'dash-ready')

    assert.match(text, /Given by an assessor or a test26 · 46%/)
    assert.match(text, /Self-ratings, not yet checked30 · 54%/)
    assert.equal(k.one('[data-testid="dash-ready"] [role="img"]')?.getAttribute('aria-label'), '26 of 56 ratings were given by an assessor or a test, 30 are self-ratings')
  })

  it('a ring with nothing to measure says "No data yet", never 0%; a real 0 still says 0%', async () => {
    const { k } = await mount()
    const rows = k.all('[aria-label="Progress"] li').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())

    assert.deepEqual(rows, [
      'Job roles mapped38%3 of 8',
      'Assessments completedNo data yet',
      'Credentials validNo data yet',
      'Development plans completed0%0 of 1',
    ])
  })

  it('a capability block that could not be measured does not take the rest of the page down', async () => {
    const { k, flags } = await mount({ data: payload({ capability: null }) })

    assert.match(card(k, 'dash-ready'), /Capability health could not be measured right now/)
    for (const id of ['dash-next', 'dash-gaps', 'dash-calendar', 'dash-progress', 'dash-activity']) assert.ok(k.one(`[data-testid="${id}"]`), `${id} still shows`)
    assert.doesNotMatch(k.bodyText(), /role requirements are met/, 'no sentence is made up when there is nothing to say')
    await k.click(k.withText('Try again')!)
    assert.equal(flags.retried, 1)
  })

  it('nobody in view says why, in the words the team view uses', async () => {
    const { k } = await mount({ data: payload({ capability: NOBODY }) })
    assert.match(card(k, 'dash-ready'), /No active people in this view/)
    assert.doesNotMatch(k.bodyText(), /role requirements are met/)
  })

  it('an organisation in order is told nothing needs its attention, in the sentence and in the card', async () => {
    const { k } = await mount({ data: payload({ capability: IN_ORDER, work_queues: QUIET_QUEUES }) })

    assert.match(k.bodyText(), /95% of 20 role requirements are met\./)
    assert.match(k.bodyText(), /Nothing needs your attention\./)
    assert.match(card(k, 'dash-next'), /Nothing needs your attention\./)
    assert.equal(k.all('[data-testid="dash-next"] button').length, 0)
  })

  it('do these next: the first three are numbered, the rest are listed beneath, and an open assessment is information', async () => {
    const queues = payload().work_queues.map((q) => ({ ...q, count: { open_assessments: 6, overdue_plans: 1 }[q.key] ?? 0 }))
    const { k } = await mount({ data: payload({ work_queues: queues }) })

    assert.deepEqual(k.all('[data-testid="dash-next"] ol > li').map((li) => li.getAttribute('data-action')), ['overdue_plans', 'next_levels', 'next_verify'])
    assert.deepEqual(k.all('[data-testid="dash-next"] ul > li').map((li) => li.getAttribute('data-action')), ['next_course', 'open_assessments'])
    assert.match(k.bodyText(), /4 things need you\./, 'the six open assessments are not counted as a task')
  })

  it('where the gaps are: each row says who is below and whether a course exists, and Fix goes to the right screen', async () => {
    const { k, opened } = await mount({ data: payload({ capability: { ...LIVE_TENANT_6, top_gaps_total: 38 } }) })
    const text = card(k, 'dash-gaps')

    assert.match(text, /Showing the 2 biggest of 38 gaps\./)
    assert.match(text, /Back-End Design and Development.*2 below/)
    assert.match(text, /Needs level 3, mandatory · course linked/)
    assert.match(text, /Needs level 3, mandatory · 1 not rated · no course yet/)

    await k.click(k.one('li[data-row="442"] button')!) // a course exists: work the people below it
    await k.click(k.one('li[data-row="443"] button')!) // no course yet: the gap inbox
    assert.deepEqual(opened.map((o) => o.link), ['/module/lms/training-and-records/assignments', LINKS.gapInbox])
    assert.deepEqual(opened.map((o) => o.name), ['Assignments', 'Capability Gap Inbox'])
  })

  it('with no gaps it says whether that is because nobody was measured or because nobody is below', async () => {
    const unmeasured = await mount({ data: payload({ capability: { ...DEV_TENANT_6, top_gaps: [], people: { ...DEV_TENANT_6.people, measured: 0 } } }) })
    assert.match(card(unmeasured.k, 'dash-gaps'), /Nobody has been measured yet, so there are no gaps to show\./)
    await disposeAll()

    const fine = await mount({ data: payload({ capability: { ...IN_ORDER, top_gaps: [] } }) })
    assert.match(card(fine.k, 'dash-gaps'), /Nobody who has been measured is below their required level\./)
  })

  it('recent activity lists who did what and when, or says there is none', async () => {
    const quiet = await mount()
    assert.match(card(quiet.k, 'dash-activity'), /No recent activity\./)
    await disposeAll()

    const busy = await mount({ data: payload({ recent_activity: [{ id: 1, user: 'Asha Patel', action: 'Approved a development plan', time: '2 hours ago', timestamp: null }] }) })
    assert.match(card(busy.k, 'dash-activity'), /Asha Patel.*2 hours ago.*Approved a development plan/)
  })
})

/* ------------------------------------------------------------------ the calendar */

describe('capability dashboard - the calendar is real', () => {
  it('shows the month, and under it what is overdue and what is coming, each opening the screen that deals with it', async () => {
    const { k, opened } = await mount()
    const text = card(k, 'dash-calendar')

    assert.match(text, /December 2026/)
    assert.match(text, /Overdue and the next 14 days/)
    assert.deepEqual(k.all('[data-testid="dash-calendar"] li[data-event]').map((li) => li.getAttribute('data-event')), ['plan_due', 'assessment_due', 'credential_expiry', 'learning_due', 'cycle_end'])
    assert.match(text, /Overdue · Mon 23 Nov/)

    for (const row of k.all('[data-testid="dash-calendar"] li[data-event] button')) await k.click(row)
    assert.deepEqual(opened.map((o) => o.name), ['Development & Career Paths', 'Assessments', 'Certifications', 'Assignments', 'Assessments'])
  })

  it('days with something on them say so to a screen reader, and the month can be paged', async () => {
    const { k, months } = await mount()
    const day = k.all('[data-testid="dash-calendar"] button').find((b) => /Tuesday 8 December 2026/.test(b.getAttribute('aria-label') ?? ''))
    assert.match(day?.getAttribute('aria-label') ?? '', /2 items scheduled/)

    await k.click(k.all('[data-testid="dash-calendar"] button').find((b) => /next month/i.test(b.getAttribute('aria-label') ?? ''))!)
    assert.equal(months.length, 1)
    assert.equal(months[0].getMonth(), 0)
  })

  it('an empty calendar says nothing is scheduled and offers to launch an assessment', async () => {
    const { k, opened } = await mount({ calendar: { events: [] } })
    assert.match(card(k, 'dash-calendar'), /Nothing scheduled/)
    await k.click(k.withText('Launch an assessment')!)
    assert.equal(opened[0].name, 'Assessments')
  })

  it('it fails alone: loading, an error you can retry, and a server that does not have it yet - the figures are never blanked', async () => {
    const loading = await mount({ calendar: { status: 'loading', events: [] } })
    assert.ok(loading.k.one('[data-testid="dash-calendar"] [role="status"]'))
    assert.match(card(loading.k, 'dash-ready'), /25%/)
    await disposeAll()

    const broken = await mount({ calendar: { status: 'error', events: [] } })
    assert.match(card(broken.k, 'dash-calendar'), /The calendar could not be loaded\./)
    await broken.k.click(broken.k.withText('Try again')!)
    assert.equal(broken.flags.calendarRetried, 1)
    assert.match(card(broken.k, 'dash-ready'), /25%/)
    await disposeAll()

    for (const over of [{ calendar: { status: 'unavailable' as const, events: [] } }, { calendar: false as const }]) {
      const old = await mount(over)
      assert.match(card(old.k, 'dash-calendar'), /The calendar is not available on this server yet\./)
      assert.match(card(old.k, 'dash-ready'), /25%/)
      await disposeAll()
    }
  })
})
