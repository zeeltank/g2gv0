import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type {
  CapabilityHealth, CommandCenterData, CommandCenterScope, CompetencyFilters, DashboardView,
} from '../../services/competency/command-center'
import {
  VIEW_OPTIONS, emptyViewCopy, myReportsCount, showViewToggle, shownView, teamSentence, viewParams,
} from './team-scope'
import {
  NOBODY, ORG_SCOPE, RAJESH_TEAM, TEAM_SCOPE, TWO_CENTERS, WHOLE_ORGANISATION, payload,
} from './dashboard-fixtures'

/**
 * "MY DIRECT REPORTS" ON THE DASHBOARD (DA4, 7 Dec 2026; redesigned 8 Dec): the rules in lib/competency/team-scope.ts, then the real Dashboard rendered and clicked.
 *
 * The shapes are what the server answers today for dev organisation 6 (checked in-process against an independent oracle, MATCH): Rajesh Rafaliya (user 42) has three direct reports
 * (users 29, 61 and 63); his team is 3 people, 2 of them assessable, 1 measured, 0 meeting every requirement, 34 ratings of which 20 are self-ratings; the whole organisation is 11 people.
 * The view is a look, not a right: nothing here decides what a person may open.
 */

afterEach(disposeAll)

const forScope = (scope: CommandCenterScope, capability: CapabilityHealth): CommandCenterData => payload({ scope, capability })

async function mount(over: {
  data: CommandCenterData
  view?: DashboardView
  withHandler?: boolean
  filters?: CompetencyFilters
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
    today: new Date(2026, 11, 8),
    ...(over.view === undefined ? {} : { view: over.view }),
    ...(over.withHandler === false ? {} : { onViewChange: (v: DashboardView) => { views.push(v) } }),
  }))
  return { k, views, filterChanges, flags }
}

type Kit = Awaited<ReturnType<typeof kit>>
const toggle = (k: Kit) => k.one('[data-testid="dash-view"]')
const option = (k: Kit, label: string) => k.all('[data-testid="dash-view"] button').find((b) => b.textContent?.trim() === label)!
const note = (k: Kit) => k.one('[data-testid="dash-note"]')?.textContent ?? null
/** The text of one card, found by its test id. */
const card = (k: Kit, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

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
    const noReports = await mount({ data: forScope({ ...ORG_SCOPE, my_reports_count: 0 }, WHOLE_ORGANISATION) })
    assert.equal(toggle(noReports.k) === null, true, 'my_reports_count is 0')
    assert.ok(noReports.k.one('[data-testid="dash-kpis"]'), 'the key figures are still there')
    await disposeAll()

    const olderScope: CommandCenterScope = { ...ORG_SCOPE }
    delete olderScope.view
    delete olderScope.my_reports_count
    const older = await mount({ data: forScope(olderScope, WHOLE_ORGANISATION) })
    assert.equal(toggle(older.k) === null, true, 'an older back end sends neither key')
    assert.ok(older.k.one('[data-testid="dash-kpis"]'), 'the key figures are still there')
    await disposeAll()

    const noHandler = await mount({ data: forScope(ORG_SCOPE, WHOLE_ORGANISATION), withHandler: false })
    assert.equal(toggle(noHandler.k) === null, true, 'a caller that does not handle the switch is not shown one')
  })

  it('offers the two options with the whole organisation selected, and says nothing about a team yet', async () => {
    const { k } = await mount({ data: forScope(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation' })

    assert.ok(toggle(k), 'a manager with three reports is offered the switch')
    assert.equal(option(k, 'Whole organisation').getAttribute('aria-pressed'), 'true')
    assert.equal(option(k, 'My direct reports').getAttribute('aria-pressed'), 'false')
    assert.equal(note(k), null)
    assert.match(card(k, 'dash-requirements'), /0 of 5 people who can be assessed meet every requirement/, 'the whole-organisation figure is the organisation\'s')
  })

  it('picking the team asks for it once; picking the one already shown asks for nothing; neither touches the filters', async () => {
    const { k, views, filterChanges, flags } = await mount({ data: forScope(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation' })

    await k.click(option(k, 'Whole organisation'))
    assert.deepEqual(views, [], 'the view already shown is not asked for again')

    await k.click(option(k, 'My direct reports'))
    assert.deepEqual(views, ['my_reports'])
    assert.deepEqual(filterChanges, [])
    assert.equal(flags.reset, 0)
  })

  it('shows the team\'s figures with the sentence, and the team option pressed (Rajesh: 3 people, 2 assessable, 0 meeting all)', async () => {
    const { k } = await mount({ data: forScope(TEAM_SCOPE, RAJESH_TEAM), view: 'my_reports' })

    assert.equal(option(k, 'My direct reports').getAttribute('aria-pressed'), 'true')
    assert.equal(option(k, 'Whole organisation').getAttribute('aria-pressed'), 'false')
    assert.match(note(k) ?? '', /^Showing your 3 direct reports\. This narrows the view; it does not change what you may open\./)
    assert.equal(card(k, 'kpi-met'), 'Requirements met40%2 of 5 role requirements')
    assert.match(card(k, 'dash-requirements'), /40%met/)
    assert.match(card(k, 'dash-requirements'), /0 of 2 people who can be assessed meet every requirement\./)
    assert.match(card(k, 'dash-requirements'), /3 people in view/)
    // 34 ratings behind the team's figures: 14 given by an assessor or a test, 20 the people's own
    assert.equal(card(k, 'kpi-checked'), 'Checked by someone else41%14 of 34 ratings')
    assert.equal(k.one('[data-testid="kpi-checked"] [role="img"]')?.getAttribute('aria-label'), '14 of 34 ratings were given by an assessor or a test, 20 are self-ratings')
  })

  it('while the team is shown, the page says which counts still cover the whole institute; for the whole organisation it says nothing', async () => {
    const org = await mount({ data: forScope(ORG_SCOPE, WHOLE_ORGANISATION), view: 'organisation' })
    assert.equal(note(org.k), null)
    await disposeAll()

    const team = await mount({ data: forScope(TEAM_SCOPE, RAJESH_TEAM), view: 'my_reports' })
    assert.match(note(team.k) ?? '', /The counts at the foot of the page and the gap inbox always cover the whole institute\.$/)
  })

  it('a Center and the team COMPOSE: choosing a Center changes the filter and not the view, and Clear filters clears the filters and not the view', async () => {
    const withCenters: CapabilityHealth = {
      ...RAJESH_TEAM,
      by_center: [
        { center_id: 54, center: 'Adajan', people: 2, assessable: 1, measured: 1, with_gap: 1, meeting_all: 0 },
        { center_id: 55, center: 'Pal', people: 1, assessable: 1, measured: 0, with_gap: 0, meeting_all: 0 },
      ],
    }
    const first = await mount({ data: forScope(TEAM_SCOPE, withCenters), view: 'my_reports' })
    await first.k.click(first.k.all('button[aria-pressed]').find((b) => b.textContent?.startsWith('Adajan'))!)
    assert.deepEqual(first.filterChanges, [['location_id', '54']], 'the Center row filters')
    assert.deepEqual(first.views, [], 'and leaves the team view where it was')
    await disposeAll()

    const second = await mount({
      data: forScope({ ...TEAM_SCOPE, location_id: 54, center: 'Adajan', people_in_scope: 2, filter_applied: true }, withCenters),
      view: 'my_reports',
      filters: { location_id: '54' },
    })
    assert.match(note(second.k) ?? '', /^Showing 2 of your 3 direct reports\./)
    await second.k.click(second.k.withText('Clear filters')!)
    assert.equal(second.flags.reset, 1)
    assert.deepEqual(second.views, [], 'Clear filters does not switch the view back')
  })

  it('says plainly when the team is empty, and keeps the way back to the whole organisation', async () => {
    // reports exist, but the Center or filters chosen leave none of them
    const filtered = await mount({ data: forScope({ ...TEAM_SCOPE, people_in_scope: 0, filter_applied: true }, NOBODY), view: 'my_reports' })
    assert.match(filtered.k.bodyText(), /None of your direct reports are in this view/)
    assert.match(filtered.k.bodyText(), /Choose "All" to widen it/)
    await disposeAll()

    // the last report left while the team was on screen: no reports at all
    const gone = await mount({ data: forScope({ ...TEAM_SCOPE, people_in_scope: 0, my_reports_count: 0 }, NOBODY), view: 'my_reports' })
    assert.match(gone.k.bodyText(), /You have no direct reports/)
    assert.ok(toggle(gone.k), 'the person is not stranded in an empty team')
    await gone.k.click(option(gone.k, 'Whole organisation'))
    assert.deepEqual(gone.views, ['organisation'])
  })
})
