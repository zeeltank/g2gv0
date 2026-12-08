import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type {
  CapabilityHealth, CommandCenterData, CompetencyFilterOptions, CompetencyFilters,
} from '../../services/competency/command-center'

/**
 * The capability dashboard, rendered for real and clicked.
 *
 * What the first group pins down is what was wrong on screen: tiles, rings, queue rows and "view all" links pushed `/module/competency-management/...` (a module that is
 * not in the menu), the "Map Role Requirements" action crashed the page, a ring with nothing to measure read "0%", and there was no Center filter. The data
 * is shaped exactly like CommandCenterService's answer for live tenant 6 (11 people, 5 assessable, 9 gap rows) - the numbers its oracle check matched.
 *
 * DA2 (5 Dec 2026, the owner's chosen mock-up A): the page opens on three questions (are we ready, can I trust it, what should I do next), the biggest gaps with a Fix button, and the By
 * Center card. Everything the Dashboard showed before is still there, one click down under "Figures, work queues and recent activity" (it opens by itself when the capability block
 * could not be measured). The second half of this file pins the new elements on the real dev tenant-6 shape (11 people, 5 assessable, 0 meeting all, 56 ratings of which 30 are self-ratings).
 */

afterEach(disposeAll)

const LIVE_TENANT_6: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 5, with_gap: 5, meeting_all: 0 },
  requirements: { total: 16, met: 5, gap: 9, unmeasured: 2, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [
    { competency_id: 442, name: 'Back-End Design and Development', required: 3, mandatory: true, people_below: 2, people_unmeasured: 0, worst_gap: 2, has_course: true },
    { competency_id: 443, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 2, has_course: false },
  ],
  evidence: { ratings: 80, self_reported: 11, assessor_rated: 69, last_rated_at: '2026-10-14 13:16:47' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

/** Dev organisation 6 as the server answers it today. */
const DEV_TENANT_6: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 2, with_gap: 2, meeting_all: 0 },
  requirements: { total: 12, met: 3, gap: 2, unmeasured: 7, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [
    { competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 0.73, has_course: false },
    { competency_id: 435, name: 'Pipeline and Record Discipline', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 0.6, has_course: false },
  ],
  evidence: { ratings: 56, self_reported: 30, assessor_rated: 26, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

/** An organisation in order: every role states levels, most ratings are verified, the one gap has a course. */
const IN_ORDER: CapabilityHealth = {
  ...DEV_TENANT_6,
  people: { in_scope: 11, with_role: 11, assessable: 11, measured: 11, with_gap: 1, meeting_all: 10 },
  roles: { in_use: 8, with_requirements: 8 },
  top_gaps: [{ competency_id: 442, name: 'Back-End Design and Development', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 1, has_course: true }],
  evidence: { ratings: 56, self_reported: 10, assessor_rated: 46, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 0, requirements_without_level: 0 },
}

const WITH_CENTERS: CapabilityHealth = {
  ...LIVE_TENANT_6,
  by_center: [
    { center_id: 54, center: 'Adajan', people: 2, assessable: 2, measured: 2, with_gap: 1, meeting_all: 1 },
    { center_id: 55, center: 'Pal', people: 2, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
    { center_id: null, center: 'No center', people: 3, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
  ],
  diagnostics: { ...LIVE_TENANT_6.diagnostics, people_without_center: 3 },
}

function payload(over: Partial<CommandCenterData> = {}): CommandCenterData {
  return {
    scope: { centers_ready: true, location_id: null, center: null, people_in_scope: 11, filter_applied: false },
    summary: [
      { key: 'competencies', label: 'Total Competencies', value: 30, desc: 'Published', scope: 'institute' },
      { key: 'frameworks', label: 'Active Frameworks', value: 10, desc: 'Active', scope: 'institute' },
      { key: 'roles_mapped', label: 'Job Roles Mapped', value: 3, total: 8, desc: 'Of 8 roles in use', scope: 'center' },
      { key: 'assessments', label: 'Active Assessments', value: 0, desc: 'In progress', scope: 'center' },
      { key: 'certifications', label: 'Certifications', value: 0, desc: 'Valid', scope: 'center' },
      { key: 'development_plans', label: 'Development Plans', value: 1, desc: 'Active', scope: 'center' },
    ],
    progress: [
      { key: 'role_mapping', title: 'Role Mapping Completion', percent: 38, current: 3, total: 8, sub: 'Roles in use mapped', scope: 'center' },
      { key: 'assessment', title: 'Assessment Completion', percent: null, current: 0, total: 0, sub: 'Completed Assessments', scope: 'center' },
      { key: 'certification', title: 'Certification Compliance', percent: null, current: 0, total: 0, sub: 'Valid Certifications', scope: 'center' },
      { key: 'development', title: 'Development Plan Completion', percent: 0, current: 0, total: 1, sub: 'Completed Plans', scope: 'center' },
    ],
    capability: LIVE_TENANT_6,
    work_queues: [
      { key: 'my_approvals', label: 'Pending My Approvals', count: 0, scope: 'you' },
      { key: 'pending_reviews', label: 'Pending Reviews', count: 0, scope: 'center' },
      { key: 'open_assessments', label: 'Open Assessments', count: 0, scope: 'center' },
      { key: 'expiring_certifications', label: 'Expiring Certifications (90 Days)', count: 0, scope: 'center' },
      { key: 'overdue_plans', label: 'Overdue Development Plans', count: 1, scope: 'center' },
      { key: 'capability_gaps', label: 'Capability Gaps Needing a Course', count: 0, scope: 'institute' },
    ],
    recent_activity: [],
    assessment_calendar: { cycle: null, upcoming_count: 0 },
    ...over,
  }
}

const NO_CENTERS: CompetencyFilterOptions = {
  departments: [], jobroles: [], locations: [], business_units: [], job_families: [],
  centers: [], centers_available: false, centers_reason: 'No centers are set up for this organisation yet. Add them under Organization Setup > Centers.',
}
const TWO_CENTERS: CompetencyFilterOptions = {
  ...NO_CENTERS,
  centers: [{ value: '54', label: 'Adajan' }, { value: '55', label: 'Pal' }],
  centers_available: true,
  centers_reason: null,
}

interface Opened { link: string; query?: string; name?: string }

const MORE_DETAIL = /Figures, work queues and recent activity/

async function mount(over: {
  data?: CommandCenterData | null
  filterOptions?: CompetencyFilterOptions
  filters?: CompetencyFilters
  notice?: string | null
  canRateOthers?: boolean
  /** Open the "Figures, work queues and recent activity" section (it is closed until somebody clicks it). */
  details?: boolean
} = {}) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  const opened: Opened[] = []
  const changed: Array<[string, string]> = []
  const flags = { dismissed: 0, reset: 0 }
  const view = () => k.h(CommandCenterView, {
    filters: over.filters ?? {},
    onFilterChange: (key: string, value: string) => { changed.push([key, value]) },
    onReset: () => { flags.reset++ },
    loading: false,
    error: null,
    onRetry: () => undefined,
    data: over.data === undefined ? payload() : over.data,
    filterOptions: over.filterOptions ?? NO_CENTERS,
    notice: over.notice ?? null,
    onDismissNotice: () => { flags.dismissed++ },
    onOpen: (link: string, query?: string, name?: string) => { opened.push({ link, query, name }) },
    ...(over.canRateOthers === undefined ? {} : { canRateOthers: over.canRateOthers }),
  })
  await k.render(view())
  if (over.details) await k.click(detailsToggle(k)!)
  return { k, opened, changed, flags }
}

type Kit = Awaited<ReturnType<typeof kit>>

const buttonsWithText = (k: Kit, text: string) =>
  k.all('button').filter((b) => b.textContent?.trim() === text)

const detailsToggle = (k: Kit) => k.all('button').find((b) => MORE_DETAIL.test(b.textContent ?? ''))

/** The text of one card, found by its test id. */
const card = (k: Kit, id: string) => k.one(`[data-testid="${id}"]`)?.textContent ?? ''

describe('capability dashboard - who is offered the Rate someone shortcut (QF7)', () => {
  it('HR / admin (the default) are offered it, and it opens Employee Profiles', async () => {
    const { k, opened } = await mount({ details: true })
    const rate = k.all('button').filter((b) => /Rate someone/.test(b.textContent ?? ''))
    assert.equal(rate.length, 1, 'the Quick Actions card carries the shortcut')
    await k.click(rate[0])
    assert.equal(opened.length, 1)
    assert.match(opened[0].link, /employee-profiles/)
  })

  it('a person who may not rate others is not offered it, and keeps the other five shortcuts', async () => {
    const { k } = await mount({ canRateOthers: false, details: true })
    assert.equal(k.all('button').filter((b) => /Rate someone/.test(b.textContent ?? '')).length, 0)
    for (const label of ['Add a competency', 'Launch an assessment', 'Create a development plan', 'Add a certification']) {
      assert.ok(k.all('button').some((b) => (b.textContent ?? '').includes(label)), `${label} is still there`)
    }
    assert.equal(k.all('button').filter((b) => (b.textContent ?? '').includes('Set role requirements')).length, 1, 'the Set role requirements shortcut remains')
  })
})

describe('capability dashboard - links', () => {
  it('every tile, ring, queue row, quick action and "view" link opens a screen that exists in the menu', async () => {
    const { k, opened } = await mount({ details: true })

    // the section that holds the old Dashboard (the three questions have their own buttons, tested below)
    const detail = k.all('#dashboard-more-detail button')
    const clickable = [
      ...detail.filter((b) => b.textContent?.trim() === 'View all'),                       // 6 summary tiles
      ...detail.filter((b) => b.textContent?.trim() === 'View details'),                   // 4 progress rings
      ...detail.filter((b) => b.textContent?.trim() === 'View all activity'),
      ...detail.filter((b) => b.textContent?.trim() === 'View Calendar'),
      ...detail.filter((b) => /Pending My Approvals|Pending Reviews|Open Assessments|Expiring Certifications|Overdue Development Plans|Capability Gaps Needing a Course/.test(b.textContent ?? '')),
      ...detail.filter((b) => /Add a competency|Set role requirements|Rate someone|Launch an assessment|Create a development plan|Add a certification/.test(b.textContent ?? '')),
    ]
    // 6 tiles + 4 rings + activity + calendar + 6 queue rows + 6 quick actions
    assert.equal(clickable.length, 6 + 4 + 1 + 1 + 6 + 6, 'the dashboard should expose 24 clickable links below the three questions')

    for (const el of clickable) await k.click(el)

    assert.equal(opened.length, clickable.length)
    const known = new Set([
      '/module/capability-intelligence/competency-library',
      '/module/capability-intelligence/competency-framework',
      '/module/capability-intelligence/audit',
      '/module/lms/assessments',
      '/module/lms/training-and-records/capability-gap-inbox',
      '/module/talent-management/certifications',
      '/module/talent-management/development-and-career-paths',
      '/module/talent-management/employee-profiles',
    ])
    for (const o of opened) {
      assert.ok(known.has(o.link), `unexpected target ${o.link}`)
      assert.ok(!o.link.includes('competency-management'), 'the old, dead module path must be gone')
    }
  })

  it('"Set role requirements" opens the Requirements tab instead of crashing the page', async () => {
    const { k, opened } = await mount({ details: true })
    // two ways in: the "What should I do next" button and the Quick Action (the old one crashed the whole screen)
    const actions = [...buttonsWithText(k, 'Open Role Requirements'), ...k.all('button').filter((b) => b.textContent?.includes('Set role requirements'))]
    assert.equal(actions.length, 2, 'the shortcut must be on the screen twice: the next-action button and the Quick Action')

    for (const action of actions) await k.click(action)

    assert.deepEqual(opened, [
      { link: '/module/capability-intelligence/competency-framework', query: '?tab=requirements', name: 'Competency Framework' },
      { link: '/module/capability-intelligence/competency-framework', query: '?tab=requirements', name: 'Competency Framework' },
    ])
    assert.match(k.bodyText(), /Are we ready\?/, 'the dashboard must still be standing after the click')
  })

  it('"Job Roles Mapped" and its ring land on the Requirements tab', async () => {
    const { k, opened } = await mount({ details: true })
    await k.click(buttonsWithText(k, 'View all')[2])
    await k.click(buttonsWithText(k, 'View details')[0])

    assert.deepEqual(opened.map((o) => o.query), ['?tab=requirements', '?tab=requirements'])
  })

  it('a message about a screen the profile cannot open is shown, and can be dismissed', async () => {
    const { k, flags } = await mount({ notice: 'You do not have access to Assessments. Ask an administrator to grant it under Role & Permissions.' })
    assert.match(k.bodyText(), /You do not have access to Assessments/)

    await k.click(buttonsWithText(k, 'Dismiss')[0])

    assert.equal(flags.dismissed, 1)
  })
})

describe('capability dashboard - Center filter', () => {
  it('is disabled, with the reason, when the institute has no centers (tenant 6 today)', async () => {
    const { k } = await mount({ filterOptions: NO_CENTERS })
    const trigger = k.one('button[aria-label="Center"]')

    assert.ok(trigger, 'the Center filter must be on the screen')
    assert.equal(trigger.hasAttribute('disabled'), true)
    assert.match(trigger.closest('[title]')?.getAttribute('title') ?? '', /No centers are set up/)
  })

  it('is enabled when centers exist', async () => {
    const { k } = await mount({ filterOptions: TWO_CENTERS })

    assert.equal(k.one('button[aria-label="Center"]')?.hasAttribute('disabled'), false)
  })

  it('the old free-text location filter is relabelled so it cannot be mistaken for a Center', async () => {
    const { k } = await mount()

    assert.ok(k.one('button[aria-label="Role location"]'))
    assert.equal(k.one('button[aria-label="Location"]'), null)
  })

  it('clicking a center in the comparison table filters to it; clicking it again clears the filter', async () => {
    const data = payload({ capability: WITH_CENTERS })
    const first = await mount({ data, filterOptions: TWO_CENTERS })
    await first.k.click(first.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!)
    assert.deepEqual(first.changed, [['location_id', '54']])
    await disposeAll()

    const second = await mount({ data, filterOptions: TWO_CENTERS, filters: { location_id: '54' } })
    await second.k.click(second.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!)
    assert.deepEqual(second.changed, [['location_id', '']])
  })

  it('"No center" is shown but is not a button, because it is not a filter value', async () => {
    const { k } = await mount({ data: payload({ capability: WITH_CENTERS }), filterOptions: TWO_CENTERS })

    assert.match(k.bodyText(), /No center/)
    assert.equal(k.all('button').some((b) => b.textContent?.startsWith('No center')), false)
  })

  it('says which figures ignore the center only once a center is chosen', async () => {
    const off = await mount({ details: true })
    assert.equal(off.k.bodyText().includes('Whole institute'), false)
    await disposeAll()

    const on = await mount({
      data: payload({ scope: { centers_ready: true, location_id: 54, center: 'Adajan', people_in_scope: 2, filter_applied: true } }),
      filterOptions: TWO_CENTERS,
      filters: { location_id: '54' },
      details: true,
    })
    // competencies tile, frameworks tile, capability-gaps queue row
    assert.equal(on.k.bodyText().split('Whole institute').length - 1, 3)
    assert.match(on.k.bodyText(), /Adajan · 2 people/)
  })
})

describe('capability dashboard - honest figures', () => {
  it('a ring with nothing to measure says "No data yet", never 0%', async () => {
    const data = payload({
      progress: payload().progress.map((p) => ({ ...p, percent: null, current: 0, total: 0 })),
    })
    const { k } = await mount({ data, details: true })

    assert.equal(k.bodyText().split('No data yet').length - 1, 4)
    assert.doesNotMatch(k.bodyText(), /(^|[^\d])0%/)
  })

  it('a ring that really is 0 of 1 still shows 0%', async () => {
    const { k } = await mount({ details: true })

    assert.match(k.bodyText(), /(^|[^\d])0%/)
    assert.match(k.bodyText(), /0 \/ 1/)
  })

  it('a capability block that could not be measured does not take the rest of the dashboard down', async () => {
    // no click: when the block fails, the rest of the Dashboard IS the page, so its section opens by itself
    const { k } = await mount({ data: payload({ capability: null }) })

    assert.match(k.bodyText(), /Capability health could not be measured right now/)
    assert.match(k.bodyText(), /Total Competencies/)
    assert.match(k.bodyText(), /Work Queues/)
  })

  it('states how much of the evidence is self-rating, and warns when most of it is', async () => {
    const heavy: CapabilityHealth = { ...LIVE_TENANT_6, evidence: { ratings: 6016, self_reported: 5061, assessor_rated: 955, last_rated_at: '2026-10-05 06:14:56' } }
    const { k } = await mount({ data: payload({ capability: heavy }) })
    const trust = card(k, 'dash-trust')

    assert.match(trust, /Needs checking/)
    assert.match(trust, /6,016 ratings behind these figures/)
    assert.match(trust, /5,061/)
    assert.match(trust, /84%/)
    assert.match(trust, /955/)
  })

  it('says so when nobody has been rated at all', async () => {
    const none: CapabilityHealth = { ...LIVE_TENANT_6, people: { ...LIVE_TENANT_6.people, measured: 0, with_gap: 0 }, top_gaps: [], evidence: { ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null } }
    const { k } = await mount({ data: payload({ capability: none }) })

    assert.match(card(k, 'dash-trust'), /No ratings yet/)
    assert.match(k.bodyText(), /No ratings are on record for these people yet/)
    assert.match(k.bodyText(), /Nobody has been measured yet, so there are no gaps to show/)
    assert.match(card(k, 'dash-next'), /Start rating the people who can be assessed/, 'the way forward is to start rating, not to verify')
  })

  it('reports people whose role has no requirements, with a way to fix it', async () => {
    const { k, opened } = await mount()

    // 11 people - 0 without role - 5 assessable = 6 whose role has nothing set
    assert.match(card(k, 'dash-next'), /Set requirement levels for 5 job roles/)
    assert.match(k.bodyText(), /6 people hold these roles and cannot be assessed until they have target levels/)
    await k.click(buttonsWithText(k, 'Open Role Requirements')[0])
    assert.deepEqual(opened.at(-1)?.query, '?tab=requirements')
  })

  it('counts requirements with no level apart, and says they are not treated as met', async () => {
    const levelless: CapabilityHealth = { ...LIVE_TENANT_6, diagnostics: { ...LIVE_TENANT_6.diagnostics, requirements_without_level: 61 } }
    const { k } = await mount({ data: payload({ capability: levelless }) })

    assert.match(k.bodyText(), /61 role requirements have no required level\. They are not counted as met\./)
  })

  it('top gaps: a competency with no course points to the Gap Inbox, one with a course says so', async () => {
    const { k, opened } = await mount()
    const rows = k.all('[data-gap]')

    assert.equal(rows.length, 2)
    assert.match(rows[0].textContent ?? '', /Back-End Design and Development.*Linked/)
    assert.match(rows[1].textContent ?? '', /Secure Software Engineering.*None/)

    // no course: closed by getting one (the Gap Inbox); a course is linked: closed by the people below it taking it (Assignments)
    await k.click(rows[1].querySelector('button')!)
    assert.equal(opened.at(-1)?.link, '/module/lms/training-and-records/capability-gap-inbox')
    await k.click(rows[0].querySelector('button')!)
    assert.deepEqual(opened.at(-1), { link: '/module/lms/training-and-records/assignments', query: undefined, name: 'Assignments' })
  })

  it('shows the five headline figures', async () => {
    const { k } = await mount({ details: true })
    const text = k.bodyText()

    for (const label of ['People', 'Can be assessed', 'Measured', 'Below required', 'Meeting all']) assert.match(text, new RegExp(label))
    assert.match(text, /5\s*\/\s*11/) // assessable of people
  })
})

describe('capability dashboard - the three questions (DA2, dev tenant 6)', () => {
  it('1 Are we ready: the plain figure, its sentence and a bar with nothing in it', async () => {
    const { k } = await mount({ data: payload({ capability: DEV_TENANT_6 }) })
    const ready = card(k, 'dash-ready')

    assert.match(ready, /1 · Are we ready\?/)
    assert.match(ready, /0 of 5/)
    assert.match(ready, /assessed people meet every requirement/)
    assert.match(ready, /5 of 11 people can be assessed today\./)
    assert.match(ready, /5 of 8 job roles in use have no requirement levels yet\./)
    assert.equal(k.one('[data-testid="dash-ready"] [role="progressbar"]')?.getAttribute('aria-valuenow'), '0')
  })

  it('2 Can I trust it: "Needs checking", the two counts and the ones not rated - and no switch lines while every switch is off', async () => {
    const { k } = await mount({ data: payload({ capability: DEV_TENANT_6 }) })
    const trust = card(k, 'dash-trust')

    assert.match(trust, /2 · Can I trust it\?/)
    assert.match(trust, /Needs checking/)
    assert.match(trust, /56 ratings behind these figures/)
    assert.match(trust, /Given by an assessor or a test26/)
    assert.match(trust, /Self-ratings \(unverified\)30 54%/)
    assert.match(trust, /Requirements not rated yet7/)
    assert.equal(k.one('[data-testid="dash-trust"] [role="img"]')?.getAttribute('aria-label'), '30 of 56 ratings are self-ratings')
    assert.doesNotMatch(trust, /resting on self-ratings alone|older than/, 'a switch that is off says nothing')
  })

  it('2 Can I trust it: the unverified and stale counts appear only when the switch is on AND the server carried them', async () => {
    const withCounts = { ...DEV_TENANT_6.requirements, unverified: 3, stale: 1 }
    const on = { ...DEV_TENANT_6, requirements: withCounts, engine: { no_target_is_not_met: false, self_rating_is_unverified: true, stale_after_days: 180 } }
    const both = await mount({ data: payload({ capability: on }) })
    assert.match(card(both.k, 'dash-trust'), /Requirements resting on self-ratings alone3/)
    assert.match(card(both.k, 'dash-trust'), /Requirements with a rating older than 180 days1/)
    await disposeAll()

    // the self-rating switch is off: its count is not shown even though the key is there; the stale switch is on
    const staleOnly = await mount({ data: payload({ capability: { ...on, engine: { ...on.engine, self_rating_is_unverified: false } } }) })
    assert.doesNotMatch(card(staleOnly.k, 'dash-trust'), /resting on self-ratings alone/)
    assert.match(card(staleOnly.k, 'dash-trust'), /older than 180 days1/)
    await disposeAll()

    // a switch is on but an older server sent no count: nothing is invented
    const noCounts = await mount({ data: payload({ capability: { ...DEV_TENANT_6, engine: on.engine } }) })
    assert.doesNotMatch(card(noCounts.k, 'dash-trust'), /resting on self-ratings alone|older than/)
  })

  it('2 Can I trust it: when most ratings are assessor or test ratings the chip says so instead', async () => {
    const { k } = await mount({ data: payload({ capability: IN_ORDER }) })

    assert.match(card(k, 'dash-trust'), /Mostly verified/)
    assert.doesNotMatch(card(k, 'dash-trust'), /Needs checking/)
  })

  it('3 What should I do next: the three actions, in order, each opening its own screen', async () => {
    const { k, opened } = await mount({ data: payload({ capability: DEV_TENANT_6 }) })
    const next = card(k, 'dash-next')

    assert.match(next, /3 · What should I do next\?/)
    assert.deepEqual(k.all('[data-testid="dash-next"] li').map((li) => li.getAttribute('data-action')), ['levels', 'verify', 'course'])
    assert.match(next, /Set requirement levels for 5 job roles/)
    assert.match(next, /Verify 30 self-ratings/)
    assert.match(next, /Link a course to Secure Software Engineering/)
    assert.match(next, /1 person is below the level and no course teaches it\./)

    for (const label of ['Open Role Requirements', 'Open Assessments', 'Open Gap Inbox']) await k.click(buttonsWithText(k, label)[0])

    assert.deepEqual(opened, [
      { link: '/module/capability-intelligence/competency-framework', query: '?tab=requirements', name: 'Competency Framework' },
      { link: '/module/lms/assessments', query: undefined, name: 'Assessments' },
      { link: '/module/lms/training-and-records/capability-gap-inbox', query: undefined, name: 'Capability Gap Inbox' },
    ])
  })

  it('3 What should I do next: an organisation in order is told "Nothing needs your attention", with no button', async () => {
    const { k } = await mount({ data: payload({ capability: IN_ORDER }) })

    assert.match(card(k, 'dash-next'), /Nothing needs your attention/)
    assert.equal(k.all('[data-testid="dash-next"] button').length, 0)
    assert.equal(k.all('[data-testid="dash-next"] li').length, 0)
  })

  it('biggest gaps: each row names the level, the people below (and not rated) and the worst gap, with a Fix button', async () => {
    const { k } = await mount({ data: payload({ capability: DEV_TENANT_6 }) })
    const rows = k.all('[data-gap]')

    assert.equal(rows.length, 2)
    assert.match(rows[0].textContent ?? '', /Secure Software Engineering/)
    assert.match(rows[0].textContent ?? '', /Level 3 · mandatory/)
    assert.match(rows[0].textContent ?? '', /1 below, 1 not rated/)
    assert.match(rows[0].textContent ?? '', /0\.73/)
    assert.match(rows[1].textContent ?? '', /1 below(?!, )/)
    assert.deepEqual(rows.map((r) => r.querySelector('button')?.getAttribute('aria-label')), ['Fix Secure Software Engineering', 'Fix Pipeline and Record Discipline'])
  })

  it('By Center: with no Centers it says so plainly and offers to create one', async () => {
    const { k, opened } = await mount({ data: payload({ capability: DEV_TENANT_6 }) })
    const by = card(k, 'dash-by-center-empty')

    assert.match(by, /By Center/)
    assert.match(by, /No Centers are set up for this organisation yet, so people cannot be split by place\./)
    await k.click(buttonsWithText(k, 'Create a Center')[0])
    assert.deepEqual(opened.at(-1), { link: '/module/organizational-management/organization-setup/centers', query: undefined, name: 'Centers' })
  })

  it('By Center: where the Centers feature is not installed there is nothing to create, so no button is offered', async () => {
    const { k } = await mount({ data: payload({ capability: DEV_TENANT_6, scope: { centers_ready: false, location_id: null, center: null, people_in_scope: 11, filter_applied: false } }) })

    assert.match(card(k, 'dash-by-center-empty'), /Centers are not available on this system yet/)
    assert.equal(buttonsWithText(k, 'Create a Center').length, 0)
  })

  it('everything the Dashboard showed before is one click down, closed to start with, and closes again', async () => {
    const { k } = await mount()

    assert.equal(k.bodyText().includes('Total Competencies'), false, 'closed on first sight')
    assert.equal(detailsToggle(k)?.getAttribute('aria-expanded'), 'false')

    await k.click(detailsToggle(k)!)
    for (const heading of ['Total Competencies', 'Job Roles Mapped', 'Work Queues', 'Recent Activity', 'Quick Actions', 'Assessment Calendar']) {
      assert.match(k.bodyText(), new RegExp(heading), `${heading} is reachable`)
    }
    assert.equal(detailsToggle(k)?.getAttribute('aria-expanded'), 'true')

    await k.click(detailsToggle(k)!)
    assert.equal(k.bodyText().includes('Total Competencies'), false)
  })
})
