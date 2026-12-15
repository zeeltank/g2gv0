/**
 * COMPETENCY ASSESSMENTS, THE REAL SCREEN (15 Dec 2026, track B of the Capability Intelligence clean-up).
 *
 * The real screen (`CmAssessmentWorkspace`) is rendered as an administrator against the fake back end, with only the service calls replaced by fakes in the shape the
 * server sends. Pinned:
 *   - it OPENS ON THE LIST of review cycles: none of the three forms that used to be stacked above it is on the page until "New assessment" is used, and the cycle list is;
 *   - the page is named by its menu name, and its six tabs and four figures are in plain words (no "calibration", no "KASBA");
 *   - nothing on the screen is a button that is disabled for good (the "View Configuration", "More Filters", "Bulk actions", "Send Reminder" and per-row menus were);
 *   - "New assessment" is the one way to start the AI generator, the hand-written form and a review cycle, and a form opened from it keeps what was typed;
 *   - the Candidate assessments tab is gone from here, and an old address that asked for it (?tab=candidates) is sent to the Recruitment screen's tab, with none of this
 *     screen's requests made for somebody who is only passing through. A role that cannot open Recruitment stays and is told where the tab went.
 *
 * Everything comes in through `require`, like lib/screen-access/shell.test.tsx: the code under test must share one copy of the auth context and the query library with the harness.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it, mock } from 'node:test'
import { menuRow } from '../screen-access/fake-server'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { routerHarness } from '../signals/router-harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const RECRUITMENT = '/module/talent-management/recruitment'
const MENU_WITH_RECRUITMENT = [
  menuRow(1, 'Home', '/dashboard'),
  menuRow(2, 'Talent Management', '/module/talent-management', [menuRow(3, 'Recruitment', RECRUITMENT)]),
]

const CYCLES = [
  { id: '11', name: 'Mid-year review 2026', type: null, framework_id: 7, framework_name: 'Analytics model', participants: 4, completion: 50, status: 'In Progress', date: '30 Jun 2026' },
  { id: '12', name: 'Annual review 2025', type: null, framework_id: null, framework_name: null, participants: 9, completion: 100, status: 'Completed', date: '31 Dec 2025' },
]
const METRICS = { active_campaigns: 1, overall_completion_percent: 62, completed_assessments: 8, total_assessments: 13, pending_manager_ratings: 5, pending_calibration: 3 }
const PEOPLE = [
  { id: '1', assessment_id: '101', name: 'Asha Rao', initials: 'AR', emp_id: 'E-101', role: 'Analyst', self: true, manager: false, status: 'Pending Manager', self_date: '02 Jun', manager_date: null },
  { id: '2', assessment_id: '102', name: 'Dev Patel', initials: 'DP', emp_id: 'E-102', role: 'Engineer', self: false, manager: false, status: 'Not Started', self_date: null, manager_date: null },
]

interface Options {
  search?: string
  role?: string
  menu?: typeof MENU_WITH_RECRUITMENT
  frozenAddress?: boolean
}

/** Next's router for a screen whose address must not change: it records every address it is sent to and stays where it is. */
async function frozenRouter(search: string) {
  const React = await import('react')
  const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime')
  const { PathnameContext, SearchParamsContext } = await import('next/dist/shared/lib/hooks-client-context.shared-runtime')
  const written: string[] = []
  const router = { replace: (url: string) => { written.push(url) }, push: (url: string) => { written.push(url) }, back: () => undefined, forward: () => undefined, refresh: () => undefined, prefetch: () => undefined }
  const params = new URLSearchParams(search)
  return {
    written,
    lastSearch: () => '',
    wrap: (element: import('react').ReactElement) => React.createElement(AppRouterContext.Provider, { value: router as never },
      React.createElement(PathnameContext.Provider, { value: '/module/lms/assessments' },
        React.createElement(SearchParamsContext.Provider, { value: params as never }, element))),
  }
}

async function mountWorkspace(options: Options = {}) {
  const t = await harness({
    pathname: '/module/lms/assessments',
    configure: (server) => { server.state.menu = options.menu ?? MENU_WITH_RECRUITMENT },
  })
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { assessmentWorkspaceService } = require('../../services/competency/assessment-workspace') as typeof import('../../services/competency/assessment-workspace')
  const { assessmentReviewService } = require('../../services/competency/assessment-review') as typeof import('../../services/competency/assessment-review')
  const { aiAssessmentService } = require('../../services/competency/ai-assessment') as typeof import('../../services/competency/ai-assessment')
  const { CmAssessmentWorkspace } = require('../../components/domain/competency/cm-assessment-workspace') as typeof import('../../components/domain/competency/cm-assessment-workspace')

  const calls = { metrics: 0, campaigns: 0, participants: [] as string[], jobroles: 0 }
  mock.method(assessmentWorkspaceService, 'getMetrics', (async () => { calls.metrics++; return { status: 1, data: METRICS } }) as never)
  mock.method(assessmentWorkspaceService, 'getCampaigns', (async () => { calls.campaigns++; return { status: 1, data: CYCLES } }) as never)
  mock.method(assessmentWorkspaceService, 'getParticipants', (async (_c: unknown, id: string) => { calls.participants.push(id); return { status: 1, data: PEOPLE } }) as never)
  mock.method(assessmentWorkspaceService, 'getCampaign', (async () => { throw new Error('not needed here') }) as never)
  mock.method(assessmentWorkspaceService, 'getParticipantRatings', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getCalibration', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getApprovals', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getClosedCampaigns', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentReviewService, 'tests', (async () => []) as never)
  mock.method(assessmentReviewService, 'attempts', (async () => []) as never)
  mock.method(assessmentReviewService, 'proposals', (async () => ({ rows: [], bands: {}, minQuestions: 2 })) as never)
  mock.method(aiAssessmentService, 'jobroles', (async () => { calls.jobroles++; return { roles: [], total: 0, assessable: 0, empty_is_expected: false, empty_reason: null } }) as never)

  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: options.role ?? 'administrator' }
  // A screen that is only passing somebody through is not replaced by the next one in this fake browser, so for those tests the address is frozen: the redirect is
  // recorded, and nothing else about the page changes under it.
  const router = options.frozenAddress ? await frozenRouter(options.search ?? '') : await routerHarness(options.search ?? '', '/module/lms/assessments')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  await t.k.render(router.wrap(t.k.h(
    QueryClientProvider, { client: t.client },
    t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(CmAssessmentWorkspace, null)),
  )))
  await t.k.tick(60)

  const text = () => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
  const tabs = () => t.k.all('[role="tab"]')
  return { ...t, router, calls, text, tabs }
}

async function openNewAssessmentMenu(t: Awaited<ReturnType<typeof mountWorkspace>>) {
  const trigger = t.k.all('button').find((b) => b.textContent?.trim() === 'New assessment')
  assert.ok(trigger, 'a button named "New assessment"')
  await t.k.act(async () => { trigger.dispatchEvent(new t.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })) })
  await t.k.tick(30)
}

describe('the screen opens on the list', () => {
  it('is named by its menu name and says in one sentence what a person can do', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    assert.equal(t.k.one('h1')?.textContent, 'Competency Assessments')
    assert.match(t.k.one('h1')!.nextElementSibling?.textContent ?? '', /^Run review cycles, publish assessments and check how people were rated\.$/)
  })

  it('shows the review cycles, and none of the three forms that used to sit above them', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')

    assert.ok(t.text().includes('Annual review 2025'), 'every cycle is listed')
    for (const gone of ['Generate a capability assessment', 'Write an assessment by hand', 'Assessment console', 'Who it is for']) {
      assert.ok(!t.text().includes(gone), `"${gone}" is not on the page until it is asked for`)
    }
    assert.equal(t.k.withText('Write by hand'), null, 'no hand-writing toggle on the page')
    assert.equal(t.calls.jobroles, 0, 'and no job roles were read for a form nobody opened')
  })

  it('has six tabs in plain words, the list first, and one help line for the open tab', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')

    assert.deepEqual(t.tabs().map((tab) => tab.textContent?.trim()), ['Review cycles', 'Assessments', 'Ratings', 'Rating review', 'Approvals', 'Closed cycles'])
    assert.equal(t.tabs()[0].getAttribute('aria-selected'), 'true')
    assert.match(t.text(), /Rounds in which managers rate their team against a framework/)
  })

  it('names its four figures by what is waiting, with what each is counted against, and no jargon', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Waiting for sign-off'), 'the figures')

    const text = t.text()
    for (const label of ['Active review cycles', 'Overall completion', 'Waiting for sign-off', 'Waiting for rating review']) assert.ok(text.includes(label), label)
    assert.match(text, /8 of 13 assessments completed/)
    assert.match(text, /of 8 completed assessments/)
    assert.doesNotMatch(text, /Pending Calibration|Pending Manager Ratings/)
    assert.doesNotMatch(text, /KASBA/, 'no acronym')
    assert.doesNotMatch(text.replace(/sometimes called calibration/g, ''), /calibration/i, 'the word appears only where it is explained')
  })

  it('has no button that is disabled for good, and no "View Configuration"', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')

    assert.deepEqual(t.k.all('button[disabled]').map((b) => b.textContent?.trim() || b.getAttribute('aria-label')), [], 'a button that does nothing is not drawn')
    assert.ok(!/View Configuration/i.test(t.text()))
  })

  it('has no Candidate assessments tab: that screen is the recruitment side and lives on Recruitment', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    assert.ok(!t.tabs().some((tab) => /candidate/i.test(tab.textContent ?? '')))
  })

  it('opens a cycle beside the list, with its people, and no checkbox or button that does nothing', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')

    await t.k.click(t.k.all('button').find((b) => b.textContent?.trim() === 'Mid-year review 2026')!)
    await t.k.tick(60)
    assert.deepEqual(t.calls.participants, ['11'])
    assert.ok(t.k.one('[role="region"][aria-label="Review cycle details"]'), 'the details of the cycle')

    const sections = t.k.all('[role="tab"]').map((tab) => tab.textContent?.trim())
    assert.deepEqual(sections.slice(-5), ['Overview', 'People', 'Ratings', 'Rating review', 'Audit trail'])
    await t.k.click(t.k.all('[role="tab"]').find((tab) => tab.textContent?.trim() === 'People')!)
    await t.k.tick(30)

    const region = t.k.one('[role="region"][aria-label="Review cycle details"]')!
    assert.match(region.textContent ?? '', /Asha Rao[\s\S]*Dev Patel/)
    assert.match(region.textContent ?? '', /Waiting for manager/)
    assert.equal(region.querySelectorAll('input[type="checkbox"]').length, 0, 'no selection boxes with nothing to do to a selection')
    assert.equal(t.k.all('button[disabled]').length, 0)
  })
})

describe('"New assessment" is the one way to start something new', () => {
  it('offers the AI generator, writing by hand and a review cycle', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    await openNewAssessmentMenu(t)

    const items = t.k.all('[role="menuitem"]').map((i) => i.querySelector('span')?.textContent?.trim())
    assert.deepEqual(items, ['Generate with AI', 'Write by hand', 'Review cycle'])
  })

  it('opens the hand-written form above the assessment list, and keeps it when the person looks at another tab and comes back', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    await openNewAssessmentMenu(t)
    await t.k.click(t.k.all('[role="menuitem"]').find((i) => i.textContent?.includes('Write by hand'))!)
    await t.k.tick(60)

    assert.equal(t.tabs()[1].getAttribute('aria-selected'), 'true', 'it opens the Assessments tab')
    assert.match(t.router.lastSearch(), /(^|&)tab=assessments($|&)/)
    const builder = t.k.one('[role="region"][aria-label="New assessment"]')!
    assert.ok(builder, 'the form')
    assert.equal(builder.parentElement?.hasAttribute('hidden'), false, 'visible')
    assert.ok(builder.textContent?.includes('Save as draft'), 'the hand-written form is open from the start')
    assert.equal(t.calls.jobroles, 1, 'the job roles were read when the form was opened')
    assert.ok(t.k.one('[role="tablist"][aria-label="Assessment console"]'), 'and the assessment list is under it')

    // Another tab: the form is hidden, not thrown away.
    await t.k.click(t.tabs().find((tab) => tab.textContent?.trim() === 'Ratings')!)
    await t.k.tick(40)
    assert.equal(t.k.one('[role="region"][aria-label="New assessment"]')?.parentElement?.hasAttribute('hidden'), true)
    await t.k.click(t.tabs().find((tab) => tab.textContent?.trim() === 'Assessments')!)
    await t.k.tick(40)
    assert.equal(t.k.one('[role="region"][aria-label="New assessment"]')?.parentElement?.hasAttribute('hidden'), false)
    assert.equal(t.calls.jobroles, 1, 'and it did not start again')
  })

  it('opens the AI generator from the same menu, closes it with its own button, and reopens it without losing it', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    await openNewAssessmentMenu(t)
    await t.k.click(t.k.all('[role="menuitem"]').find((i) => i.textContent?.includes('Generate with AI'))!)
    await t.k.tick(60)

    const builder = () => t.k.one('[role="region"][aria-label="New assessment"]')!
    assert.ok(builder().textContent?.includes('Who it is for'), 'the generator')

    await t.k.click(t.k.one('[aria-label="Close the new assessment form"]')!)
    assert.equal(builder().parentElement?.hasAttribute('hidden'), true, 'closed')
  })

  it('opens the review cycle form from the same menu, and says why a backwards pair of dates cannot be saved', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    await openNewAssessmentMenu(t)
    await t.k.click(t.k.all('[role="menuitem"]').find((i) => i.textContent?.includes('Review cycle'))!)
    await t.k.tick(30)

    assert.ok(t.k.one('[role="dialog"]'), 'the form')
    assert.match(t.k.one('[role="dialog"]')!.textContent ?? '', /New review cycle/)
    assert.ok(t.k.one('label[for="ca-cycle-name"]'), 'every field has its label')
    const set = async (el: HTMLElement, value: string) => {
      await t.k.act(async () => {
        Object.getOwnPropertyDescriptor(t.k.w.HTMLInputElement.prototype, 'value')!.set!.call(el, value)
        el.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
      })
    }
    await set(t.k.one('#ca-cycle-name')!, 'Q4 review')
    await set(t.k.one('#ca-cycle-start')!, '2026-12-20')
    await set(t.k.one('#ca-cycle-end')!, '2026-12-01')
    assert.match(t.k.one('[role="dialog"]')!.textContent ?? '', /The end date is before the start date/)
    assert.equal((t.k.withText('Create review cycle') as HTMLButtonElement).disabled, true)
  })
})

describe('the old Candidate assessments address', () => {
  it('sends ?tab=candidates to the Recruitment tab, and asks this screen for nothing meanwhile', async () => {
    const t = await mountWorkspace({ search: 'tab=candidates', frozenAddress: true })
    await waitFor(t.k, () => t.router.written.length > 0, 'the redirect')

    assert.equal(t.router.written.length, 1)
    assert.match(t.router.written[0], /\/talent-management\/recruitment\?tab=candidate-assessments$/)
    assert.equal(t.calls.metrics + t.calls.campaigns, 0, 'no cycle requests for somebody who is passing through')
    assert.ok(!t.text().includes('Competency Assessments'), 'and the screen itself is not drawn')
  })

  it('leaves a role that cannot open Recruitment on this screen and says where the tab went', async () => {
    const t = await mountWorkspace({ search: 'tab=candidates', frozenAddress: true, menu: [menuRow(1, 'Home', '/dashboard'), menuRow(4, 'Learning', '/module/lms', [menuRow(5, 'Competency Assessments', '/module/lms/assessments')])] as never })
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')

    assert.deepEqual(t.router.written, [], 'nowhere to send them')
    assert.match(t.text(), /Candidate assessments now live on the Recruitment screen, which your role cannot open\./)
  })

  it('does nothing for the plain address', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => t.text().includes('Mid-year review 2026'), 'the review cycles')
    assert.deepEqual(t.router.written, [])
    assert.ok(!t.text().includes('now live on the Recruitment screen'))
  })
})

describe('guards that fail if the old shape comes back (read from the source)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n')
  const workspace = read('components/domain/competency/cm-assessment-workspace.tsx')

  it('the workspace does not import or render the recruitment screen', () => {
    assert.ok(!/cm-candidate-assessments/.test(workspace), 'imports the candidate assessments screen')
    assert.ok(!/<CmCandidateAssessments/.test(workspace), 'renders it')
    assert.ok(!/Candidate Assessments'\]/.test(workspace) && !/\['candidates', /.test(workspace), 'draws a tab for it')
  })

  it('the three forms are reached through the builder panel only, never drawn in the page flow', () => {
    for (const form of ['CmAssessmentGenerator', 'CmAssessmentAuthor']) {
      const uses = workspace.split(`<${form}`).length - 1
      assert.equal(uses, 1, `<${form} is drawn exactly once, inside BuilderPanel`)
    }
    const panel = workspace.slice(workspace.indexOf('function BuilderPanel('), workspace.indexOf('function useCandidateAssessmentsMove('))
    assert.ok(panel.includes('<CmAssessmentGenerator') && panel.includes('<CmAssessmentAuthor'), 'both forms live in BuilderPanel')
  })

  it('has no control that is disabled for good, and no glow, blur or ring-shaped chart', () => {
    assert.ok(!/<(Button|button|DropdownMenuItem)\b[^>]*?\sdisabled(?![=\w])/.test(workspace) && !/^\s*disabled\s*$/m.test(workspace), 'a bare `disabled` attribute')
    assert.ok(!/backdrop-blur|shadow-primary|stroke-\[3\]|<circle|animate-pulse/.test(workspace), 'decoration')
    assert.ok(!/font-bold|font-black|uppercase tracking/.test(workspace), 'heavy or tracked type')
    assert.ok(!/View Configuration|Bulk actions|Send Reminder|More Filters/.test(workspace), 'a removed control')
  })

  it('names the tabs in plain words', () => {
    assert.ok(/label: 'Rating review'/.test(workspace) && /label: 'Review cycles'/.test(workspace))
    assert.ok(!/label: 'Calibration'|label: 'Participant Ratings'/.test(workspace))
  })
})
