import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type {
  CapabilityHealth, CommandCenterData, CommandCenterScope, CompetencyFilterOptions, CompetencyFilters, DashboardView,
} from '../../services/competency/command-center'
import {
  VIEW_OPTIONS, emptyViewCopy, myReportsCount, showViewToggle, shownView, teamSentence, viewParams,
} from './team-scope'

/**
 * "MY DIRECT REPORTS" ON THE DASHBOARD (DA4, 7 Dec 2026): the rules in lib/competency/team-scope.ts, then the real Dashboard rendered and clicked.
 *
 * The shapes are what the server answers today for dev organisation 6 (checked in-process against an independent oracle, MATCH): Rajesh Rafaliya (user 42) has three direct reports
 * (users 29, 61 and 63); his team is 3 people, 2 of them assessable, 1 measured, 0 meeting every requirement, 34 ratings of which 20 are self-ratings; the whole organisation is 11 people.
 * The view is a look, not a right: nothing here decides what a person may open.
 */

afterEach(disposeAll)

const ORG_SCOPE: CommandCenterScope = { centers_ready: true, location_id: null, center: null, people_in_scope: 11, filter_applied: false, view: 'organisation', my_reports_count: 3 }
const TEAM_SCOPE: CommandCenterScope = { ...ORG_SCOPE, people_in_scope: 3, view: 'my_reports' }

const WHOLE_ORGANISATION: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 2, with_gap: 2, meeting_all: 0 },
  requirements: { total: 12, met: 3, gap: 2, unmeasured: 7, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [{ competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 0.73, has_course: false }],
  evidence: { ratings: 56, self_reported: 30, assessor_rated: 26, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

/** Rajesh's three direct reports, as the server answers for scope=my_reports. */
const RAJESH_TEAM: CapabilityHealth = {
  people: { in_scope: 3, with_role: 3, assessable: 2, measured: 1, with_gap: 1, meeting_all: 0 },
  requirements: { total: 5, met: 2, gap: 1, unmeasured: 2, no_target: 0 },
  roles: { in_use: 3, with_requirements: 2 },
  by_center: [],
  top_gaps: [{ competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 0.73, has_course: false }],
  evidence: { ratings: 34, self_reported: 20, assessor_rated: 14, last_rated_at: '2026-08-31 09:47:46.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 1, requirements_without_level: 0 },
}

const NOBODY: CapabilityHealth = {
  ...RAJESH_TEAM,
  people: { in_scope: 0, with_role: 0, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
  requirements: { total: 0, met: 0, gap: 0, unmeasured: 0, no_target: 0 },
  roles: { in_use: 0, with_requirements: 0 },
  top_gaps: [],
  evidence: { ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 0, requirements_without_level: 0 },
}

function payload(scope: CommandCenterScope, capability: CapabilityHealth): CommandCenterData {
  return {
    scope,
    summary: [
      { key: 'competencies', label: 'Total Competencies', value: 22, desc: 'Published', scope: 'institute' },
      { key: 'frameworks', label: 'Active Frameworks', value: 10, desc: 'Active', scope: 'institute' },
      { key: 'roles_mapped', label: 'Job Roles Mapped', value: 2, total: 3, desc: 'Of 3 roles in use', scope: 'center' },
      { key: 'assessments', label: 'Active Assessments', value: 0, desc: 'In progress', scope: 'center' },
      { key: 'certifications', label: 'Certifications', value: 0, desc: 'Valid', scope: 'center' },
      { key: 'development_plans', label: 'Development Plans', value: 2, desc: 'Active', scope: 'center' },
    ],
    progress: [
      { key: 'role_mapping', title: 'Role Mapping Completion', percent: 67, current: 2, total: 3, sub: 'Roles in use mapped', scope: 'center' },
      { key: 'assessment', title: 'Assessment Completion', percent: null, current: 0, total: 0, sub: 'Completed Assessments', scope: 'center' },
      { key: 'certification', title: 'Certification Compliance', percent: null, current: 0, total: 0, sub: 'Valid Certifications', scope: 'center' },
      { key: 'development', title: 'Development Plan Completion', percent: 33, current: 1, total: 3, sub: 'Completed Plans', scope: 'center' },
    ],
    capability,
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
  }
}

const TWO_CENTERS: CompetencyFilterOptions = {
  departments: [], jobroles: [], locations: [], business_units: [], job_families: [],
  centers: [{ value: '54', label: 'Adajan' }, { value: '55', label: 'Pal' }], centers_available: true, centers_reason: null,
}

async function mount(over: {
  data: CommandCenterData
  view?: DashboardView
  withHandler?: boolean
  filters?: CompetencyFilters
  details?: boolean
}) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  const views: DashboardView[] = []
  const filterChanges: Array<[string, string]> = []
  const flags = { reset: 0 }
  await k.render(k.h(CommandCenterView, {
    filters: over.filters ?? {},
    onFilterChange: (key: string, value: string) => { filterChanges.push([key, value]) },
    onReset: () => { flags.reset++ },
    loading: false,
    error: null,
    onRetry: () => undefined,
    data: over.data,
    filterOptions: TWO_CENTERS,
    notice: null,
    onDismissNotice: () => undefined,
    onOpen: () => undefined,
    ...(over.view === undefined ? {} : { view: over.view }),
    ...(over.withHandler === false ? {} : { onViewChange: (v: DashboardView) => { views.push(v) } }),
  }))
  if (over.details) await k.click(k.all('button').find((b) => /Figures, work queues and recent activity/.test(b.textContent ?? ''))!)
  return { k, views, filterChanges, flags }
}

type Kit = Awaited<ReturnType<typeof kit>>
const toggle = (k: Kit) => k.one('[data-testid="dash-view"]')
const option = (k: Kit, label: string) => k.all('[data-testid="dash-view"] button').find((b) => b.textContent?.trim() === label)!
const sentence = (k: Kit) => k.one('[data-testid="dash-view-sentence"]')?.textContent ?? null
/** The text of one card, found by its test id. */
const card = (k: Kit, id: string) => k.one(`[data-testid="${id}"]`)?.textContent ?? ''

/* ------------------------------------------------------------------ the rules */

describe('team scope - the rules', () => {
  it('the request carries nothing extra for the whole organisation, and scope=my_reports for the team, beside any filter', () => {
    assert.deepEqual(viewParams(), {})
    assert.deepEqual(viewParams('organisation'), {})
    assert.deepEqual(viewParams(null), {})
    assert.deepEqual(viewParams('my_reports'), { scope: 'my_reports' })
    // a Center chosen while the team is shown: both ride on the same request
    assert.deepEqual({ location_id: '54', ...viewParams('my_reports') }, { location_id: '54', scope: 'my_reports' })
  })

  it('the count of reports is 0 when the server does not say, or says something that is not a count', () => {
    assert.equal(myReportsCount(undefined), 0)
    assert.equal(myReportsCount(null), 0)
    assert.equal(myReportsCount({ ...ORG_SCOPE, my_reports_count: undefined }), 0)
    assert.equal(myReportsCount({ ...ORG_SCOPE, my_reports_count: -2 }), 0)
    assert.equal(myReportsCount({ ...ORG_SCOPE, my_reports_count: Number.NaN }), 0)
    assert.equal(myReportsCount(ORG_SCOPE), 3)
  })

  it('the switch is offered only to somebody with reports, and never strands somebody who is looking at the team', () => {
    assert.equal(showViewToggle(ORG_SCOPE), true)
    assert.equal(showViewToggle({ ...ORG_SCOPE, my_reports_count: 0 }), false)
    // an older back end sends neither key: no switch, and the page reads as it always did
    const older: CommandCenterScope = { centers_ready: true, location_id: null, center: null, people_in_scope: 11, filter_applied: false }
    assert.equal(showViewToggle(older), false)
    assert.equal(shownView(older), 'organisation')
    assert.equal(showViewToggle(null), false)
    // the last report left while the team was on screen: the way back stays
    assert.equal(showViewToggle({ ...TEAM_SCOPE, my_reports_count: 0 }), true)
  })

  it('the sentence under the switch is the owner\'s words, and never claims more people than the figures cover', () => {
    assert.equal(teamSentence(ORG_SCOPE), null)
    assert.equal(teamSentence(TEAM_SCOPE), 'Showing your 3 direct reports. This narrows the view; it does not change what you may open.')
    assert.equal(teamSentence({ ...TEAM_SCOPE, my_reports_count: 1, people_in_scope: 1 }), 'Showing your 1 direct report. This narrows the view; it does not change what you may open.')
    // a Center leaves two of the four out
    assert.equal(
      teamSentence({ ...TEAM_SCOPE, my_reports_count: 4, people_in_scope: 2, filter_applied: true }),
      'Showing 2 of your 4 direct reports. This narrows the view; it does not change what you may open.',
    )
  })

  it('an empty view says why in plain words, and the whole-organisation wording is exactly what it was', () => {
    assert.deepEqual(emptyViewCopy(ORG_SCOPE), { title: 'No active people in this view', description: 'There are no active employees to assess for the current filters.' })
    assert.equal(emptyViewCopy({ ...ORG_SCOPE, filter_applied: true }).description, 'Nobody is assigned to this center, or the other filters leave nobody. Choose "All" to widen it.')
    assert.equal(emptyViewCopy({ ...TEAM_SCOPE, my_reports_count: 0, people_in_scope: 0 }).title, 'You have no direct reports')
    assert.equal(emptyViewCopy({ ...TEAM_SCOPE, people_in_scope: 0 }).title, 'None of your direct reports are in this view')
    for (const scope of [ORG_SCOPE, TEAM_SCOPE, { ...TEAM_SCOPE, my_reports_count: 0 }]) {
      const copy = emptyViewCopy(scope)
      assert.doesNotMatch(`${copy.title} ${copy.description}`, /!/, 'no exclamation marks')
    }
    assert.deepEqual(VIEW_OPTIONS.map((o) => o.label), ['Whole organisation', 'My direct reports'])
  })
})

/* ------------------------------------------------------------------ the Dashboard */

describe('team scope - the Dashboard', () => {
  it('draws no switch for somebody with no reports, on an older back end, or when the screen gives no handler - and the page is otherwise the same', async () => {
    const noReports = await mount({ data: payload({ ...ORG_SCOPE, my_reports_count: 0 }, WHOLE_ORGANISATION) })
    assert.equal(toggle(noReports.k) === null, true, 'my_reports_count is 0')
    assert.match(noReports.k.bodyText(), /Are we ready\?/)
    await disposeAll()

    const olderScope: CommandCenterScope = { ...ORG_SCOPE }
    delete olderScope.view
    delete olderScope.my_reports_count
    const older = await mount({ data: payload(olderScope, WHOLE_ORGANISATION) })
    assert.equal(toggle(older.k) === null, true, 'an older back end sends neither key')
    assert.match(older.k.bodyText(), /Are we ready\?/)
    await disposeAll()

    const noHandler = await mount({ data: payload(ORG_SCOPE, WHOLE_ORGANISATION), withHandler: false })
    assert.equal(toggle(noHandler.k) === null, true, 'a caller that does not handle the switch is not shown one')
  })

  it('offers the two options with the whole organisation selected, and says nothing about a team yet', async () => {
    const { k } = await mount({ data: payload(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation' })

    assert.ok(toggle(k), 'a manager with three reports is offered the switch')
    assert.equal(option(k, 'Whole organisation').getAttribute('aria-pressed'), 'true')
    assert.equal(option(k, 'My direct reports').getAttribute('aria-pressed'), 'false')
    assert.equal(sentence(k), null)
    assert.match(card(k, 'dash-ready'), /0 of 5/, 'the whole-organisation figure is the organisation\'s')
  })

  it('picking the team asks for it once; picking the one already shown asks for nothing; neither touches the filters', async () => {
    const { k, views, filterChanges, flags } = await mount({ data: payload(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation' })

    await k.click(option(k, 'Whole organisation'))
    assert.deepEqual(views, [], 'the view already shown is not asked for again')

    await k.click(option(k, 'My direct reports'))
    assert.deepEqual(views, ['my_reports'])
    assert.deepEqual(filterChanges, [])
    assert.equal(flags.reset, 0)
  })

  it('shows the team\'s figures with the sentence, and the team option pressed (Rajesh: 3 people, 2 assessable, 0 meeting all)', async () => {
    const { k } = await mount({ data: payload(TEAM_SCOPE, RAJESH_TEAM), view: 'my_reports' })

    assert.equal(option(k, 'My direct reports').getAttribute('aria-pressed'), 'true')
    assert.equal(option(k, 'Whole organisation').getAttribute('aria-pressed'), 'false')
    assert.equal(sentence(k), 'Showing your 3 direct reports. This narrows the view; it does not change what you may open.')
    assert.match(card(k, 'dash-ready'), /0 of 2/, 'two of the three can be assessed')
    assert.match(card(k, 'dash-ready'), /2 of 3 people can be assessed today/)
    assert.match(card(k, 'dash-trust'), /34 ratings behind these figures/)
  })

  it('a Center and the team COMPOSE: choosing a Center changes the filter and not the view, and Reset clears the filters and not the view', async () => {
    const withCenters: CapabilityHealth = {
      ...RAJESH_TEAM,
      by_center: [
        { center_id: 54, center: 'Adajan', people: 2, assessable: 1, measured: 1, with_gap: 1, meeting_all: 0 },
        { center_id: 55, center: 'Pal', people: 1, assessable: 1, measured: 0, with_gap: 0, meeting_all: 0 },
      ],
    }
    const first = await mount({ data: payload(TEAM_SCOPE, withCenters), view: 'my_reports' })
    await first.k.click(first.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!)
    assert.deepEqual(first.filterChanges, [['location_id', '54']], 'the Center row filters')
    assert.deepEqual(first.views, [], 'and leaves the team view where it was')
    await disposeAll()

    const second = await mount({
      data: payload({ ...TEAM_SCOPE, location_id: 54, center: 'Adajan', people_in_scope: 2, filter_applied: true }, withCenters),
      view: 'my_reports',
      filters: { location_id: '54' },
    })
    assert.equal(sentence(second.k), 'Showing 2 of your 3 direct reports. This narrows the view; it does not change what you may open.')
    await second.k.click(second.k.all('button').find((b) => b.textContent?.trim() === 'Reset')!)
    assert.equal(second.flags.reset, 1)
    assert.deepEqual(second.views, [], 'Reset does not switch the view back')
  })

  it('says plainly when the team is empty, and keeps the way back to the whole organisation', async () => {
    // reports exist, but the Center or filters chosen leave none of them
    const filtered = await mount({ data: payload({ ...TEAM_SCOPE, people_in_scope: 0, filter_applied: true }, NOBODY), view: 'my_reports' })
    assert.match(filtered.k.bodyText(), /None of your direct reports are in this view/)
    assert.match(filtered.k.bodyText(), /Choose "All" to widen it/)
    await disposeAll()

    // the last report left while the team was on screen: no reports at all
    const gone = await mount({ data: payload({ ...TEAM_SCOPE, people_in_scope: 0, my_reports_count: 0 }, NOBODY), view: 'my_reports' })
    assert.match(gone.k.bodyText(), /You have no direct reports/)
    assert.ok(toggle(gone.k), 'the person is not stranded in an empty team')
    await gone.k.click(option(gone.k, 'Whole organisation'))
    assert.deepEqual(gone.views, ['organisation'])
  })

  it('while the team is shown, the figures that are not about people say Whole institute (definitions and the course-request queue)', async () => {
    const org = await mount({ data: payload(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation', details: true })
    assert.equal(org.k.bodyText().includes('Whole institute'), false)
    await disposeAll()

    const team = await mount({ data: payload(TEAM_SCOPE, RAJESH_TEAM), view: 'my_reports', details: true })
    // Total Competencies, Active Frameworks, Capability Gaps Needing a Course
    assert.equal(team.k.bodyText().split('Whole institute').length - 1, 3)
  })
})
