/**
 * CANDIDATE ASSESSMENTS LIVES ON THE RECRUITMENT SCREEN (15 Dec 2026, track B).
 *
 * Exam templates and the assessments sent to job candidates are the recruitment side of "assessment", not a competency assessment of employees, so the tab moved from
 * Competency Assessments to Recruitment. The real Recruitment screen is rendered against the fake back end with only the service calls replaced. Pinned:
 *   - the tab is on the Recruitment screen, between Candidates and Interviews, for the four roles the server answers it to (administrator, both HR roles, recruiter), and for
 *     nobody else (the server would only refuse every request: profile:admin,hr,recruiter);
 *   - ?tab=candidate-assessments opens it and it does the old job: the report, the exam templates and Send assessment are there, read from the same service calls;
 *   - it carries its own figures and search, so the hiring KPI row and the search box of the other tabs are not drawn above it, and the other tabs are exactly as before
 *     (the KPI row and the tab's own search are there on Interviews; Candidates is still the default and ?tab=candidates still opens it);
 *   - removing an exam template asks first.
 *
 * Everything comes in through `require`, like lib/screen-access/shell.test.tsx.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { menuRow } from '../screen-access/fake-server'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { routerHarness } from '../signals/router-harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const RECRUITMENT = '/module/talent-management/recruitment'

const REPORT = {
  status: 1,
  data: [{
    id: 1, application_id: 5, candidate: 'Meera Shah', email: 'meera@example.test', job_title: 'Data analyst', blueprint: 'Aptitude round', test_types: ['aptitude'],
    status: 'graded', score: 72, max_score: 100, pass_mark: 40, qualified: true, invited_by: 'Hema Rao', invited_at: '2026-12-01 10:00:00', graded_at: '2026-12-02 11:00:00',
  }],
  summary: { total: 1, invited: 0, started: 0, submitted: 0, graded: 1, passed: 1, failed: 0, avg_percent: 72 },
  jobs: [{ id: 3, title: 'Data analyst' }],
  statuses: ['graded'],
}
const BLUEPRINT = { id: 9, department_id: null, jobrole_id: 7, jobrole: 'Data analyst', department_name: null, title: 'Aptitude round', test_types: ['aptitude'], question_count: 10, total_marks: 100, qualification_marks: 40, time_limit_minutes: 45, is_active: true }

async function mountRecruitment(search: string, role = 'administrator', interviewRows: unknown[] = []) {
  const t = await harness({
    pathname: RECRUITMENT,
    configure: (server) => { server.state.menu = [menuRow(1, 'Home', '/dashboard'), menuRow(2, 'Talent Management', '/module/talent-management', [menuRow(3, 'Recruitment', RECRUITMENT)])] },
  })
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { RecruitmentCenter } = require('../../components/domain/talent/recruitment/recruitment-center') as typeof import('../../components/domain/talent/recruitment/recruitment-center')

  const calls = { report: 0, blueprints: 0, removed: [] as number[] }
  const empty = async () => []
  for (const name of ['getJobs', 'getApplications', 'getInterviewers', 'getOffers', 'getPendingFeedback'] as const) mock.method(recruitmentService, name, empty as never)
  mock.method(recruitmentService, 'getInterviews', (async () => interviewRows) as never)
  mock.method(recruitmentService, 'getCandidateKanban', (async () => ({ data: [] })) as never)
  mock.method(recruitmentService, 'getRequisitions', (async () => ({ data: [] })) as never)
  mock.method(recruitmentService, 'getTeamOverview', (async () => ({ data: {} })) as never)
  mock.method(recruitmentService, 'getFunnel', (async () => ({ data: [] })) as never)
  mock.method(recruitmentService, 'getCandidateAssessments', (async () => { calls.report++; return REPORT }) as never)
  mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => { calls.blueprints++; return { status: 1, data: [BLUEPRINT], test_types: { aptitude: 'Aptitude' } } }) as never)
  mock.method(recruitmentService, 'deleteAssessmentBlueprint', (async (id: number) => { calls.removed.push(id); return { status: 1, message: 'Blueprint removed.' } }) as never)

  const user = { id: '2', email: 'a@example.test', name: 'Person', role }
  const router = await routerHarness(search, RECRUITMENT)
  await t.k.render(router.wrap(t.k.h(
    QueryClientProvider, { client: t.client },
    t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(RecruitmentCenter, null)),
  )))
  await waitFor(t.k, () => t.k.all('h1').some((h) => h.textContent?.trim() === 'Recruitment'), 'the Recruitment screen', 200)
  await t.k.tick(60)

  const text = () => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
  const tabNames = () => t.k.all('[role="tab"]').map((b) => b.textContent?.trim())
  /**
   * Whether the grid of hiring figures is drawn. It is always in the page; the Signals and Candidate assessments tabs only hide it (the class that does is `hidden`,
   * which replaces `grid` when the classes are merged). The label must be found, so a changed label cannot make "not hidden" pass for nothing.
   */
  const kpiRowHidden = () => {
    const label = t.k.all('span').find((s) => s.textContent?.trim() === 'Open Requisitions')
    assert.ok(label, 'the Open Requisitions figure is in the page')
    return !!label.closest('.hidden')
  }
  return { ...t, calls, text, tabNames, kpiRowHidden }
}

describe('the Recruitment screen itself (15 Dec 2026: titled like its menu entry, real tabs)', () => {
  it('is titled "Recruitment" like its menu entry, and its figures are a label, a figure and a comparison (no icon tile)', async () => {
    const t = await mountRecruitment('')
    assert.equal(t.k.one('h1')?.textContent?.trim(), 'Recruitment')
    const card = t.k.all('div').find((d) => d.textContent?.startsWith('Open Requisitions') && d.className.includes('p-4'))
    assert.ok(card, 'the Open Requisitions figure card')
    assert.equal(card.querySelector('svg'), null, 'no decorative icon in a figure card')
  })

  it('draws its tabs as a real tab list, and the open tab has one panel named by its tab', async () => {
    const t = await mountRecruitment('tab=candidate-assessments')
    const list = t.k.one('[role="tablist"]')
    assert.equal(list?.getAttribute('aria-label'), 'Recruitment sections')
    const selected = t.k.all('[role="tab"]').filter((b) => b.getAttribute('aria-selected') === 'true')
    assert.equal(selected.length, 1)
    assert.equal(selected[0].textContent?.trim(), 'Candidate assessments')
    const panel = t.k.one('[role="tabpanel"]')
    assert.equal(panel?.getAttribute('aria-labelledby'), selected[0].id)
    assert.equal(selected[0].getAttribute('aria-controls'), panel?.id)
  })
})

describe('the Candidate assessments tab on the Recruitment screen', () => {
  it('sits between Candidates and Interviews for an administrator', async () => {
    const t = await mountRecruitment('')
    assert.deepEqual(t.tabNames(), ['Requisitions', 'Job Openings', 'Candidates', 'Candidate assessments', 'Interviews', 'Offers', 'Signals'])
  })

  it('opens from ?tab=candidate-assessments and does the old job: the report, the templates, Send assessment', async () => {
    const t = await mountRecruitment('tab=candidate-assessments')
    await waitFor(t.k, () => t.text().includes('Meera Shah'), 'the assessment report', 200)

    assert.ok(t.text().includes('Set the exam for a job role once'), 'its own heading text')
    assert.ok(t.k.withText('Send assessment'), 'Send assessment')
    assert.equal(t.calls.report >= 1, true, 'the report was read through the same service call')
    assert.match(t.text(), /Qualified/)
    assert.match(t.text(), /72%/)

    await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Exam templates'))!)
    await t.k.tick(40)
    assert.ok(t.text().includes('Aptitude round'), 'the exam templates')
    assert.ok(t.k.withText('New template'), 'New template')
  })

  it('carries its own figures and search, so the hiring KPI row and the other tabs\' search box are not drawn above it', async () => {
    const t = await mountRecruitment('tab=candidate-assessments')
    await waitFor(t.k, () => t.text().includes('Meera Shah'), 'the assessment report', 200)

    assert.equal(t.kpiRowHidden(), true, 'the hiring figures are hidden')
    assert.equal(t.k.all('input').filter((i) => /^Search (requisitions|interviews|offers|candidate assessments)/.test(i.getAttribute('placeholder') ?? '')).length, 0, 'no second search box from the tab strip')
    assert.equal(t.k.all('input').filter((i) => (i.getAttribute('aria-label') ?? '') === 'Search candidate, email or position').length, 1, 'its own search')
  })

  it('does not change the other tabs: Requisitions (the first tab) is the default and ?tab=candidates still opens Candidates; Interviews keeps the figures and its search', async () => {
    const plain = await mountRecruitment('')
    assert.equal(plain.kpiRowHidden(), false, 'the figures are on the default tab')
    assert.ok(plain.k.all('input').some((i) => (i.getAttribute('placeholder') ?? '').startsWith('Search requisitions')), 'and the Requisitions search is open')
    assert.ok(!plain.k.all('input').some((i) => i.getAttribute('placeholder') === 'Search candidates...'), 'not the Candidates filter bar')
    assert.equal(plain.tabNames()[0], 'Requisitions', 'it is the first tab of the row')
    assert.equal(plain.calls.report, 0, 'and nothing of the candidate assessments is read until its tab is opened')
    await cleanup()

    const candidates = await mountRecruitment('tab=candidates')
    assert.ok(candidates.k.all('input').some((i) => i.getAttribute('placeholder') === 'Search candidates...'))
    await cleanup()

    const interviews = await mountRecruitment('tab=interviews')
    assert.equal(interviews.kpiRowHidden(), false)
    assert.ok(interviews.k.all('input').some((i) => i.getAttribute('placeholder') === 'Search interviews…'), 'the tab strip\'s search is there')
  })

  it('is not drawn for a role the server would only refuse, and a link to it opens Candidates instead', async () => {
    for (const role of ['executive', 'auditor', 'reporting_manager', 'department_head', 'employee']) {
      const t = await mountRecruitment('tab=candidate-assessments', role)
      assert.ok(!t.tabNames().includes('Candidate assessments'), `${role}: no tab`)
      assert.ok(t.k.all('input').some((i) => i.getAttribute('placeholder') === 'Search candidates...'), `${role}: the link opened Candidates`)
      assert.equal(t.calls.report + t.calls.blueprints, 0, `${role}: nothing was asked of the server`)
      await cleanup()
    }
    for (const role of ['administrator', 'hr_manager', 'hr_executive', 'recruiter']) {
      const t = await mountRecruitment('', role)
      assert.ok(t.tabNames().includes('Candidate assessments'), `${role}: the tab`)
      await cleanup()
    }
  })

  it('asks before an exam template is removed, and removes nothing on Cancel', async () => {
    const t = await mountRecruitment('tab=candidate-assessments')
    await waitFor(t.k, () => t.text().includes('Meera Shah'), 'the assessment report', 200)
    await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Exam templates'))!)
    await t.k.tick(40)

    await t.k.click(t.k.all('button').find((b) => b.textContent?.trim() === 'Remove')!)
    await t.k.tick(30)
    const dialog = t.k.one('[role="alertdialog"]')
    assert.ok(dialog, 'a question first')
    assert.match(dialog!.textContent ?? '', /Remove Aptitude round\?/)
    assert.deepEqual(t.calls.removed, [], 'nothing is removed by asking')

    await t.k.click(Array.from(dialog!.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Cancel')!)
    await t.k.tick(30)
    assert.deepEqual(t.calls.removed, [], 'Cancel changes nothing')

    await t.k.click(t.k.all('button').find((b) => b.textContent?.trim() === 'Remove')!)
    await t.k.tick(30)
    await t.k.click(Array.from(t.k.one('[role="alertdialog"]')!.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Remove template')!)
    await t.k.tick(30)
    assert.deepEqual(t.calls.removed, [9], 'only the destructive button removes it')
  })

  it('renders the candidate calendar from real interview records and states its scope honestly', async () => {
    const t = await mountRecruitment('tab=candidates', 'administrator', [{
      id: 8, job_id: 3, applicant_id: 5, interview_date: '2026-12-19', time: '10:00', status: 'Scheduled', candidate_name: 'Meera Shah',
    }])
    await t.k.click(t.k.all('button').find((button) => button.textContent?.trim() === 'Calendar')!)
    await t.k.tick(30)

    assert.ok(t.text().includes('Interview calendar'))
    assert.ok(t.text().includes('Meera Shah'))
    assert.ok(t.text().includes('Follow-up and onboarding dates are not part of this view.'))
    assert.ok(!t.text().includes('View interview schedules, follow-up dates, and onboarding timelines in a calendar format.'))
  })
})
