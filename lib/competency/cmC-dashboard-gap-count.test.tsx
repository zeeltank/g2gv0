import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CommandCenterData } from '../../services/competency/command-center'
import { ANALYTICS, LIVE_TENANT_6, NO_CENTERS, payload } from './dashboard-fixtures'

/**
 * WHY THE DASHBOARD'S "GAPS" AND THE GAP INBOX DISAGREE (Track C, 15 Dec 2026), AND THE WORDS THAT NOW SAY SO.
 *
 * They count different things (read in source):
 *   Dashboard  CommandCenterService::capabilityHealth -> CapabilityCoverage::summarise: `top_gaps_total` is the number of COMPETENCIES in which at least one measured person is below the level
 *              their job role needs (`people_below > 0`). Worked out live from ratings and role requirements, narrowed by Center, Department, Job role and the team view, and it includes
 *              a gap whose competency already has a course (`has_course`).
 *   Gap Inbox  CapabilityCourseRequestController::index over `capability_course_requests`: one row per competency whose gap has NO course (CapabilityGapResponder raises it when a rating
 *              changes and no course is mapped, assigns the course instead when one is), whole institute whatever filter is on, and a dismissed or resolved one leaves its "Needs a course" tab.
 * So the Dashboard's number is the larger one, and neither is wrong. What was wrong was the label ("Open gaps" reads like the inbox's open tab). The meaning of the number is unchanged.
 */

afterEach(disposeAll)

type Kit = Awaited<ReturnType<typeof kit>>
const card = (k: Kit, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function mount(data: CommandCenterData) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  await k.render(k.h(CommandCenterView, {
    filters: {},
    onFilterChange: () => undefined,
    onReset: () => undefined,
    loading: false,
    error: null,
    onRetry: () => undefined,
    data,
    filterOptions: NO_CENTERS,
    notice: null,
    onDismissNotice: () => undefined,
    onOpen: () => undefined,
    analytics: { status: 'ready', data: ANALYTICS, onRetry: () => undefined },
  }))
  return k
}

describe('the gap figure says exactly what it counts', () => {
  it('is called "Competencies with a gap", not "Open gaps", and its number is the server\'s whole count, not the five shown below it', async () => {
    const k = await mount(payload({ capability: { ...LIVE_TENANT_6, top_gaps_total: 38 } }))
    const text = card(k, 'kpi-gaps')

    assert.match(text, /^Competencies with a gap38/)
    assert.doesNotMatch(k.bodyText(), /Open gaps/)
    assert.match(text, /5 people are below the level their job role needs/, 'and how many people are behind it')
  })

  it('says it counts every such competency whether or not a course exists, and that the Gap Inbox lists only the ones with no course', async () => {
    const k = await mount(payload({ capability: { ...LIVE_TENANT_6, top_gaps_total: 38 } }))
    assert.match(card(k, 'kpi-gaps'), /Counts every such competency, with or without a course\. The Gap Inbox lists only the ones with no course yet\./)
  })

  it('does not explain a difference there is none of: no gaps means no note', async () => {
    const k = await mount(payload({ capability: { ...LIVE_TENANT_6, top_gaps: [], top_gaps_total: 0, people: { ...LIVE_TENANT_6.people, with_gap: 0 } } }))
    const text = card(k, 'kpi-gaps')

    assert.equal(text, 'Competencies with a gap0Nobody measured is below a level')
    assert.equal(k.all('[data-testid="kpi-gaps"] button').length, 0, 'nothing to open')
  })

  it('the Gap Inbox\'s own count stays a separate line in "Do these next", worded as the inbox words it, so the two figures are never one number said twice', async () => {
    const queues = payload().work_queues.map((q) => ({ ...q, count: q.key === 'capability_gaps' ? 3 : 0 }))
    const k = await mount(payload({ capability: { ...LIVE_TENANT_6, top_gaps_total: 38 }, work_queues: queues }))

    assert.match(card(k, 'kpi-gaps'), /^Competencies with a gap38/)
    assert.match(card(k, 'dash-next'), /3 gaps need a course.*A course has been requested to close a gap\./)
  })

  it('with a Center or the team chosen the page says the inbox still covers the whole institute, which is the other reason the two figures differ', async () => {
    const scoped = payload({ scope: { centers_ready: true, location_id: 54, center: 'Adajan', people_in_scope: 2, filter_applied: true } })
    const k = await mount(scoped)
    assert.match(k.one('[data-testid="dash-note"]')?.textContent ?? '', /The Gap Inbox and the approvals waiting for you always cover the whole institute/)
  })
})
