/**
 * Recruitment > Candidate assessments > Results, on a server that has the ROUND-WISE TESTS (Talent interviewer programme, wave 2, 26 Dec 2026, slice S3): the real screen against a fake back end.
 *
 * Pinned:
 *   - each row says which test and attempt it is ("Test 2 of 2", "attempt 2"), and the pass mark drawn on its bar is the one frozen on THAT sitting, in percent;
 *   - a candidate who needs a person says "Needs a decision", and the shortlist decision, once taken, is on the row;
 *   - the row's next step is what the server says it can be: "Invite to test 2" for a passed test whose next one was not sent, "Resend" for one still open, "Retake" for a finished one (which
 *     asks first and keeps the first attempt); the answer is said on the page, with the link when the e-mail could not go;
 *   - the tile "Needs a decision" counts candidates, and Test, "Waiting for" and Decision are inside "More filters" while Stage, Outcome and Position stay on the pinned row;
 *   - an older server's report (no test numbers) draws today's table: no Test column, no next step, no extra tile.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const row = (id: number, extra: Record<string, unknown> = {}) => ({
  id, application_id: id + 100, candidate: `Candidate ${id}`, email: `c${id}@example.test`, job_title: 'Accountant', blueprint: 'Hiring exam', test_types: ['aptitude'], status: 'graded',
  score: 16, max_score: 20, pass_mark: 12, qualified: true, invited_by: 'Hema Rao', invited_at: '2026-12-01 10:00:00', graded_at: '2026-12-02 11:00:00', ...extra,
})

const ROUNDS = {
  round_no: 1, attempt_no: 1, rounds_total: 2, kind: 'simple', blueprint_id: 11, pass_percent: 60, weight: 1, replaced: false,
  actions: { resend: false, retake: true, next: null }, decision: { value: null, label: 'No decision yet' }, needs_decision: false,
}

const SUMMARY = { total: 4, invited: 1, started: 0, submitted: 0, graded: 3, passed: 2, failed: 1, avg_percent: 70 }

interface Options {
  rows?: unknown[]
  summary?: Record<string, unknown>
  roundsReady?: boolean
  inviteAnswer?: Record<string, unknown>
}

async function mountResults(options: Options = {}) {
  const t = await harness({ pathname: '/module/talent-management/recruitment' })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')

  const calls = { reports: [] as Array<Record<string, unknown> | undefined>, invites: [] as unknown[][] }
  const rows = options.rows ?? [
    row(1, { ...ROUNDS, round_no: 1, attempt_no: 2, actions: { resend: false, retake: true, next: { blueprint_id: 12, round_no: 2, title: 'Competency check' } }, needs_decision: true }),
    row(2, { ...ROUNDS, round_no: 2, status: 'started', score: null, max_score: null, qualified: null, graded_at: null, actions: { resend: true, retake: false, next: null }, pass_percent: 72.5 }),
    row(3, { ...ROUNDS, qualified: false, score: 8, decision: { value: 'hold', label: 'Hold' }, needs_decision: false }),
  ]

  mock.method(recruitmentService, 'getCandidateAssessments', (async (params?: Record<string, unknown>) => {
    calls.reports.push(params)
    return {
      status: 1, data: rows, summary: options.summary ?? { ...SUMMARY, needs_decision: 1 }, jobs: [{ id: 5, title: 'Accountant' }], statuses: ['invited', 'graded'], rounds_ready: options.roundsReady ?? true, queue_ready: true,
    }
  }) as never)
  mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({
    status: 1, data: [
      { id: 11, jobrole_id: 101, jobrole: 'Accountant', department_name: null, department_id: null, title: 'Numerical', test_types: ['aptitude'], question_count: 4, total_marks: 20, qualification_marks: 12, time_limit_minutes: 30, is_active: true, updated_at: null, round_no: 1, kind: 'simple' },
      { id: 12, jobrole_id: 101, jobrole: 'Accountant', department_name: null, department_id: null, title: 'Competency check', test_types: ['aptitude'], question_count: 4, total_marks: 20, qualification_marks: 12, time_limit_minutes: 30, is_active: true, updated_at: null, round_no: 2, kind: 'competency' },
    ], test_types: { aptitude: 'Aptitude' }, rounds_ready: true, max_tests: 8,
  })) as never)
  mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: [] })) as never)
  mock.method(recruitmentService, 'getAssessment', (async () => null) as never)
  mock.method(recruitmentService, 'inviteAssessment', (async (...args: unknown[]) => {
    calls.invites.push(args)
    return options.inviteAnswer ?? { status: 1, message: 'Assessment created and emailed to the candidate.', data: { url: 'https://careers.example/assessment/x', email_sent: true, email_error: null } }
  }) as never)

  await t.mount(t.k.h(CmCandidateAssessments, null))
  await waitFor(t.k, () => text(t).includes('Candidate assessments'), 'the screen', 200)
  await t.k.tick(350)

  return { ...t, calls }
}

type Mounted = Awaited<ReturnType<typeof mountResults>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const bodyRows = (t: Mounted) => t.k.all('tbody tr').map((tr) => (tr.textContent ?? '').replace(/\s+/g, ' '))
const nextButton = (t: Mounted, label: string) => t.k.all('tbody button').find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined

describe('Results of round-wise tests', () => {
  it('says which test and attempt each row is and draws the pass mark that was frozen on that sitting', async () => {
    const t = await mountResults()
    const header = t.k.all('thead th').map((th) => th.textContent?.trim())

    assert.ok(header.includes('Test') && header.includes('Next step'))
    const rows = bodyRows(t)
    assert.ok(rows[0].includes('Test 1 of 2') && rows[0].includes('attempt 2'), rows[0])
    assert.ok(rows[1].includes('Test 2 of 2') && !rows[1].includes('attempt'), 'attempt 1 is not announced')

    const marks = t.k.all('[title^="Pass mark:"]').map((n) => n.getAttribute('title'))
    assert.ok(marks.includes('Pass mark: 60%'))
    assert.ok(!marks.some((title) => title?.includes('Qualifying mark')), 'no marks-based pass mark on a sitting that has a percent')
  })

  it('says "Needs a decision" for a candidate who needs a person and shows the decision once it is taken', async () => {
    const t = await mountResults()
    const rows = bodyRows(t)

    assert.ok(rows[0].includes('Needs a decision'))
    assert.ok(!rows[2].includes('Needs a decision'))
    assert.ok(rows[2].includes('Hold'), 'the decision is on the row')
    assert.ok(text(t).includes('candidates waiting for you'), 'the tile')
  })

  it('offers what the server says each row can do, and nothing else', async () => {
    const t = await mountResults()

    assert.ok(nextButton(t, 'Invite to test 2'), 'a passed test whose next was not sent')
    assert.ok(nextButton(t, 'Resend'), 'a test still open')
    assert.equal(t.k.all('tbody button').filter((b) => b.textContent?.trim() === 'Retake').length, 2, 'the two finished sittings')
  })

  it('sends the next test, and resends, with the test named, and says what happened', async () => {
    const t = await mountResults()

    await t.k.click(nextButton(t, 'Invite to test 2')!)
    await t.k.tick(60)
    assert.deepEqual(t.calls.invites[0], [101, 12, { retake: false }])
    assert.ok(text(t).includes('Assessment created and emailed to the candidate.'))

    await t.k.click(nextButton(t, 'Resend')!)
    await t.k.tick(60)
    assert.deepEqual(t.calls.invites[1], [102, 11, { retake: false }])
  })

  it('asks before a retake, keeps the first attempt in its words, and sends retake only after the answer is yes', async () => {
    const t = await mountResults()
    const retake = t.k.all('tbody button').filter((b) => b.textContent?.trim() === 'Retake')[0]

    await t.k.click(retake)
    await t.k.tick(60)
    assert.ok(text(t).includes('Let Candidate 1 sit Test 1 again?'))
    assert.ok(text(t).includes('A new attempt is sent. The first attempt, its answers and its result are kept.'))
    assert.equal(t.calls.invites.length, 0, 'nothing sent before the answer')

    await t.k.click(t.k.withText('Send a new attempt')!)
    await t.k.tick(80)
    assert.deepEqual(t.calls.invites[0], [101, 11, { retake: true }])
  })

  it('shows the link when the e-mail could not go, and a refusal in the server\'s words', async () => {
    const held = await mountResults({ inviteAnswer: { status: 1, message: 'Assessment created. Copy the link to the candidate - email was not sent.', data: { url: 'https://careers.example/assessment/abc', email_sent: false, email_error: 'held' } } })
    await held.k.click(nextButton(held, 'Resend')!)
    await held.k.tick(60)
    assert.ok(text(held).includes('Copy the link to the candidate - email was not sent.'))
    assert.ok(text(held).includes('https://careers.example/assessment/abc'))
  })

  it('puts Test, Waiting for and Decision inside More filters and leaves Stage, Outcome and Position on the row', async () => {
    const t = await mountResults()
    const row = t.k.one('[aria-label="Candidate assessment filters"]')!
    const labels = Array.from(row.querySelectorAll('span')).map((s) => s.textContent?.trim())

    assert.ok(labels.includes('Stage') && labels.includes('Outcome') && labels.includes('Position'))
    assert.ok(!labels.includes('Test') && !labels.includes('Decision'), 'not on the pinned row')

    const trigger = t.k.all('button').find((b) => (b.getAttribute('aria-label') ?? '').startsWith('More filters'))!
    await t.k.click(trigger)
    await t.k.tick(30)
    const popover = t.k.one('[aria-label="More filters"][role="dialog"]')!
    const fields = Array.from(popover.querySelectorAll('label')).map((l) => (l.textContent ?? '').trim())
    assert.deepEqual(fields, ['Test', 'Waiting for', 'Decision'])

    const choose = async (field: string, option: string) => {
      const label = Array.from(popover.querySelectorAll('label')).find((l) => (l.textContent ?? '').trim() === field) as HTMLLabelElement
      const box = popover.querySelector(`[id="${label.htmlFor}"]`) as HTMLSelectElement
      const found = Array.from(box.options).find((o) => (o.textContent ?? '').trim() === option)!
      await t.k.act(async () => {
        Object.getOwnPropertyDescriptor(t.k.w.HTMLSelectElement.prototype, 'value')!.set!.call(box, found.value)
        box.dispatchEvent(new t.k.w.Event('change', { bubbles: true }))
      })
      await t.k.tick(350)
    }

    await choose('Test', 'Test 2')
    await choose('Waiting for', 'Needs a decision')
    await choose('Decision', 'Hold')

    const last = t.calls.reports[t.calls.reports.length - 1]!
    assert.equal(last.round_no, '2')
    assert.equal(last.queue, 'needs_decision')
    assert.equal(last.decision, 'hold')
  })

  it('draws today\'s table from an older server: no Test column, no next step, no extra tile', async () => {
    const t = await mountResults({ roundsReady: false, rows: [row(1), row(2)], summary: SUMMARY })
    const header = t.k.all('thead th').map((th) => th.textContent?.trim())

    assert.ok(!header.includes('Test') && !header.includes('Next step'))
    assert.ok(!text(t).includes('candidates waiting for you'))
    assert.equal(t.k.all('tbody button').filter((b) => b.textContent?.trim() === 'Retake').length, 0)
    assert.ok(t.k.all('[title^="Qualifying mark"]').length > 0, 'the marks-based pass mark is still drawn')
    const trigger = t.k.all('button').find((b) => (b.getAttribute('aria-label') ?? '').startsWith('More filters'))
    assert.equal(trigger, undefined, 'no More filters on the old row')
  })
})
