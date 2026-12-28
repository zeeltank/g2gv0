/**
 * RECRUITMENT > CANDIDATE ASSESSMENTS > RANKING (Talent interviewer programme, wave 4, slice S7a front end, 28 Dec 2026): the screen, the comparison dialog and the file.
 *
 * The real screen (`AssessmentRanking`, the real `AssessmentCompareDialog`, the real service calls and the real API client) in a fake browser with only `fetch` replaced. The fake back end answers
 * with the EXACT JSON the two routes sent in the S7a builder's own test (lib/talent/assessment-ranking-kit.ts: three candidates, Anna and Bella tied at rank 1 with 93.33, Dev not ranked because a test
 * is still to do), and with copies of it changed in one place when a case needs another shape. What goes out on the wire is read from the calls themselves.
 *
 * Pinned:
 *   - the "Ranking" view is the third pill, between Results and Exam templates, asks nothing until it is opened, and choosing a posting asks GET talent/assessment/ranking?job_id=<id> once;
 *   - a row: the rank (and "tied"; a dash with the screen-reader text "Not ranked" when the server gave none), the composite in words ("93.3%", "84.5%", "62% so far", "No result yet"), each test
 *     (the percent with a band mark that is WORDS, or "Not sent yet" / "Waiting for marks" / "Not started"), "Complete" or "Missing: ...", and the decision;
 *   - pressing a composite shows the server's own formula under the table; ticking two to five enables Compare, and fewer or more says why in text beside the button;
 *   - Compare asks GET talent/assessment/compare?ids=... with the ticked ids in table order, and the dialog draws the composite, the rank "of N", each test, each competency ("Level 3 (1 below 4)",
 *     "Not measured") and the interviews as COUNTS only, and gives focus back to the button that opened it;
 *   - Export CSV: the file name ranking-<posting>-<date>.csv, the columns, no e-mail, mobile or salary, a name that starts with = + - or @ is made safe, an empty cell (never 0) for a missing figure;
 *   - each block fails on its own (the postings list, the ranking, the comparison): the server's own sentence and Try again; a 403 refusal says it once and has no Try again; a 404 (the older
 *     server) says the ranking is not available; the "showing the first N" note;
 *   - an answer for a posting that was left is never drawn under the posting chosen later; nothing here says "score", "reject" or "!".
 *
 * Everything comes in through `require`, like lib/talent/candidate-report.test.tsx (one copy of the auth context and the query library with the harness).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { absent, cleanup, harness, waitFor } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'
import { textOf } from '../fields/dom-helpers'
import type { AssessmentComparisonApi, AssessmentRankingApi, RankingRowApi } from '../../types/recruitment'
import { COMPARE_JSON, EMPTY_JSON, ERRORS_JSON, RANKING_JSON } from './assessment-ranking-kit'

const restores: Array<() => void> = []

afterEach(async () => {
  mock.timers.reset()
  mock.restoreAll()
  for (const restore of restores.splice(0)) restore()
  await cleanup()
})

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const ranking = (): AssessmentRankingApi => clone(RANKING_JSON.data) as unknown as AssessmentRankingApi
const comparison = (): AssessmentComparisonApi => clone(COMPARE_JSON.data) as unknown as AssessmentComparisonApi

const POSTINGS = [
  { id: 1, title: 'Accountant', department_name: 'Finance' },
  { id: 3, title: 'Quiet posting', department_name: null },
  { id: 4, title: 'Librarian', department_name: 'Library' },
]

const ok = (data: unknown): Reply => ({ status: 200, body: { status: 1, data } })
const fail = (status: number, message: string): Reply => ({ status, body: { status: 0, message, data: null } })
const REFUSED = fail(403, 'You do not have permission to perform this action.')

/** Another posting's answer, so a test can tell which posting's table is on the page. */
function librarian(): AssessmentRankingApi {
  const data = ranking()
  data.job = { id: 4, title: 'Librarian', jobrole_id: 102 }
  data.tests = [data.tests[0]]
  data.rows = [{ ...data.rows[0], application_id: 40, candidate: 'Lata Librarian', rank: 1, tied: false, rounds: [data.rows[0].rounds[0]] }]
  data.summary = { candidates: 1, ranked: 1, not_ranked: 0 }
  data.total = 1

  return data
}

interface World {
  postings?: (call: Call) => Reply
  ranking?: (call: Call) => Reply
  compare?: (call: Call) => Reply
}

/** What the real routes do with a job id and with a list of ids (their refusals are the sentences of the S7a report). */
function defaultRanking(call: Call): Reply {
  const job = call.query.get('job_id')
  if (job === '1') return { status: 200, body: RANKING_JSON }
  if (job === '3') return { status: 200, body: EMPTY_JSON }
  if (job === '4') return ok(librarian())

  return fail(404, 'Job posting not found.')
}

function defaultCompare(call: Call): Reply {
  const ids = (call.query.get('ids') ?? '').split(',').map((id) => id.trim())
  if (ids.length < 2 || ids.length > 5 || new Set(ids).size !== ids.length) return { status: 422, body: ERRORS_JSON['one id'][1] }

  const data = comparison()
  const wanted = ids.map(Number)
  if (wanted.some((id) => !data.candidates.some((candidate) => candidate.application_id === id))) return { status: 404, body: ERRORS_JSON['missing id'][1] }

  data.candidates = data.candidates.filter((candidate) => wanted.includes(candidate.application_id))

  return ok(data)
}

function delegateOf(world: World) {
  return (call: Call): Reply | null => {
    if (call.method !== 'GET') return null
    if (call.path.endsWith('/job-postings')) return world.postings ? world.postings(call) : ok(POSTINGS)
    if (call.path.endsWith('/talent/assessment/ranking')) return (world.ranking ?? defaultRanking)(call)
    if (call.path.endsWith('/talent/assessment/compare')) return (world.compare ?? defaultCompare)(call)

    return null
  }
}

async function mountRanking(world: World = {}) {
  const t = await harness({ pathname: '/module/talent-management/recruitment', delegate: delegateOf(world) })
  const { AssessmentRanking } = require('../../components/domain/talent/recruitment/assessment-ranking') as typeof import('../../components/domain/talent/recruitment/assessment-ranking')

  await t.mount(t.k.h(AssessmentRanking, null))
  await t.k.tick(60)

  return screenOf(t)
}

type Harness = Awaited<ReturnType<typeof harness>>

/** What a person does on the open screen, in their words. */
function screenOf(t: Harness) {
  const page = () => textOf(t.k.w.document.body)
  const buttonNamed = (name: string | RegExp) =>
    t.k.all('button').find((node) => (name instanceof RegExp ? name.test(textOf(node)) || name.test(node.getAttribute('aria-label') ?? '') : textOf(node) === name || node.getAttribute('aria-label') === name)) as HTMLButtonElement | undefined
  const picker = () => t.k.all('button').find((node) => node.getAttribute('role') === 'combobox' && node.getAttribute('aria-label') === 'Job posting') as HTMLButtonElement
  const rankingCalls = () => t.server.calls('GET', '/talent/assessment/ranking')
  const compareCalls = () => t.server.calls('GET', '/talent/assessment/compare')
  const rows = () => t.k.all('tbody tr').filter((row) => row.closest('[role="dialog"]') === null)
  const cells = (row: Element) => Array.from(row.querySelectorAll('td')) as HTMLElement[]
  const rowOf = (name: string) => {
    const row = rows().find((candidate) => textOf(candidate).includes(name))
    assert.ok(row, `a row for ${name}: ${rows().map((candidate) => textOf(candidate).slice(0, 40)).join(' | ')}`)

    return row
  }
  const box = (name: string) => t.k.one(`input[aria-label="Select ${name} to compare"]`) as HTMLInputElement
  const alerts = () => t.k.all('[role="alert"]').map((node) => textOf(node))

  /** Opens the picker and chooses the posting whose label starts with `label`. */
  const choose = async (label: string, wait = 80) => {
    await t.k.click(picker())
    await t.k.tick(20)
    const option = t.k.all('[role="option"]').find((node) => textOf(node).startsWith(label))
    assert.ok(option, `the posting ${label} is offered: ${t.k.all('[role="option"]').map((node) => textOf(node)).join(' | ')}`)
    // the app's Select picks on the pointer going down, not on the click
    await t.k.act(async () => {
      option.dispatchEvent(new t.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
    })
    await t.k.tick(wait + 150) // the closed list stays in the page for 150 ms (its exit animation)
  }
  const tick = async (name: string) => {
    await t.k.click(box(name))
    await t.k.tick(10)
  }

  return { ...t, page, buttonNamed, picker, rankingCalls, compareCalls, rows, cells, rowOf, box, alerts, choose, tick }
}

type Screen = Awaited<ReturnType<typeof mountRanking>>

/** The dialog's table as a map: the row's heading (its first line) to the texts of its cells. */
function dialogRows(m: Screen) {
  const dialog = m.k.one('[role="dialog"]')
  assert.ok(dialog, 'the comparison is open')
  const map = new Map<string, string[]>()
  for (const row of Array.from(dialog.querySelectorAll('tbody tr'))) {
    const data = Array.from(row.querySelectorAll('td')).map((node) => textOf(node))
    if (data.length === 0) continue
    const heading = row.querySelector('th')
    map.set(heading?.querySelector('span')?.textContent?.trim() ?? textOf(heading), data)
  }

  return { dialog, map }
}

// ── the view inside Candidate assessments ─────────────────────────────────────────────────────────────────────────────────────

describe('the Ranking view of Candidate assessments', () => {
  const BLUEPRINT = {
    id: 9, department_id: null, jobrole_id: 101, jobrole: 'Accountant', department_name: 'Finance', title: 'Hiring exam', test_types: ['aptitude'], question_count: 10, total_marks: 100,
    qualification_marks: 40, time_limit_minutes: 45, is_active: true,
  }

  async function mountParent() {
    const t = await harness({ pathname: '/module/talent-management/recruitment', delegate: delegateOf({}) })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
    mock.method(recruitmentService, 'getCandidateAssessments', (async () => ({
      status: 1, data: [], summary: { total: 0, invited: 0, started: 0, submitted: 0, graded: 0, passed: 0, failed: 0, avg_percent: null }, jobs: [], statuses: [],
    })) as never)
    mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({ status: 1, data: [BLUEPRINT], test_types: { aptitude: 'Aptitude' } })) as never)
    mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: [] })) as never)
    mock.method(recruitmentService, 'getAssessment', (async () => null) as never)
    mock.method(recruitmentService, 'getAssessmentJobRoles', (async () => ({ status: 1, data: [], total: 0 })) as never)
    const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')

    await t.mount(t.k.h(CmCandidateAssessments, null))
    await waitFor(t.k, () => textOf(t.k.w.document.body).includes('Candidate assessments'), 'the screen', 200)
    await t.k.tick(200)

    return screenOf(t)
  }

  const pills = (m: Screen) => m.k.all('[aria-label="Candidate assessment views"] button')

  it('has "Ranking" as the third view, between Results and Exam templates, and Results is the one open', async () => {
    const m = await mountParent()

    assert.deepEqual(pills(m).map((pill) => textOf(pill).replace(/\s*\d+$/, '')), ['Results', 'Ranking', 'Exam templates'])
    assert.deepEqual(pills(m).map((pill) => pill.getAttribute('aria-pressed')), ['true', 'false', 'false'])
    assert.equal(textOf(pills(m)[1]), 'Ranking', 'no count is drawn on it')
  })

  it('asks nothing until it is opened, then asks the postings once and the ranking not at all until a posting is chosen', async () => {
    const m = await mountParent()
    assert.equal(m.server.calls('GET', '/job-postings').length, 0)
    assert.equal(m.rankingCalls().length, 0)

    await m.k.click(pills(m)[1])
    await m.k.tick(80)

    assert.deepEqual(pills(m).map((pill) => pill.getAttribute('aria-pressed')), ['false', 'true', 'false'])
    assert.equal(m.server.calls('GET', '/job-postings').length, 1)
    assert.equal(m.rankingCalls().length, 0, 'no posting is chosen yet')
    assert.match(m.page(), /Choose a job posting to see its ranking\./)
    assert.match(m.page(), /Interviewers never see the composite or the rank\./)
  })

  it('asks GET talent/assessment/ranking?job_id=<id> ONCE when a posting is chosen, and draws that posting\'s table', async () => {
    const m = await mountParent()
    await m.k.click(pills(m)[1])
    await m.k.tick(80)

    await m.choose('Accountant')
    await m.k.tick(120)

    assert.equal(m.rankingCalls().length, 1, 'one ask, however long the page waits')
    assert.equal(m.rankingCalls()[0].method, 'GET')
    assert.equal(m.rankingCalls()[0].query.get('job_id'), '1')
    assert.equal(m.rankingCalls()[0].query.get('sub_institute_id'), '6', 'the person\'s own organisation')
    assert.equal(m.rows().length, 3)
    assert.match(m.page(), /Anna Aardvark/)
  })

  it('goes back to Results and to Exam templates with the other two pills, which keep their own views', async () => {
    const m = await mountParent()
    await m.k.click(pills(m)[1])
    await m.k.tick(80)
    await m.k.click(pills(m)[0])
    await m.k.tick(80)

    assert.deepEqual(pills(m).map((pill) => pill.getAttribute('aria-pressed')), ['true', 'false', 'false'])
    assert.doesNotMatch(m.page(), /Choose a job posting to see its ranking\./)

    await m.k.click(pills(m)[2])
    await m.k.tick(80)
    assert.deepEqual(pills(m).map((pill) => pill.getAttribute('aria-pressed')), ['false', 'false', 'true'])
  })
})

// ── the posting ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('choosing a posting', () => {
  it('lists the postings by title with their department, and says "Choose a job posting" until one is chosen, with Compare and Export off', async () => {
    const m = await mountRanking()

    assert.equal(textOf(m.picker()), 'Choose a job posting')
    assert.equal(m.rankingCalls().length, 0)
    assert.match(m.page(), /Choose a job posting to see its ranking\./)
    assert.equal(m.buttonNamed('Compare')?.disabled, true)
    assert.equal(m.buttonNamed('Export CSV')?.disabled, true)

    await m.k.click(m.picker())
    await m.k.tick(20)
    assert.deepEqual(m.k.all('[role="option"]').map((node) => textOf(node)), ['Accountant · Finance', 'Librarian · Library', 'Quiet posting'])
  })

  // FOUND IN THE BROWSER RUN of 28 Dec 2026: two postings with one title read the same in the picker, and the first one chosen was the one nobody had applied to
  it('tells two postings with one title apart in the picker, by their place and status', async () => {
    const twice = [
      { id: 1, title: 'Accountant', department_name: 'Finance', location: 'Pune', status: 'Active' },
      { id: 2, title: 'Accountant', department_name: 'Finance', location: 'Surat', status: 'Closed' },
      { id: 4, title: 'Librarian', department_name: 'Library', location: 'Pune', status: 'Active' },
    ]
    const m = await mountRanking({ postings: () => ok(twice) })

    await m.k.click(m.picker())
    await m.k.tick(20)
    assert.deepEqual(m.k.all('[role="option"]').map((node) => textOf(node)), ['Accountant · Finance · Pune · Active', 'Accountant · Finance · Surat · Closed', 'Librarian · Library'])
  })

  it('asks the ranking of the chosen posting once, with its number, and says how many are ranked', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')

    assert.equal(m.rankingCalls().length, 1)
    assert.equal(m.rankingCalls()[0].query.get('job_id'), '1')
    assert.match(m.page(), /Accountant: 2 ranked of 3 candidates/)
  })

  it('shows a posting\'s own table and never an answer that was for the posting left behind', async () => {
    const m = await mountRanking()
    const release = m.server.hold((call) => call.path.endsWith('/talent/assessment/ranking') && call.query.get('job_id') === '1')

    await m.choose('Accountant', 20)
    assert.equal(m.page().includes('Anna Aardvark'), false, 'its answer has not come')
    await m.choose('Librarian', 80)
    assert.match(m.page(), /Lata Librarian/)

    release()
    await m.k.tick(80)

    assert.match(m.page(), /Lata Librarian/, 'the chosen posting is still the one on the page')
    assert.equal(m.page().includes('Anna Aardvark'), false, 'the late answer for the first posting was thrown away')
    assert.equal(m.rows().length, 1)
  })
})

// ── the table ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the table of the exact answer of the server', () => {
  async function opened(world: World = {}) {
    const m = await mountRanking(world)
    await m.choose('Accountant')

    return m
  }

  it('has a column for the tick, the rank, the candidate, the composite, each test of the plan, Complete and the decision, with a caption and column headers for a screen reader', async () => {
    const m = await opened()
    const heads = m.k.all('thead th')

    assert.deepEqual(heads.map((th) => textOf(th)), ['Compare', 'Rank', 'Candidate', 'Composite', 'Aptitude Test 1', 'Reasoning Test 2', 'Complete', 'Decision'])
    assert.ok(heads.every((th) => th.getAttribute('scope') === 'col'))
    assert.equal(m.k.one('caption')?.textContent, 'Candidates of Accountant ranked by the composite of their tests')
    assert.deepEqual(m.rows().map((row) => textOf(m.cells(row)[2])), ['Anna Aardvark Assessment', 'Bella Bishop Assessment', 'Dev Dutta Assessment'], 'the name and the stage, in the server\'s order')
  })

  it('shows the rank of a tie as the number and "tied", both candidates sharing it', async () => {
    const m = await opened()

    for (const name of ['Anna Aardvark', 'Bella Bishop']) {
      const cell = m.cells(m.rowOf(name))[1]
      assert.match(cell.textContent ?? '', /^1\s*tied$/, name)
    }
  })

  it('shows an unranked candidate with a dash and the screen-reader text "Not ranked", and no number', async () => {
    const m = await opened()
    const cell = m.cells(m.rowOf('Dev Dutta'))[1]

    assert.equal(cell.querySelector('[aria-hidden="true"]')?.textContent, '—')
    assert.equal(cell.querySelector('.sr-only')?.textContent, 'Not ranked')
    assert.doesNotMatch(cell.textContent ?? '', /\d/)
  })

  it('writes the composite in words: "93.3%" for a complete candidate, "95% so far" for one with a test still to do', async () => {
    const m = await opened()

    assert.equal(textOf(m.cells(m.rowOf('Anna Aardvark'))[3]), '93.3%')
    assert.equal(textOf(m.cells(m.rowOf('Bella Bishop'))[3]), '93.3%')
    assert.equal(textOf(m.cells(m.rowOf('Dev Dutta'))[3]), '95% so far')
  })

  it('writes "84.5%" for a composite of 84.5, "62% so far" for a partial 62, and "No result yet" (never 0) for none', async () => {
    const data = ranking()
    data.rows[0].composite.percent = 84.5
    data.rows[2].composite.percent = 62
    data.rows[1].composite.percent = null
    data.rows[1].composite.complete = false
    data.rows[1].rank = null
    data.rows[1].tied = false
    const m = await opened({ ranking: () => ok(data) })

    assert.equal(textOf(m.cells(m.rowOf('Anna Aardvark'))[3]), '84.5%')
    assert.equal(textOf(m.cells(m.rowOf('Dev Dutta'))[3]), '62% so far')
    assert.equal(textOf(m.cells(m.rowOf('Bella Bishop'))[3]), 'No result yet')
    assert.ok(!textOf(m.cells(m.rowOf('Bella Bishop'))[3]).includes('0'), 'no zero where the server sent no figure')
  })

  it('draws each decided test as its percent with a band mark that is WORDS and an icon, and the pass mark is not in the cell', async () => {
    const m = await opened()
    const cell = m.cells(m.rowOf('Anna Aardvark'))[4]

    assert.equal(textOf(cell), '80% Strong')
    const mark = cell.querySelector('[data-band]')
    assert.ok(mark, 'a band mark')
    assert.equal(mark.getAttribute('data-band'), 'strong')
    assert.equal(textOf(mark), 'Strong', 'the word is inside the mark: nothing is carried by the colour alone')
    assert.ok(mark.querySelector('svg[aria-hidden="true"]'), 'an icon of the status beside the word')
    assert.equal(textOf(m.cells(m.rowOf('Bella Bishop'))[5]), '90% Strong')
  })

  it('says every band in words, in the order of the cells: Strong, Meets the bar, Borderline, Below the bar', async () => {
    const data = ranking()
    // Anna: Aptitude strong, Reasoning meets the bar. Bella: Aptitude borderline, Reasoning below the bar. Dev: Aptitude strong, Reasoning still to do (no mark at all).
    data.rows[0].rounds[1] = { ...data.rows[0].rounds[1], band: 'meets', percent: 62, qualified: true }
    data.rows[1].rounds[0] = { ...data.rows[1].rounds[0], band: 'borderline', percent: 55, qualified: false }
    data.rows[1].rounds[1] = { ...data.rows[1].rounds[1], band: 'below', percent: 12, qualified: false }
    const m = await opened({ ranking: () => ok(data) })

    const marks = m.k.all('tbody [data-band]').map((node) => [node.getAttribute('data-band'), textOf(node)])
    assert.deepEqual(marks, [['strong', 'Strong'], ['meets', 'Meets the bar'], ['borderline', 'Borderline'], ['below', 'Below the bar'], ['strong', 'Strong']])
    assert.ok(m.k.all('tbody [data-band]').every((node) => node.querySelector('svg[aria-hidden="true"]')), 'every mark has its icon')
  })

  it('says "Not sent yet" for a test the candidate was never sent, with no band mark, and the reason under Complete', async () => {
    const data = ranking()
    data.rows[2].rounds = [data.rows[2].rounds[0]]
    data.rows[2].composite.missing = [{ round_no: 2, name: 'Reasoning', reason: 'not_sent' }]
    const m = await opened({ ranking: () => ok(data) })
    const row = m.rowOf('Dev Dutta')

    assert.equal(textOf(m.cells(row)[5]), 'Not sent yet')
    assert.equal(m.cells(row)[5].querySelectorAll('[data-band]').length, 0)
    assert.equal(textOf(m.cells(row)[6]), 'Missing: Reasoning (not sent yet)')
  })

  it('says "Waiting for marks" for a paper handed in and not yet marked, never its partial percent and never "Not passed"', async () => {
    const data = ranking()
    data.rows[2].rounds[1] = { ...data.rows[2].rounds[1], state: 'submitted', band: 'pending', qualified: null, percent: 40 }
    data.rows[2].composite.missing = [{ round_no: 2, name: 'Reasoning', reason: 'awaiting_marks' }]
    const m = await opened({ ranking: () => ok(data) })
    const row = m.rowOf('Dev Dutta')

    assert.equal(textOf(m.cells(row)[5]), 'Waiting for marks')
    assert.doesNotMatch(textOf(m.cells(row)[5]), /40|Not passed/)
    assert.equal(textOf(m.cells(row)[6]), 'Missing: Reasoning (waiting for marks)')
  })

  it('says where a test that was sent but not decided stands: the exact answer has Dev\'s second test sent and not started', async () => {
    const m = await opened()
    const row = m.rowOf('Dev Dutta')

    assert.equal(textOf(m.cells(row)[5]), 'Not started')
    assert.equal(textOf(m.cells(row)[6]), 'Missing: Reasoning (not finished)', 'the server\'s own reason code for it is in_progress')
  })

  it('says "Complete" with an icon for a complete candidate and "Missing: ..." in words for the others', async () => {
    const m = await opened()

    assert.equal(textOf(m.cells(m.rowOf('Anna Aardvark'))[6]), 'Complete')
    assert.ok(m.cells(m.rowOf('Anna Aardvark'))[6].querySelector('svg[aria-hidden="true"]'))
    assert.equal(textOf(m.cells(m.rowOf('Dev Dutta'))[6]), 'Missing: Reasoning (not finished)')
  })

  it('says the decision in the server\'s word, "No decision yet" for none, and a dash for a server that has no decision to give', async () => {
    const data = ranking()
    data.rows[2].verdict = null
    const m = await opened({ ranking: () => ok(data) })

    assert.equal(textOf(m.cells(m.rowOf('Anna Aardvark'))[7]), 'No decision yet')
    assert.equal(textOf(m.cells(m.rowOf('Bella Bishop'))[7]), 'Hold')
    assert.equal(textOf(m.cells(m.rowOf('Dev Dutta'))[7]), '—')
  })

  it('numbers a tie and the next place the way the server did (1, 1, 3) and leaves the unranked one a dash', async () => {
    const data = ranking()
    data.rows = [
      data.rows[0],
      data.rows[1],
      { ...data.rows[0], application_id: 7, candidate: 'Chitra Chopra', rank: 3, tied: false },
      data.rows[2],
    ]
    const m = await opened({ ranking: () => ok(data) })

    const words = (cell: Element) => Array.from(cell.querySelectorAll('span')).map((span) => span.textContent).join(' ')
    assert.deepEqual(m.rows().map((row) => words(m.cells(row)[1])), ['1 tied', '1 tied', '3', '— Not ranked'])
  })

  it('has no word "score", "reject" or "!" anywhere in what is drawn', async () => {
    const m = await opened()
    const words = textOf(m.k.w.document.body)

    assert.doesNotMatch(words, /\bscore/i)
    assert.doesNotMatch(words, /reject/i)
    assert.ok(!words.includes('!'))
  })
})

// ── the formula and Compare ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('pressing a composite', () => {
  async function opened() {
    const m = await mountRanking()
    await m.choose('Accountant')

    return m
  }

  const composite = (m: Screen, name: string) => m.cells(m.rowOf(name))[3].querySelector('button') as HTMLButtonElement
  const lines = (m: Screen) => m.k.all('[aria-live="polite"] p').map((node) => textOf(node))

  it('says how the composite is made in general, and why some candidates have no rank, until one is pressed', async () => {
    const m = await opened()

    assert.deepEqual(lines(m), [
      'The composite is each test\'s percent times its weight, added up and divided by the weights.',
      'A candidate with a test still to do is listed but not ranked.',
    ])
  })

  it('shows the SERVER\'S formula of that candidate under the table, and goes back to the general sentence when it is pressed again', async () => {
    const m = await opened()

    await m.k.click(composite(m, 'Anna Aardvark'))
    await m.k.tick(10)
    assert.equal(lines(m)[0], 'Anna Aardvark: (Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%')
    assert.equal(composite(m, 'Anna Aardvark').getAttribute('aria-pressed'), 'true')
    assert.equal(lines(m)[1], 'A candidate with a test still to do is listed but not ranked.', 'the note stays')

    await m.k.click(composite(m, 'Dev Dutta'))
    await m.k.tick(10)
    assert.equal(lines(m)[0], 'Dev Dutta: (Aptitude 95% x 1) / 1 = 95%', 'a partial candidate shows the sum over what was decided')
    assert.equal(composite(m, 'Anna Aardvark').getAttribute('aria-pressed'), 'false')

    await m.k.click(composite(m, 'Dev Dutta'))
    await m.k.tick(10)
    assert.match(lines(m)[0], /^The composite is each test's percent times its weight/)
  })

  it('is a real button with a name that says what it does and what it shows (keyboard and screen reader)', async () => {
    const m = await opened()

    assert.equal(composite(m, 'Anna Aardvark').getAttribute('aria-label'), 'Show how the composite of Anna Aardvark is made: 93.3%')
    assert.equal(composite(m, 'Dev Dutta').getAttribute('aria-label'), 'Show how the composite of Dev Dutta is made: 95% so far')
    assert.equal(composite(m, 'Anna Aardvark').getAttribute('type'), 'button')
  })
})

describe('ticking candidates to compare', () => {
  /** A posting with seven candidates, so six can be ticked. */
  function seven(): AssessmentRankingApi {
    const data = ranking()
    data.rows = Array.from({ length: 7 }, (_, index) => ({ ...data.rows[0], application_id: 100 + index, candidate: `Candidate ${index + 1}`, rank: index + 1, tied: false }))
    data.summary = { candidates: 7, ranked: 7, not_ranked: 0 }
    data.total = 7

    return data
  }

  async function opened(world: World = {}) {
    const m = await mountRanking(world)
    await m.choose('Accountant')

    return m
  }

  const reason = (m: Screen) => m.k.all('p').find((node) => /^Tick /.test(textOf(node)))
  const compare = (m: Screen) => m.buttonNamed('Compare') as HTMLButtonElement

  it('has Compare off with nothing ticked, and says in a sentence beside it to tick two to five', async () => {
    const m = await opened()

    assert.equal(compare(m).disabled, true)
    assert.equal(textOf(reason(m)), 'Tick two to five candidates to compare them.')
    assert.equal(compare(m).getAttribute('aria-describedby'), reason(m)?.id, 'the button points at the sentence')
  })

  it('has Compare off with one tick and says one more is needed', async () => {
    const m = await opened()
    await m.tick('Anna Aardvark')

    assert.equal(compare(m).disabled, true)
    assert.equal(textOf(reason(m)), 'Tick at least one more candidate to compare.')
  })

  it('has Compare on with two ticks and no sentence', async () => {
    const m = await opened()
    await m.tick('Anna Aardvark')
    await m.tick('Bella Bishop')

    assert.equal(compare(m).disabled, false)
    absent(reason(m))
    assert.equal(compare(m).getAttribute('aria-describedby'), null)
  })

  it('has Compare on with five ticks and off again with six, saying how many to untick', async () => {
    const m = await opened({ ranking: () => ok(seven()) })

    for (let index = 1; index <= 5; index += 1) await m.tick(`Candidate ${index}`)
    assert.equal(compare(m).disabled, false, 'five ticks')

    await m.tick('Candidate 6')
    assert.equal(compare(m).disabled, true, 'six ticks')
    assert.equal(textOf(reason(m)), 'Tick at most 5 candidates to compare: untick 1 of them.')

    await m.tick('Candidate 7')
    assert.equal(textOf(reason(m)), 'Tick at most 5 candidates to compare: untick 2 of them.')

    await m.tick('Candidate 7')
    await m.tick('Candidate 6')
    assert.equal(compare(m).disabled, false, 'back to five')
    absent(reason(m))
  })

  it('names each box for a screen reader: "Select Anna Aardvark to compare"', async () => {
    const m = await opened()

    assert.deepEqual(m.k.all('tbody input[type="checkbox"]').map((node) => node.getAttribute('aria-label')), [
      'Select Anna Aardvark to compare', 'Select Bella Bishop to compare', 'Select Dev Dutta to compare',
    ])
  })

  it('does not tick a candidate who is not ranked any differently: an unranked one can be compared too', async () => {
    const m = await opened()
    await m.tick('Anna Aardvark')
    await m.tick('Dev Dutta')

    assert.equal(compare(m).disabled, false)
  })
})

// ── the comparison ────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the comparison', () => {
  async function compared(names: string[], world: World = {}) {
    const m = await mountRanking(world)
    await m.choose('Accountant')
    for (const name of names) await m.tick(name)
    const opener = m.buttonNamed('Compare') as HTMLButtonElement
    opener.focus()
    await m.k.click(opener)
    await m.k.tick(80)

    return { ...m, opener }
  }

  it('asks GET talent/assessment/compare?ids=... once, with the ticked ids in the order of the table, whatever order they were ticked in', async () => {
    const m = await compared(['Bella Bishop', 'Anna Aardvark'])

    assert.equal(m.compareCalls().length, 1)
    assert.equal(m.compareCalls()[0].method, 'GET')
    assert.equal(m.compareCalls()[0].query.get('ids'), '1,2')
    assert.equal(m.compareCalls()[0].query.get('sub_institute_id'), '6')
  })

  it('draws the composite and its formula, the rank as "of N", each test with its pass mark, and the decision, candidates across', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop'])
    const { dialog, map } = dialogRows(m)

    assert.equal(textOf(dialog.querySelector('[role="heading"], h2')), 'Compare candidates')
    assert.match(textOf(dialog), /Accountant: 2 candidates side by side, best rank first\. Interviewers never see these figures\./)
    assert.deepEqual(Array.from(dialog.querySelectorAll('thead th')).map((th) => textOf(th)), ['What is compared', 'Anna Aardvark Assessment', 'Bella Bishop Assessment'])

    assert.deepEqual(map.get('Composite'), [
      '93.3% (Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%',
      '93.3% (Aptitude 100% x 1 + Reasoning 90% x 2) / 3 = 93.3%',
    ])
    assert.deepEqual(map.get('Rank'), ['1 (tied) of 2', '1 (tied) of 2'])
    assert.deepEqual(map.get('Aptitude'), ['80% Strong', '100% Strong'])
    assert.deepEqual(map.get('Reasoning'), ['100% Strong', '90% Strong'])
    assert.equal(textOf(dialog.querySelector('tbody tr:nth-child(3) th')), 'Aptitude Test 1, pass mark 60%')
    assert.deepEqual(map.get('Decision'), ['No decision yet', 'Hold'])
  })

  it('draws each competency as the level reached against the level the role needs, and "Not measured" where there is none', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop'])
    const { dialog, map } = dialogRows(m)

    assert.deepEqual(map.get('General Ledger'), ['Level 4 (meets 4)', 'Level 3 (1 below 4)'])
    assert.deepEqual(map.get('Financial Reporting'), ['Level 3 (meets 3)', 'Not measured'])
    assert.match(textOf(dialog), /General Ledger Needs level 4, mandatory/)
    assert.match(textOf(dialog), /Financial Reporting Needs level 3/)
    assert.match(textOf(dialog), /Competencies: the level reached, against the level the role needs/)
  })

  it('draws the interviews as COUNTS only: how many, how many scorecards are in, the four recommendations as numbers', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop'])
    const { map } = dialogRows(m)

    assert.deepEqual(map.get('Interviews'), ['2 interviews', '0 interviews'])
    assert.deepEqual(map.get('Scorecards in'), ['3', '0'])
    assert.deepEqual(map.get('Recommendations'), ['Strong yes 1, Yes 1, No 1, Strong no 0', 'Strong yes 0, Yes 0, No 0, Strong no 0'])
    assert.match(textOf(m.k.one('[role="dialog"]')), /Interviews: counts only, no scorecard text/)
  })

  it('draws nothing of a scorecard, an e-mail, a mobile number or a salary even if the server\'s answer carried them', async () => {
    const data = comparison()
    Object.assign(data.candidates[0], { email: 'SENTINEL-EMAIL@leak.example.test', mobile: 'SENTINEL-MOBILE', expected_salary: 987654, resume_path: 'SENTINEL-RESUME' })
    Object.assign(data.candidates[0].interviews, { comments: 'SENTINEL-SCORECARD-TEXT', scorecards: [{ strengths: 'SENTINEL-STRENGTH' }] })
    const m = await compared(['Anna Aardvark', 'Bella Bishop'], { compare: () => ok(data) })
    const words = textOf(m.k.one('[role="dialog"]'))

    for (const sentinel of ['SENTINEL-EMAIL', 'SENTINEL-MOBILE', '987654', 'SENTINEL-RESUME', 'SENTINEL-SCORECARD-TEXT', 'SENTINEL-STRENGTH']) assert.ok(!words.includes(sentinel), `${sentinel} is not drawn`)
  })

  it('says "Not ranked" with no "of N" for a candidate who has no rank, a partial composite "so far", and "Not measured" for the competencies of a candidate with no level', async () => {
    const m = await compared(['Anna Aardvark', 'Dev Dutta'])
    const { map } = dialogRows(m)

    assert.equal(m.compareCalls()[0].query.get('ids'), '1,3')
    assert.equal(map.get('Rank')?.[0], '1 (tied) of 2')
    assert.equal(map.get('Rank')?.[1], 'Not ranked')
    assert.match(map.get('Composite')?.[1] ?? '', /^95% so far/)
    assert.equal(map.get('Reasoning')?.[1], 'Not started')
    assert.deepEqual(map.get('General Ledger'), ['Level 4 (meets 4)', 'Not measured'])
    assert.deepEqual(map.get('Financial Reporting'), ['Level 3 (meets 3)', 'Not measured'])
  })

  it('compares up to five candidates in one call', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop', 'Dev Dutta'])

    assert.equal(m.compareCalls()[0].query.get('ids'), '1,2,3')
    assert.equal(Array.from(m.k.one('[role="dialog"]')!.querySelectorAll('thead th')).length, 4)
  })

  it('gives focus back to the Compare button when it closes', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop'])
    assert.ok(m.k.one('[role="dialog"]'), 'it is open')

    await m.k.press('Escape')
    await m.k.tick(250)

    assert.equal(m.k.all('[role="dialog"]').length, 0, 'it is closed')
    assert.ok(m.k.w.document.activeElement === m.opener, 'focus is on the button that opened it')
  })

  it('asks again each time it is opened, with the ticks it has then', async () => {
    const m = await compared(['Anna Aardvark', 'Bella Bishop'])
    await m.k.press('Escape')
    await m.k.tick(250)
    await m.tick('Dev Dutta')
    await m.k.click(m.opener)
    await m.k.tick(80)

    assert.deepEqual(m.compareCalls().map((call) => call.query.get('ids')), ['1,2', '1,2,3'])
  })
})

// ── the file ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Export CSV', () => {
  /** Catches the file the screen builds instead of saving it: its text and the name the download link was given. */
  function catchDownloads(m: Screen) {
    const files: Blob[] = []
    const names: string[] = []
    const realCreate = URL.createObjectURL
    const realRevoke = URL.revokeObjectURL
    URL.createObjectURL = ((blob: Blob) => { files.push(blob); return 'blob:test' }) as typeof URL.createObjectURL
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL
    const proto = m.k.w.HTMLAnchorElement.prototype as unknown as { click: (this: HTMLAnchorElement) => void }
    const realClick = proto.click
    proto.click = function click(this: HTMLAnchorElement) { names.push(this.download) }
    restores.push(() => { URL.createObjectURL = realCreate; URL.revokeObjectURL = realRevoke; proto.click = realClick })

    return { files, names, text: async (index = 0) => files[index].text() }
  }

  async function opened(world: World = {}) {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 28, 10, 0, 0) })
    const m = await mountRanking(world)
    await m.choose('Accountant')

    return { ...m, ...catchDownloads(m) }
  }

  it('saves ranking-<posting>-<date>.csv, says so, and writes the header and one line a candidate for the exact answer', async () => {
    const m = await opened()
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)

    assert.deepEqual(m.names, ['ranking-accountant-2026-12-28.csv'])
    assert.equal(m.files.length, 1)
    assert.equal(
      await m.text(),
      [
        'Rank,Candidate,Position,Aptitude (percent),Reasoning (percent),Composite,Complete,Decision',
        '1,Anna Aardvark,Accountant,80,100,93.33,Yes,No decision yet',
        '1,Bella Bishop,Accountant,100,90,93.33,Yes,Hold',
        ',Dev Dutta,Accountant,95,,95,No,No decision yet',
      ].join('\n'),
    )
    assert.equal(textOf(m.k.one('[role="status"]')), 'The ranking was saved as ranking-accountant-2026-12-28.csv.')
  })

  it('has no e-mail, mobile number or salary column, and none of their values even when the server\'s row carried them', async () => {
    const data = ranking()
    Object.assign(data.rows[0], { email: 'SENTINEL-EMAIL@leak.example.test', mobile: 'SENTINEL-MOBILE', expected_salary: 987654 })
    const m = await opened({ ranking: () => ok(data) })
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)
    const text = await m.text()

    assert.doesNotMatch(text.split('\n')[0], /mail|mobile|phone|salary|ctc/i)
    for (const sentinel of ['SENTINEL-EMAIL', 'SENTINEL-MOBILE', '987654']) assert.ok(!text.includes(sentinel), sentinel)
  })

  it('makes a name that starts with =, +, - or @ safe for a spreadsheet, and leaves the others alone', async () => {
    const data = ranking()
    data.rows = ['=SUM(A1:A9)', '+91 98765', '-2+3', '@cmd', 'Meera K Shah'].map((candidate, index): RankingRowApi => ({ ...data.rows[0], application_id: 200 + index, candidate, rank: index + 1, tied: false }))
    const m = await opened({ ranking: () => ok(data) })
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)
    const lines = (await m.text()).split('\n').slice(1)

    assert.deepEqual(lines.map((line) => line.split(',')[1]), ["'=SUM(A1:A9)", "'+91 98765", "'-2+3", "'@cmd", 'Meera K Shah'])
    assert.ok(lines.every((line) => !/^[^,]*,[=+\-@]/.test(line)), 'no cell of the Candidate column starts with a bare formula character')
  })

  it('leaves a figure the server did not send EMPTY, never 0: no composite, a test not decided, no rank', async () => {
    const data = ranking()
    data.rows = [{
      ...data.rows[2], application_id: 300, candidate: 'No Result', rank: null,
      composite: { percent: null, complete: false, parts: [], missing: [{ round_no: 1, name: 'Aptitude', reason: 'not_sent' }, { round_no: 2, name: 'Reasoning', reason: 'not_sent' }], formula: '' },
      rounds: [], verdict: null,
    }]
    const m = await opened({ ranking: () => ok(data) })
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)

    assert.equal((await m.text()).split('\n')[1], ',No Result,Accountant,,,,No,')
  })

  it('names the file after the title of the posting, cleaned, and takes today\'s date', async () => {
    const data = ranking()
    data.job.title = 'Senior Accountant (Finance) / Audit'
    const m = await opened({ ranking: () => ok(data) })
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)

    assert.deepEqual(m.names, ['ranking-senior-accountant-finance-audit-2026-12-28.csv'])
  })

  it('is off when there is nothing to save, and saves nothing', async () => {
    const m = await opened()
    await m.choose('Quiet posting')

    assert.equal(m.buttonNamed('Export CSV')?.disabled, true)
    await m.k.click(m.buttonNamed('Export CSV')!)
    await m.k.tick(20)
    assert.equal(m.files.length, 0)
  })
})

// ── every block fails on its own ──────────────────────────────────────────────────────────────────────────────────────────────

describe('the list of postings fails on its own', () => {
  it('says the server\'s own sentence with Try again, leaves the picker off, and loads the list when it is tried again', async () => {
    let attempts = 0
    const m = await mountRanking({ postings: () => (attempts++ === 0 ? fail(500, 'The job postings are down.') : ok(POSTINGS)) })

    assert.ok(m.alerts().some((words) => words.startsWith('The job postings are down.')), m.alerts().join(' | '))
    assert.ok(m.buttonNamed('Try again'), 'Try again is offered')
    assert.equal(m.picker().disabled, true)
    assert.equal(textOf(m.picker()), 'No job postings yet')
    assert.match(m.page(), /Choose a job posting to see its ranking\./, 'the rest of the screen is still there')

    await m.k.click(m.buttonNamed('Try again')!)
    await m.k.tick(80)

    assert.equal(m.server.calls('GET', '/job-postings').length, 2)
    assert.equal(m.alerts().length, 0)
    assert.equal(m.picker().disabled, false)
    await m.choose('Accountant')
    assert.equal(m.rows().length, 3)
  })

  it('says "Loading postings…" while it waits, with the picker off', async () => {
    const t = await harness({ pathname: '/module/talent-management/recruitment', delegate: delegateOf({}) })
    const release = t.server.hold((call) => call.path.endsWith('/job-postings'))
    const { AssessmentRanking } = require('../../components/domain/talent/recruitment/assessment-ranking') as typeof import('../../components/domain/talent/recruitment/assessment-ranking')
    await t.mount(t.k.h(AssessmentRanking, null))
    await t.k.tick(40)
    const m = screenOf(t)

    assert.equal(textOf(m.picker()), 'Loading postings…')
    assert.equal(m.picker().disabled, true)

    release()
    await t.k.tick(80)
    assert.equal(textOf(m.picker()), 'Choose a job posting')
  })

  // FOUND BY THIS TEST and FIXED by the lead (28 Dec 2026): the file header of assessment-ranking.tsx says a refusal "is said once and has no Try again", and the ranking block did that, but the
  // postings block always drew Try again, for a 403 too. It now keeps whether the failure was a refusal (`jobsDenied`), as the ranking block does.
  it('says a refusal (403) once, with no Try again, which would only repeat it', async () => {
    const m = await mountRanking({ postings: () => REFUSED })

    assert.ok(m.alerts().some((words) => words.includes('You do not have permission to perform this action.')))
    absent(m.buttonNamed('Try again'))
  })
})

describe('the ranking fails on its own', () => {
  it('says the server\'s own sentence in its own card with Try again, keeps the picker, and draws the table when it is tried again', async () => {
    let attempts = 0
    const m = await mountRanking({ ranking: (call) => (attempts++ === 0 ? fail(500, 'The ranking is down.') : defaultRanking(call)) })
    await m.choose('Accountant')

    assert.ok(m.alerts().includes('The ranking is down. Try again'), m.alerts().join(' | '))
    assert.equal(m.rows().length, 0)
    assert.equal(m.picker().disabled, false, 'the postings are still there')
    assert.equal(m.buttonNamed('Compare')?.disabled, true)
    assert.equal(m.buttonNamed('Export CSV')?.disabled, true)

    await m.k.click(m.buttonNamed('Try again')!)
    await m.k.tick(80)

    assert.equal(m.rankingCalls().length, 2)
    assert.equal(m.rows().length, 3)
    assert.equal(m.alerts().length, 0)
  })

  it('says a refusal (403) once, with no Try again', async () => {
    const m = await mountRanking({ ranking: () => REFUSED })
    await m.choose('Accountant')

    assert.ok(m.alerts().includes('You do not have permission to perform this action.'), m.alerts().join(' | '))
    absent(m.buttonNamed('Try again'))
    assert.equal(m.rankingCalls().length, 1)
  })

  it('says the ranking is not available for a server that has not got the route (404), without Try again and without a red alert', async () => {
    const m = await mountRanking({ ranking: () => ({ status: 404, body: { message: 'The route api/talent/assessment/ranking could not be found.' } }) })
    await m.choose('Accountant')

    assert.match(m.page(), /The ranking is not available for this posting\./)
    assert.doesNotMatch(m.page(), /could not be found/, 'the older server\'s own words are not shown')
    absent(m.buttonNamed('Try again'))
    assert.equal(m.alerts().length, 0)
  })

  it('can still choose another posting after a failure, and shows that one', async () => {
    const m = await mountRanking({ ranking: (call) => (call.query.get('job_id') === '1' ? fail(500, 'The ranking is down.') : defaultRanking(call)) })
    await m.choose('Accountant')
    assert.ok(m.alerts().includes('The ranking is down. Try again'))

    await m.choose('Librarian')

    assert.equal(m.alerts().length, 0)
    assert.match(m.page(), /Lata Librarian/)
  })

  it('says a posting nobody sat a test for is empty (the plan is there, no rows), with Compare and Export off and no instruction to tick', async () => {
    const m = await mountRanking()
    await m.choose('Quiet posting')

    assert.match(m.page(), /No candidate has sat a test for this posting yet\./)
    assert.equal(m.rows().length, 0)
    assert.equal(m.buttonNamed('Export CSV')?.disabled, true)
    assert.equal(m.buttonNamed('Compare')?.disabled, true)
    assert.doesNotMatch(m.page(), /Tick two to five/)
  })

  it('says a role with no tests set up has none to rank, and where to set them up', async () => {
    const data = ranking()
    data.tests = []
    data.rows = []
    data.summary = { candidates: 0, ranked: 0, not_ranked: 0 }
    data.total = 0
    const m = await mountRanking({ ranking: () => ok(data) })
    await m.choose('Accountant')

    assert.match(m.page(), /This posting's job role has no tests set up yet\. Set them up under Exam templates, then send them to candidates\./)
  })

  it('says when the list was cut: "Showing the first 500 of 520 candidates. The ranks are over all 520."', async () => {
    const data = ranking()
    data.truncated = true
    data.total = 520
    data.limit = 500
    const m = await mountRanking({ ranking: () => ok(data) })
    await m.choose('Accountant')

    assert.match(m.page(), /Showing the first 500 of 520 candidates\. The ranks are over all 520\./)
  })

  it('says nothing of a cut list when it was not cut', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')

    assert.doesNotMatch(m.page(), /Showing the first/)
  })
})

describe('the comparison fails on its own', () => {
  async function ticked(world: World) {
    const m = await mountRanking(world)
    await m.choose('Accountant')
    await m.tick('Anna Aardvark')
    await m.tick('Bella Bishop')
    await m.k.click(m.buttonNamed('Compare')!)
    await m.k.tick(80)

    return m
  }

  it('says the server\'s own sentence inside the dialog with Try again, leaves the ranking table as it was, and draws the comparison when it is tried again', async () => {
    let attempts = 0
    const m = await ticked({ compare: (call) => (attempts++ === 0 ? fail(500, 'The comparison is down.') : defaultCompare(call)) })

    const dialog = m.k.one('[role="dialog"]')!
    assert.equal(textOf(dialog.querySelector('[role="alert"]')), 'The comparison is down. Try again')
    assert.equal(m.rows().length, 3, 'the table behind is unharmed')

    await m.k.click(m.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Try again')!)
    await m.k.tick(80)

    assert.equal(m.compareCalls().length, 2)
    absent(m.k.one('[role="dialog"] [role="alert"]'))
    assert.ok(dialogRows(m).map.has('Composite'))
  })

  it('says the server\'s own refusal of two postings, or of fewer than two, as it sent it', async () => {
    const m = await ticked({ compare: () => ({ status: 422, body: { status: 0, message: 'Only candidates who applied for the same job posting can be compared.', data: null } }) })

    assert.match(textOf(m.k.one('[role="dialog"] [role="alert"]')), /^Only candidates who applied for the same job posting can be compared\./)
  })

  it('says "Loading the comparison" while it waits', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')
    await m.tick('Anna Aardvark')
    await m.tick('Bella Bishop')
    const release = m.server.hold((call) => call.path.endsWith('/talent/assessment/compare'))
    await m.k.click(m.buttonNamed('Compare')!)
    await m.k.tick(40)

    assert.ok(m.k.one('[role="dialog"] [role="status"][aria-label="Loading the comparison"]'))
    release()
    await m.k.tick(80)
    absent(m.k.one('[role="dialog"] [role="status"]'))
  })

  // FOUND BY THIS TEST and FIXED by the lead (28 Dec 2026): the comparison dialog kept only the message of a failure, not that it was a 403, and always drew Try again. It now keeps `denied`
  // beside the message, as the ranking block does.
  it('says a refusal (403) once, with no Try again', async () => {
    const m = await ticked({ compare: () => REFUSED })
    const dialog = m.k.one('[role="dialog"]')!

    assert.match(textOf(dialog.querySelector('[role="alert"]')), /You do not have permission to perform this action\./)
    absent(m.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Try again'))
  })
})

describe('what is ticked', () => {
  it('starts again with nothing ticked when another posting is chosen', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')
    await m.tick('Anna Aardvark')
    await m.tick('Bella Bishop')
    assert.equal(m.buttonNamed('Compare')?.disabled, false)

    await m.choose('Librarian')

    assert.ok(m.k.all('tbody input[type="checkbox"]').every((node) => !(node as HTMLInputElement).checked))
    assert.equal(m.buttonNamed('Compare')?.disabled, true)
  })

  // FOUND BY THIS TEST and FIXED by the lead (28 Dec 2026): the key of an answer is `${jobId}#${attempt}` and the ticks were kept "with the answer they were chosen on", so choosing the SAME posting
  // again (A, then B, then A) gave the same key and the old ticks came back on a freshly read table (an id no longer in the list would still count towards the two to five, and the server then
  // refuses with 422). Choosing a posting now clears the ticks and the explained row.
  it('does not bring the ticks of a posting back when it is chosen again later', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')
    await m.tick('Anna Aardvark')
    await m.tick('Bella Bishop')

    await m.choose('Librarian')
    await m.choose('Accountant')

    assert.equal(m.rows().length, 3)
    assert.ok(m.k.all('tbody input[type="checkbox"]').every((node) => !(node as HTMLInputElement).checked), 'a fresh table is a fresh start')
  })
})

describe('the calls', () => {
  it('getAssessmentRanking asks GET /talent/assessment/ranking with the job number, answers null for a 404 and throws a refusal with its status', async () => {
    const m = await mountRanking()
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    const data = await recruitmentService.getAssessmentRanking('1')
    assert.equal(data?.job.title, 'Accountant')
    assert.equal(m.rankingCalls()[0].query.get('job_id'), '1')

    assert.equal(await recruitmentService.getAssessmentRanking(99), null, 'a 404 is "not available here", not an error')
  })

  it('getAssessmentRanking throws what the server said for a refusal and a failure', async () => {
    const config: World = { ranking: () => REFUSED }
    await mountRanking(config)
    const { recruitmentService, isAccessDenied } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    await assert.rejects(
      () => recruitmentService.getAssessmentRanking(1),
      (cause: unknown) => isAccessDenied(cause) && (cause as Error).message === 'You do not have permission to perform this action.',
    )
    config.ranking = () => fail(500, 'The ranking is down.')
    await assert.rejects(() => recruitmentService.getAssessmentRanking(1), /The ranking is down\./)
  })

  it('compareAssessmentCandidates asks GET /talent/assessment/compare with the ids joined by commas and throws the server\'s own sentence', async () => {
    const m = await mountRanking()
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    const data = await recruitmentService.compareAssessmentCandidates([2, 1])
    assert.equal(m.compareCalls()[0].query.get('ids'), '2,1')
    assert.equal(data.candidates.length, 2)

    await assert.rejects(() => recruitmentService.compareAssessmentCandidates([1]), /Choose two to five candidates to compare\./)
    await assert.rejects(() => recruitmentService.compareAssessmentCandidates([1, 99]), /Application not found\./)
  })
})

describe('the screen reads well for a keyboard and a screen reader', () => {
  it('has the posting picker named, every control a real button or box, and the table with a caption', async () => {
    const m = await mountRanking()
    await m.choose('Accountant')

    assert.equal(m.picker().getAttribute('aria-label'), 'Job posting')
    assert.ok(m.k.all('label').some((label) => textOf(label) === 'Job posting'), 'a visible label too')
    assert.ok(m.k.all('tbody button').every((node) => node.getAttribute('type') === 'button'))
    assert.ok(m.k.all('tbody button').length >= 3, 'the composites are buttons')
    assert.ok(m.k.one('caption'))
  })
})
