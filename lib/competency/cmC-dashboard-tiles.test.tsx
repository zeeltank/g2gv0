import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CommandCenterData } from '../../services/competency/command-center'
import { ANALYTICS, DEV_TENANT_6, TWO_CENTERS, NO_CENTERS, WITH_CENTERS, payload } from './dashboard-fixtures'

/**
 * THE DASHBOARD IS NINE THINGS, AND EVERYTHING THAT WAS CUT STILL HAS A HOME (Track C, 15 Dec 2026; the calendar put back the same day at the owner's word: it was eight).
 *
 * There were twenty-two (six key figures with a trust bar inside one, ten cards, and a six-item "library at a glance" strip). An HR lead opens the Dashboard to ask four things:
 *   where do we stand            People meeting every requirement, Role requirements met
 *   where are the gaps           Competencies with a gap, Where the gaps are
 *   what needs my decision       Waiting for your decision, Do these next
 *   what is moving               Ratings over time (the one big chart), Recent activity
 *   what is due                  Calendar (a month grid and what is overdue or coming in the next 14 days)
 * "By center" is a tenth only for an organisation that has Centers.
 *
 * This file fails if a cut thing comes back, and shows where each job went. The owner's rule: do not remove what cannot be shown to live somewhere else.
 */

afterEach(disposeAll)

type Kit = Awaited<ReturnType<typeof kit>>
const card = (k: Kit, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function mount(over: { data?: CommandCenterData; centers?: boolean } = {}) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  const opened: Array<{ link: string; query?: string; name?: string }> = []
  await k.render(k.h(CommandCenterView, {
    filters: {},
    onFilterChange: () => undefined,
    onReset: () => undefined,
    loading: false,
    error: null,
    onRetry: () => undefined,
    data: over.data ?? payload(),
    filterOptions: over.centers ? TWO_CENTERS : NO_CENTERS,
    notice: null,
    onDismissNotice: () => undefined,
    onOpen: (link: string, query?: string, name?: string) => { opened.push({ link, query, name }) },
    analytics: { status: 'ready', data: ANALYTICS, onRetry: () => undefined },
  }))
  return { k, opened }
}

const KEPT_STATS = ['kpi-ready', 'kpi-met', 'kpi-gaps', 'kpi-decisions']
const KEPT_PANELS = ['dash-ratings', 'dash-gaps', 'dash-next', 'dash-calendar', 'dash-activity']
const CUT = ['kpi-checked', 'kpi-attention', 'kpi-ratings', 'dash-requirements', 'dash-progress', 'dash-levels', 'dash-due']

describe('the dashboard has nine things', () => {
  it('four figures and five cards: no more, in an organisation without Centers', async () => {
    const { k } = await mount()

    assert.deepEqual(k.all('[data-testid^="kpi-"]').map((c) => c.getAttribute('data-testid')), KEPT_STATS)
    assert.deepEqual(k.all('[role="region"][data-testid]').map((c) => c.getAttribute('data-testid')), KEPT_PANELS)
    assert.equal(k.all('[data-testid^="kpi-"]').length + k.all('[role="region"][data-testid]').length, 9)
  })

  it('"By center" is the tenth only when the organisation has Centers, and then it is the Center filter\'s shortcut', async () => {
    const { k } = await mount({ data: payload({ capability: WITH_CENTERS }), centers: true })

    assert.deepEqual(k.all('[role="region"][data-testid]').map((c) => c.getAttribute('data-testid')), [...KEPT_PANELS, 'dash-by-center'])
    assert.equal(k.all('[data-testid^="kpi-"]').length + k.all('[role="region"][data-testid]').length, 10)
  })

  it('a card that was cut does not come back under its old name, and no old strip, trust bar or ring is drawn', async () => {
    const { k } = await mount()

    // the first view of the big chart is on screen; the other two are views of it, not cards (they are drawn one at a time)
    for (const id of CUT.filter((c) => c !== 'dash-levels' && c !== 'dash-due')) assert.equal(k.one(`[data-testid="${id}"]`), null, `${id} is gone`)
    assert.equal(k.one('nav[aria-label="Library at a glance"]'), null)
    assert.equal(k.all('[role="img"]').length, 0, 'no trust bar and no ring is drawn')
    assert.doesNotMatch(k.bodyText(), /Library at a glance|Checked by someone else\d|Needs attention\d|Ratings this month|Role requirements\s*Where each|Progress/)
  })

  it('a figure is a label, a number and what it is out of: no icon, no sparkline, no bar inside any of the four', async () => {
    const { k } = await mount()
    assert.equal(k.all('[data-testid^="kpi-"] svg').length, 0, 'no icon, ring or sparkline in a figure')
    assert.equal(k.all('[data-testid^="kpi-"] [role="img"]').length, 0)
  })

  it('the Dashboard\'s source does not import the pieces of the cut cards', () => {
    const source = readFileSync(new URL('../../components/domain/competency/cm-command-center-view.tsx', import.meta.url), 'utf8')
    for (const piece of ['TrustBar', 'DonutChart', 'ProgressList', 'GlanceStrip']) {
      assert.ok(!source.includes(piece), `${piece} is gone from the Dashboard`)
    }
  })
})

describe('everything that was cut still has a home', () => {
  it('"Checked by someone else" (the trust figure and its bar): the share is in the sentence under the title, and the big chart splits every month the same way', async () => {
    const { k } = await mount()

    assert.match(k.one('h1')?.nextElementSibling?.textContent ?? '', /46% of the ratings behind this were given by an assessor or a test/)
    assert.match(card(k, 'dash-ratings'), /Checked by someone else.*Self-rated/)
  })

  it('"Needs attention": the same things are the list, the sentence counts them, and the fourth figure carries the approvals', async () => {
    const { k } = await mount()

    assert.match(k.one('h1')?.nextElementSibling?.textContent ?? '', /4 things need you/)
    assert.equal(k.all('[data-testid="dash-next"] [data-action]').length, 4 + 0, 'four things, and no open assessment to add')
    assert.ok(k.one('[data-testid="kpi-decisions"]'))
  })

  it('"Ratings this month" and its comparison: in the big chart\'s own sentence', async () => {
    const { k } = await mount()
    assert.match(card(k, 'dash-ratings'), /9 ratings this month, 3 more than last month\./)
  })

  it('the ring of role requirements (met, below the level, not rated, no level set): every part is in the figure\'s second line, so the parts still add up to the total', async () => {
    const { k } = await mount({ data: payload({ capability: { ...DEV_TENANT_6, requirements: { total: 14, met: 3, gap: 2, unmeasured: 7, no_target: 2 } } }) })

    assert.equal(
      card(k, 'kpi-met'),
      'Role requirements met21%3 of 14 role requirements2 below the level needed · 7 not rated yet · 2 with no level set',
    )
  })

  it('the ring\'s notes (how many people can be assessed, and who cannot be because they have no job role): in the first figure', async () => {
    const { k } = await mount()
    assert.equal(card(k, 'kpi-ready'), 'People meeting every requirement0of 5 people who can be assessed · 11 in view')
    await disposeAll()

    const noRole = await mount({ data: payload({ capability: { ...DEV_TENANT_6, diagnostics: { ...DEV_TENANT_6.diagnostics, people_without_role: 2 } } }) })
    assert.equal(
      card(noRole.k, 'kpi-ready'),
      'People meeting every requirement0of 5 people who can be assessed · 11 in view2 people have no job role, so they cannot be assessed.',
    )
  })

  it('"By level" and "Coming due" (two charts): one press away inside the big chart\'s card, with the same tables', async () => {
    const { k } = await mount()
    const show = (label: string) => k.withText(label, '[role="group"][aria-label="Chart view"] button')!

    await k.click(show('By level'))
    assert.equal(k.all('[data-testid="dash-levels"] table tbody tr').length, 5)
    await k.click(show('Coming due'))
    assert.equal(k.all('[data-testid="dash-due"] table tbody tr').length, 6)
  })

  it('the calendar is back as its own card (command-center-view.test.tsx); a dated thing is ALSO a row in "Do these next" (overdue plans, credentials about to expire) and the six-month totals are the "Coming due" view; each opens the screen that holds the date', async () => {
    const queues = payload().work_queues.map((q) => ({ ...q, count: { overdue_plans: 1, expiring_certifications: 2 }[q.key] ?? 0 }))
    const { k, opened } = await mount({ data: payload({ work_queues: queues }) })

    assert.match(card(k, 'dash-next'), /1 development plan is overdue/)
    assert.match(card(k, 'dash-next'), /2 credentials expire soon/)
    await k.click(k.one('[data-action="overdue_plans"] button')!)
    await k.click(k.one('[data-action="expiring_certifications"] button')!)
    assert.deepEqual(opened.map((o) => o.name), ['Development & Career Paths', 'Certifications'])
  })

  it('the six-item "library at a glance" strip and the four "progress" bars: every screen they opened is a shortcut in the Create menu', async () => {
    const targets = await import('../../components/domain/competency/cm-dashboard-targets')
    const links = new Set(targets.quickActionsFor(true).map((q) => q.to.link))

    for (const link of [
      '/module/capability-intelligence/competency-library', // competencies
      '/module/capability-intelligence/competency-framework', // frameworks, job roles mapped (requirements tab)
      '/module/lms/assessments', // assessments
      '/module/talent-management/certifications', // credentials
      '/module/talent-management/development-and-career-paths', // development plans
      '/module/talent-management/employee-profiles', // people
    ]) assert.ok(links.has(link), `${link} is in the Create menu`)
    assert.equal(targets.quickActionsFor(true).find((q) => q.to.name === 'Frameworks & Requirements')?.to.query, '?tab=requirements')
  })

  it('"Create a Center" (on the empty "By center" card): the Center filter says where Centers are set up when there are none', async () => {
    const { k } = await mount({ centers: false })
    const trigger = k.one('button[aria-label="Center"]')

    assert.equal(trigger?.hasAttribute('disabled'), true)
    assert.match(trigger?.closest('[title]')?.getAttribute('title') ?? '', /Add them under Organization Setup > Centers\./)
  })

  it('every outgoing address is still a screen in the menu: nothing in the destination list points at the old dead module path or at a name the menu no longer has', async () => {
    const targets = await import('../../components/domain/competency/cm-dashboard-targets')
    const all = [
      targets.COMPETENCIES, targets.FRAMEWORKS, targets.ROLE_REQUIREMENTS, targets.ASSESSMENTS, targets.CERTIFICATIONS, targets.DEVELOPMENT,
      targets.EMPLOYEE_PROFILES, targets.GAP_INBOX, targets.AUDIT, targets.APPROVALS, targets.ASSIGNMENTS, targets.CENTERS,
    ]
    for (const d of all) {
      assert.ok(d.link.startsWith('/module/'), d.link)
      assert.ok(!d.link.includes('competency-management'), d.link)
      assert.doesNotMatch(d.name, /Competency Library|Competency Framework|Capability Gap Inbox|Audit & Activity Center|^Assessments$/, `${d.name} is an old name`)
    }
    assert.deepEqual(Object.values(targets.DO_NEXT_DESTINATION).map((d) => d.name), [
      'Development & Career Paths', 'Competency Assessments', 'Certifications', 'Gap Inbox', 'Frameworks & Requirements',
    ])
  })
})
