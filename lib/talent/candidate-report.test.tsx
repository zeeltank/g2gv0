/**
 * THE CANDIDATE REPORT AND THE SHORTLIST DECISION (Talent interviewer programme, wave 1, 26 Dec 2026): the hiring rounds and the decision HR takes after the tests, drawn above the
 * assessment block of the Screening tab.
 *
 * The real block (`CandidateAssessmentBlock`) and the real drawer (`CandidateDetailPanel`) in a fake browser, with only `fetch` replaced: the fake back end answers the report, the decision and
 * the assessment, so what goes out on the wire is read from the calls themselves.
 *
 * Pinned:
 *   - one row per test: "Test N of M", its name, a band that is WORDS (and an icon), the score, the pass mark, passed or not, and the date; a paper nobody has marked shows a dash and "Not marked yet",
 *     never 0% and never "Not passed";
 *   - the competencies are drawn against the level the role requires, by the same bars the Screening tab has always had;
 *   - the decision: three choices in the contract's words, the sentence under "Move to interview" and under "Do not move forward", Save only for a new choice, Clear only for a saved one, the server's own
 *     sentence for a refusal, and the screen that lists the candidate told when a decision moved them;
 *   - when the server has no report to give (404, 409, 403) the new section is not there and today's block stays; any other failure is said, with Try again;
 *   - Print puts one print copy into the page for the moment of printing (no contact details, no pay), and takes it out again;
 *   - the Candidates drawer opens on the Screening tab when asked to ("Report"), and shows the report for a candidate who has no AI screening result.
 *
 * Everything comes in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx (one copy of the auth context and the query library with the harness).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'
import { textOf, typeInto } from '../fields/dom-helpers'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const APPLICATION = 5

const COMPETENCIES = [
  { competency_id: 501, name: 'General Ledger', required_level: 4, level: 4, gap: 0, mandatory: true, score_percent: 73.33, measured_items: 2 },
  { competency_id: 502, name: 'Financial Reporting', required_level: 3, level: 2, gap: 1, mandatory: false, score_percent: 55, measured_items: 1 },
]

const ROUND_ONE = {
  round_no: 1, name: 'Accountant exam', kind: 'competency', state: 'graded', band: 'strong', competencies: COMPETENCIES, probes: [], sitting_id: 11, attempt_no: 1,
  score: 16, max_score: 20, percent: 80, pass_percent: 50, margin: 30, qualified: true, qualification_marks: 10, fit_percent: 91, invited_at: '2026-12-20 10:00:00', submitted_at: '2026-12-22 10:00:00',
  graded_at: '2026-12-22 10:05:00', awaiting: 0, flags: [],
}

const ROUND_TWO = {
  round_no: 2, name: 'Aptitude paper', kind: 'simple', state: 'graded', band: 'borderline', competencies: [], probes: [], sitting_id: 12, attempt_no: 1,
  score: 9, max_score: 20, percent: 45, pass_percent: 50, margin: -5, qualified: false, qualification_marks: 10, fit_percent: null, invited_at: '2026-12-23 10:00:00', submitted_at: '2026-12-24 10:00:00',
  graded_at: '2026-12-24 10:05:00', awaiting: 0, flags: [],
}

const ROUND_UNMARKED = {
  round_no: 3, name: 'Written paper', kind: 'simple', state: 'submitted', band: 'pending', competencies: [], probes: [], sitting_id: 13, attempt_no: 1,
  score: null, max_score: 20, percent: null, pass_percent: 50, margin: null, qualified: null, qualification_marks: 10, fit_percent: null, invited_at: '2026-12-25 10:00:00', submitted_at: '2026-12-25 11:00:00',
  graded_at: null, awaiting: 2, flags: ['awaiting_marks'],
}

const PENDING_VERDICT = { value: null, label: 'No decision yet', reason: null, source: null, by: null, at: null, needs_decision: true, why: ['Aptitude paper is below the pass mark.'] }

function reportOf(over: Record<string, unknown> = {}) {
  return {
    pack_version: 1, audience: 'hr', generated_at: '2026-12-26T10:00:00+00:00',
    application: { id: APPLICATION, name: 'Meera K Shah', job_title: 'Accountant', department: 'Finance', applied_on: '2026-12-10', stage: 'Assessment', status: 'Assessment', stage_key: 'assessment', email: 'meera@example.invalid', mobile: '9990001234', expected_salary: 450000 },
    resume: { has_file: true, url: 'https://files.invalid/resume.pdf' },
    assessment: { rounds_total: 2, complete: true, rounds: [ROUND_ONE, ROUND_TWO] },
    verdict: PENDING_VERDICT,
    interviews: [{ interview_no: 1, date: '2026-12-28', time: '10:30', status: 'Scheduled', is_mine: false, interviewers: [{ id: 12, name: 'Esha Rao' }], feedback_count: 0 }],
    ...over,
  }
}

interface Options {
  /** The report the fake back end answers with (default: two tests and no decision). */
  report?: Record<string, unknown>
  /** Answers the report with a status of its own instead (404, 409, 403, 500). */
  reportStatus?: number
  /** Answers the report with whatever this returns, each time it is asked. */
  reportReply?: () => Reply
  /** What the decision route answers. */
  decide?: (call: Call) => Reply
  assessment?: unknown
}

const SAVED_HOLD = { status: 200, body: { status: 1, message: 'Hold was recorded. Their stage was not changed.', data: { verdict: { ...PENDING_VERDICT, value: 'hold', label: 'Hold' }, changed: true, moved: false, stage: 'Assessment' } } }

async function mountBlock(options: Options = {}) {
  const delegate = (call: Call): Reply | null => {
    if (call.method === 'GET' && call.path.endsWith(`/talent/applications/${APPLICATION}/report`)) {
      if (options.reportReply) return options.reportReply()
      if (options.reportStatus) return { status: options.reportStatus, body: { status: 0, message: 'Not available', data: null } }
      return { status: 200, body: { status: 1, data: options.report ?? reportOf() } }
    }
    if (call.method === 'GET' && call.path.endsWith(`/talent/applications/${APPLICATION}/assessment`)) return { status: 200, body: { status: 1, data: options.assessment ?? null } }
    if (call.method === 'POST' && call.path.endsWith(`/talent/applications/${APPLICATION}/shortlist`)) return options.decide?.(call) ?? SAVED_HOLD
    return null
  }

  const t = await harness({ pathname: '/module/talent-management/recruitment', delegate })
  const { CandidateAssessmentBlock } = require('../../components/domain/talent/recruitment/candidate-assessment-block') as typeof import('../../components/domain/talent/recruitment/candidate-assessment-block')
  const staged = { stageChanged: 0 }

  await t.mount(t.k.h(CandidateAssessmentBlock, { applicationId: APPLICATION, candidateStage: 'Assessment', onStageChanged: () => { staged.stageChanged += 1 } }))
  await t.k.tick(40)

  return { ...t, staged, delegate }
}

type Mounted = Awaited<ReturnType<typeof mountBlock>>

const text = (m: Mounted) => textOf(m.k.w.document.body)
const reportCalls = (m: Mounted) => m.server.calls('GET', `/talent/applications/${APPLICATION}/report`)
const decisionCalls = (m: Mounted) => m.server.calls('POST', `/talent/applications/${APPLICATION}/shortlist`)
const button = (m: Mounted, name: string | RegExp) =>
  m.k.all('button').find((node) => (name instanceof RegExp ? name.test(textOf(node)) || name.test(node.getAttribute('aria-label') ?? '') : textOf(node) === name || node.getAttribute('aria-label') === name)) ?? null
const rounds = (m: Mounted) => m.k.all('[data-testid="report-round"]')
const radio = (m: Mounted, label: string) => m.k.all('input[type="radio"]').find((input) => textOf(input.closest('label')).startsWith(label)) as HTMLInputElement | undefined

async function ready(m: Mounted, what = 'the hiring rounds') {
  await waitFor(m.k, () => m.k.all('[data-testid="candidate-report"]').length > 0 && text(m).includes('Hiring rounds') && !text(m).includes('Loading'), what)
}

// ── the tests, one row each ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('the hiring rounds', () => {
  it('draws one row per test: "Test N of M", the name, the band in words, the score, the pass mark, passed or not and the date', async () => {
    const m = await mountBlock()
    await ready(m)

    const rows = rounds(m)
    assert.equal(rows.length, 2)

    const first = textOf(rows[0])
    assert.match(first, /Test 1 of 2/)
    assert.match(first, /Accountant exam/)
    assert.match(first, /Strong/)
    assert.match(first, /Score\s*80%/)
    assert.match(first, /Pass mark\s*50%/)
    assert.match(first, /Result\s*Passed/)
    assert.match(first, /Marked\s*22 Dec 2026/)

    const second = textOf(rows[1])
    assert.match(second, /Test 2 of 2/)
    assert.match(second, /Aptitude paper/)
    assert.match(second, /Borderline/)
    assert.match(second, /Score\s*45%/)
    assert.match(second, /Result\s*Not passed/)
    assert.match(second, /Marked\s*24 Dec 2026/)

    assert.equal(reportCalls(m).length, 1, 'one read of the report')
  })

  it('says the band in words as well as in colour, for every band, and draws a paper nobody has marked as "Not marked yet" with a dash, never 0% and never "Not passed"', async () => {
    const m = await mountBlock({
      report: reportOf({ assessment: { rounds_total: 3, complete: false, rounds: [ROUND_ONE, { ...ROUND_TWO, band: 'below' }, ROUND_UNMARKED] } }),
    })
    await ready(m)

    const chips = m.k.all('[data-band]')
    assert.deepEqual(chips.map((chip) => chip.getAttribute('data-band')), ['strong', 'below', 'pending'])
    assert.deepEqual(chips.map((chip) => textOf(chip)), ['Strong', 'Below the bar', 'Not marked yet'], 'the word is inside the chip: nothing is carried by the colour alone')
    for (const chip of chips) assert.ok(chip.querySelector('svg[aria-hidden="true"]'), 'a status icon beside the word')

    const unmarked = textOf(rounds(m)[2])
    assert.match(unmarked, /Score\s*—/, 'a dash, not a zero')
    assert.doesNotMatch(unmarked, /Score\s*0%/)
    assert.match(unmarked, /Result\s*Waiting for marks/)
    assert.doesNotMatch(unmarked, /Not passed/)
    assert.match(unmarked, /2 answers still need marking/)
  })

  it('draws the competencies of a test against the level the role requires, with the bars the Screening tab has always had', async () => {
    const m = await mountBlock()
    await ready(m)

    const bars = m.k.all('[data-testid="competency-row"]')
    assert.equal(bars.length, 2, 'two competencies, on the first test only')
    assert.ok(rounds(m)[0].contains(bars[0]) && rounds(m)[0].contains(bars[1]))
    assert.match(textOf(bars[0]), /General Ledger/)
    assert.match(textOf(bars[0]), /Mandatory/)
    assert.match(textOf(bars[1]), /Financial Reporting/)
    assert.equal(bars[0].querySelector('[role="meter"]')?.getAttribute('aria-valuenow'), '4')
    assert.equal(rounds(m)[1].querySelectorAll('[data-testid="competency-row"]').length, 0, 'a test with no competency draws none')
  })

  it('says so when no test has been sent, and when the role has none at all', async () => {
    const none = await mountBlock({ report: reportOf({ assessment: { rounds_total: 1, complete: false, rounds: [] } }) })
    await ready(none)
    assert.match(text(none), /No test has been sent to this candidate yet\./)
    assert.equal(rounds(none).length, 0)
    await cleanup()

    const noPlan = await mountBlock({ report: reportOf({ assessment: { rounds_total: 0, complete: false, rounds: [] } }) })
    await ready(noPlan)
    assert.match(text(noPlan), /No test is set up for this role yet\./)
  })

  it('keeps today\'s block under the new section, unchanged', async () => {
    const m = await mountBlock()
    await ready(m)

    assert.match(text(m), /No assessment has been sent yet/)
    assert.ok(button(m, 'Invite to assessment'), 'the invitation of the block it always was')
    const report = m.k.one('[data-testid="candidate-report"]')!
    const legacy = m.k.all('p').find((node) => /No assessment has been sent yet/.test(textOf(node)))!
    assert.ok(report.compareDocumentPosition(legacy) & 4, 'the report comes first in the page')
  })
})

// ── the decision ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the shortlist decision', () => {
  it('offers the three choices in the contract\'s words, each with the one sentence that says what it does (and what it does not)', async () => {
    const m = await mountBlock()
    await ready(m)

    assert.equal(m.k.all('input[type="radio"]').length, 3)
    for (const label of ['Move to interview', 'Hold', 'Do not move forward']) assert.ok(radio(m, label), label)
    assert.match(textOf(radio(m, 'Move to interview')!.closest('label')), /Moves the candidate to Interview Scheduled if they are in Assessment\./)
    assert.match(textOf(radio(m, 'Do not move forward')!.closest('label')), /This does not reject the candidate\./)
    assert.equal(textOf(m.k.one('[data-testid="current-decision"]')), 'No decision yet')
    assert.doesNotMatch(text(m), /!/, 'no exclamation mark anywhere in the new section')
  })

  it('says a decision is wanted, and why, while there is none and a test was not passed', async () => {
    const m = await mountBlock()
    await ready(m)

    assert.match(textOf(m.k.one('[data-testid="needs-decision"]')), /A decision is needed\. Aptitude paper is below the pass mark\./)
  })

  it('saves only a choice that is new: Save is off until one is made, then sends the decision and the reason, and tells the person what the server said', async () => {
    const m = await mountBlock()
    await ready(m)

    const save = () => button(m, 'Save decision')!
    assert.equal((save() as HTMLButtonElement).disabled, true, 'nothing chosen: nothing to save')
    assert.equal(button(m, 'Clear decision'), null, 'there is no decision to clear')

    await m.k.click(radio(m, 'Hold')!)
    assert.equal((save() as HTMLButtonElement).disabled, false)
    await typeInto(m.k, m.k.one('textarea')!, 'Wait for the second test')
    await m.k.click(save())
    await waitFor(m.k, () => decisionCalls(m).length === 1, 'the decision sent')

    const sent = decisionCalls(m)[0]
    assert.equal(sent.body?.decision, 'hold')
    assert.equal(sent.body?.reason, 'Wait for the second test')
    assert.ok(typeof sent.body?.token === 'string' && sent.body.token !== '', 'the caller comes from the token, as every Talent call')
    await waitFor(m.k, () => text(m).includes('Hold was recorded. Their stage was not changed.'), 'the server\'s sentence')
    await waitFor(m.k, () => reportCalls(m).length === 2, 'the report read again, so the figures are the stored ones')
    assert.equal(m.staged.stageChanged, 0, 'the stage did not move: nobody is told it did')
  })

  it('tells the screen that lists the candidate when a decision moved them, and says it', async () => {
    const m = await mountBlock({
      decide: () => ({ status: 200, body: { status: 1, message: 'Move to interview was recorded and the candidate moved to Interview Scheduled.', data: { verdict: { ...PENDING_VERDICT, value: 'advance', label: 'Move to interview' }, changed: true, moved: true, stage: 'Interview Scheduled' } } }),
    })
    await ready(m)

    await m.k.click(radio(m, 'Move to interview')!)
    await m.k.click(button(m, 'Save decision')!)
    await waitFor(m.k, () => m.staged.stageChanged === 1, 'the screen told once')

    assert.equal(decisionCalls(m)[0].body?.decision, 'advance')
    assert.match(text(m), /Move to interview was recorded and the candidate moved to Interview Scheduled\./)
  })

  it('draws a saved decision with who and when and the reason, offers Clear for it, and clearing sends a null decision', async () => {
    const m = await mountBlock({
      report: reportOf({ verdict: { value: 'decline', label: 'Do not move forward', reason: 'Not a fit for this role', source: 'person', by: 'Hari Tester', at: '2026-12-24 11:00:00', needs_decision: false, why: [] } }),
    })
    await ready(m)

    assert.equal(textOf(m.k.one('[data-testid="current-decision"]')), 'Do not move forward')
    assert.match(text(m), /Decided by Hari Tester on 24 Dec 2026/)
    assert.match(text(m), /Reason: Not a fit for this role/)
    assert.equal(m.k.one('[data-testid="needs-decision"]'), null, 'a person has decided: nothing is wanted')
    assert.equal(radio(m, 'Do not move forward')!.checked, true, 'the saved choice is the chosen one')
    assert.equal((button(m, 'Save decision') as HTMLButtonElement).disabled, true, 'nothing new to save')

    await m.k.click(button(m, 'Clear decision')!)
    await waitFor(m.k, () => decisionCalls(m).length === 1, 'the clear sent')
    assert.equal(decisionCalls(m)[0].body?.decision, null)
    assert.equal(decisionCalls(m)[0].body?.reason, null)
  })

  it('says the server\'s own sentence when the decision is refused, keeps what the person typed, and changes nothing else', async () => {
    const m = await mountBlock({
      decide: () => ({ status: 409, body: { status: 0, message: 'This needs a database update that has not been applied yet.', data: null } }),
    })
    await ready(m)

    await m.k.click(radio(m, 'Hold')!)
    await typeInto(m.k, m.k.one('textarea')!, 'A reason I typed')
    await m.k.click(button(m, 'Save decision')!)
    await waitFor(m.k, () => m.k.all('[role="alert"]').some((node) => /database update/.test(textOf(node))), 'the refusal said')

    assert.equal((m.k.one('textarea') as HTMLTextAreaElement).value, 'A reason I typed')
    assert.equal(radio(m, 'Hold')!.checked, true)
    assert.equal(m.staged.stageChanged, 0)
    assert.equal(reportCalls(m).length, 1, 'no second read: nothing was saved')
  })

  it('counts the characters of the reason against the 500 the server keeps', async () => {
    const m = await mountBlock()
    await ready(m)

    assert.equal((m.k.one('textarea') as HTMLTextAreaElement).maxLength, 500)
    await typeInto(m.k, m.k.one('textarea')!, 'twelve chars')
    assert.match(text(m), /12 of 500 characters\./)
  })

  it('draws the rounds and no decision card on a server that has no decision columns yet (the report says verdict null)', async () => {
    const m = await mountBlock({ report: reportOf({ verdict: null }) })
    await ready(m)

    assert.equal(rounds(m).length, 2)
    assert.equal(m.k.all('input[type="radio"]').length, 0)
    assert.doesNotMatch(text(m), /Shortlist decision/)
  })
})

// ── when the server has nothing to give ───────────────────────────────────────────────────────────────────────────────────────

describe('a server that has no report to give', () => {
  for (const [status, why] of [[404, 'an older server has no such route'], [409, 'this host is not ready'], [403, 'this person is refused (only the administrator, HR and a recruiter are let in)']] as const) {
    it(`draws nothing new and leaves today's block alone when it answers ${status}: ${why}`, async () => {
      const m = await mountBlock({ reportStatus: status })
      await waitFor(m.k, () => reportCalls(m).length === 1 && text(m).includes('No assessment has been sent yet'), 'the block that was always there')
      await m.k.tick(30)

      assert.equal(m.k.one('[data-testid="candidate-report"]'), null)
      assert.doesNotMatch(text(m), /Hiring rounds/)
      assert.doesNotMatch(text(m), /Shortlist decision/)
      assert.equal(m.k.all('[role="alert"]').length, 0, 'no error: nothing went wrong')
      assert.ok(button(m, 'Invite to assessment'), 'the invitation is still there')
    })
  }

  it('says any other failure in its own card, with Try again, and the block below is not affected', async () => {
    let failing = true
    const m = await mountBlock({ reportReply: () => (failing ? { status: 500, body: { status: 0, message: 'Server error' } } : { status: 200, body: { status: 1, data: reportOf() } }) })
    await waitFor(m.k, () => m.k.all('[role="alert"]').some((node) => /could not be loaded/.test(textOf(node))), 'the failure said')

    assert.match(text(m), /The test results could not be loaded\./)
    assert.match(text(m), /No assessment has been sent yet/, 'the block under it carries on')
    assert.equal(rounds(m).length, 0)

    failing = false
    await m.k.click(button(m, 'Try again')!)
    await ready(m)
    assert.equal(rounds(m).length, 2)
    assert.equal(reportCalls(m).length, 2)
  })
})

// ── print ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Print', () => {
  it('puts one print copy into the page for the moment of printing, asks the browser to print it, and takes it out again; no contact details and no pay on it', async () => {
    const m = await mountBlock({ report: reportOf({ assessment: { rounds_total: 2, complete: true, rounds: [ROUND_ONE, ROUND_TWO] }, verdict: { value: 'hold', label: 'Hold', reason: 'Wait for a second opinion', source: 'person', by: 'Hari Tester', at: '2026-12-24 11:00:00', needs_decision: false, why: [] } }) })
    await ready(m)
    assert.equal(m.k.all('[data-print-root]').length, 0, 'nothing is printable until somebody asks')

    let printed = 0
    let copyInThePage: HTMLElement | null = null
    ;(m.k.w as unknown as { print: () => void }).print = () => {
      printed += 1
      copyInThePage = m.k.one('[data-print-root]')
    }

    await m.k.click(button(m, 'Print the candidate report')!)
    await waitFor(m.k, () => printed === 1, 'the browser asked to print')

    assert.ok(copyInThePage, 'the copy was in the page when the browser was asked')
    const copy = copyInThePage as HTMLElement
    assert.ok(copy.parentElement === m.k.w.document.body, 'a direct child of the page, so the one print rule can hide everything else')
    const words = copy.textContent ?? ''
    for (const expected of ['Candidate report', 'Meera K Shah', 'Accountant', 'Test 1 of 2', 'Accountant exam', 'Strong', 'Passed', 'Test 2 of 2', 'Aptitude paper', 'Borderline', 'Not passed',
      'General Ledger', 'Level reached', 'Shortlist decision', 'Hold', 'Wait for a second opinion', 'Interview 1', 'Esha Rao']) {
      assert.ok(words.includes(expected), `the print copy says "${expected}"`)
    }
    for (const never of ['meera@example.invalid', '9990001234', '450000', 'resume.pdf']) assert.ok(!words.includes(never), `the print copy never carries ${never}`)

    const style = copy.querySelector('style')?.textContent ?? ''
    assert.match(style, /@media print/)
    assert.match(style, /body > \*:not\(\[data-print-root\]\) \{ display: none !important; \}/, 'one rule hides everything that is not the copy')
    assert.match(style, /@media screen \{ \[data-print-root\] \{ display: none; \} \}/, 'and on the screen the copy is never seen')

    await m.k.act(async () => { m.k.w.dispatchEvent(new m.k.w.Event('afterprint')) })
    await m.k.tick(10)
    assert.equal(m.k.all('[data-print-root]').length, 0, 'the copy is gone once the browser is done')
    assert.equal(printed, 1, 'printed once')
  })

  it('names every test and the decision on the copy even when no test was sent', async () => {
    const m = await mountBlock({ report: reportOf({ assessment: { rounds_total: 1, complete: false, rounds: [] }, interviews: [] }) })
    await ready(m)
    let copy = ''
    ;(m.k.w as unknown as { print: () => void }).print = () => { copy = m.k.one('[data-print-root]')?.textContent ?? '' }

    await m.k.click(button(m, 'Print the candidate report')!)
    await waitFor(m.k, () => copy !== '', 'the browser asked to print')

    assert.match(copy, /No test has been sent to this candidate yet\./)
    assert.match(copy, /No decision yet/)
    assert.doesNotMatch(copy, /Interviews/)
  })
})

// ── the drawer ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the Candidates drawer', () => {
  async function mountPanel(initialTab?: 'assessments') {
    const delegate = (call: Call): Reply | null => {
      if (call.path.endsWith(`/talent/applications/${APPLICATION}/report`)) return { status: 200, body: { status: 1, data: reportOf() } }
      if (call.path.endsWith(`/talent/applications/${APPLICATION}/assessment`)) return { status: 200, body: { status: 1, data: null } }
      if (call.method === 'POST' && call.path.endsWith(`/talent/applications/${APPLICATION}/shortlist`)) {
        return { status: 200, body: { status: 1, message: 'Moved.', data: { verdict: { ...PENDING_VERDICT, value: 'advance', label: 'Move to interview' }, changed: true, moved: true, stage: 'Interview Scheduled' } } }
      }
      return null
    }
    const t = await harness({ pathname: '/module/talent-management/recruitment', delegate })
    const { CandidateDetailPanel } = require('../../components/domain/talent/recruitment/candidate-detail-panel') as typeof import('../../components/domain/talent/recruitment/candidate-detail-panel')
    const candidate = {
      id: String(APPLICATION), name: 'Meera K Shah', role: 'Accountant', jobOpening: 'Accountant', stage: 'Assessment', appliedOn: '10 Dec 2026', lastUpdated: '24 Dec 2026', email: 'meera@example.invalid',
      phone: '9990001234', location: 'Pune', experience: '4 years', expectedCtc: '—', source: 'Careers page', recruiter: 'Rita', recruiterId: '1', recruiterInitials: 'R', tags: [], resume: '', starred: false, consentStatus: 'not_recorded',
    }
    let saved = 0
    await t.mount(t.k.h(CandidateDetailPanel, { candidate, initialTab, onClose: () => {}, onSaved: () => { saved += 1 } }))
    await t.k.tick(60)

    return { ...t, saved: () => saved }
  }

  const bodyText = (m: Awaited<ReturnType<typeof mountPanel>>) => textOf(m.k.w.document.body)

  it('opens on the first tab as it always did, and on the Screening tab, where the report is, when asked to ("Report")', async () => {
    const plain = await mountPanel()
    assert.doesNotMatch(bodyText(plain), /Hiring rounds/, 'the Timeline tab is open')
    assert.equal(plain.k.all('[data-testid="candidate-report"]').length, 0)
    await cleanup()

    const asked = await mountPanel('assessments')
    await waitFor(asked.k, () => asked.k.all('[data-testid="candidate-report"]').length > 0 && bodyText(asked).includes('Hiring rounds'), 'the report in the drawer')
    assert.ok(bodyText(asked).includes('Test 1 of 2'))
  })

  it('shows the report for a candidate who has no AI screening result, which used to show only "No screening result found"', async () => {
    const m = await mountPanel('assessments')
    await waitFor(m.k, () => bodyText(m).includes('Hiring rounds'), 'the report')

    // the screening read is answered "no such route" by this fake back end: the drawer says that instead of the AI's reading, and still draws the report
    assert.match(bodyText(m), /No such route|No screening result found/)
    assert.doesNotMatch(bodyText(m), /Key Strengths|Skill Gaps/)
    assert.match(bodyText(m), /Shortlist decision/)
    assert.match(bodyText(m), /No assessment has been sent yet/)
  })

  it('asks the list to read the candidate again when a decision moved them', async () => {
    const m = await mountPanel('assessments')
    await waitFor(m.k, () => bodyText(m).includes('Shortlist decision'), 'the decision card')

    const choice = m.k.all('input[type="radio"]').find((input) => textOf(input.closest('label')).startsWith('Move to interview'))
    assert.ok(choice, 'the choice')
    await m.k.click(choice)
    await m.k.click(m.k.all('button').find((node) => textOf(node) === 'Save decision')!)
    await waitFor(m.k, () => m.saved() === 1, 'the list told to read again')
    assert.equal(m.saved(), 1)
  })
})
