/* eslint-disable @typescript-eslint/no-require-imports -- the assessments screen and the drawer come in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { menuRow } from '../screen-access/fake-server'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { myTalentScreen, type Call } from './my-talent-kit'
import { absent, fakeBulkBackend, helpers, KAVYA, RAVI, TARA } from './recruitment-bulk-kit'

/**
 * ONE FILTER ROW ON RECRUITMENT, CANDIDATE ASSESSMENTS AND THE INTERVIEW DRAWERS (Talent round 2, 26 Dec 2026, track F1b; the Dashboard part is in finish-r2-filters-f1.test.tsx).
 *
 * The real screens, hooks and services; only `fetch` (or, for the assessments tab and the drawers, the service calls) is a stand-in. Pinned:
 *   - Recruitment: each table tab draws its own row directly above its list (below the tabs and the figures): Requisitions is the search alone, Job openings, Interviews and Offers are the search and
 *     a Status dropdown; the search is shared by the four tabs and each tab keeps its own Status; "Clear filters" appears only while something is on and clears the row;
 *   - Candidates: the search, Job, Stage, Source and Recruiter as dropdowns, Location and Tag (and Consent, only when the server answers for it) inside "More filters", the Kanban / Table / Calendar switch
 *     at the right end; a changed filter still drops the ticked rows and goes back to page 1; the search is sent once typing pauses and asks the server for nothing;
 *   - Candidate assessments: the search, Stage, Outcome and Position, filtered by the server; "Clear filters" brings the report back;
 *   - the interview panel and feedback drawers: the search and one Status dropdown, no "More filters" (a popover inside a drawer fights its focus trap);
 *   - no "Filter by", "Clear N filters", "No filters", "All statuses" or "Any consent" is left on any tab.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  mock.restoreAll()
  active?.restore()
  active = null
  await disposeAll()
  await cleanup()
})

const INTERVIEWS = [
  { id: 8101, job_id: 3, applicant_id: 5101, round_no: 1, interview_date: '2026-12-30', time: '10:00', duration: 45, location: 'Room 1', status: 'Scheduled', candidate_name: 'Kavya Iyer' },
  { id: 8102, job_id: 3, applicant_id: 5102, round_no: 1, interview_date: '2026-12-10', time: '11:00', duration: 45, location: 'Room 2', status: 'Completed', candidate_name: 'Ravi Menon' },
  { id: 8103, job_id: 3, applicant_id: 5103, round_no: 1, interview_date: '2026-12-29', time: '14:00', duration: 45, location: 'Room 3', status: 'Cancelled', cancel_reason: 'The panel is unavailable that day.', candidate_name: 'Tara Joshi' },
]
const OFFERS = [
  { id: 7001, application_id: 5101, job_id: 3, candidate_name: 'Kavya Iyer', position: 'Mathematics Teacher', status: 'sent', created_at: '2026-12-05 10:00:00' },
  { id: 7002, application_id: 5102, job_id: 3, candidate_name: 'Ravi Menon', position: 'Mathematics Teacher', status: 'accepted', created_at: '2026-12-06 10:00:00' },
]
const REQUISITIONS = [
  { id: 31, title: 'Maths teacher', department_name: 'Science', location: 'Surat', positions: 2, hires: 0, status: 'active', job_level: 'High', created_at: '2026-12-01 10:00:00' },
  { id: 32, title: 'Office clerk', department_name: 'Admin', location: 'Vadodara', positions: 1, hires: 0, status: 'active', job_level: 'Medium', created_at: '2026-12-02 10:00:00' },
]

async function openRecruitment(search: string, options: { consent?: boolean } = {}) {
  const backend = fakeBulkBackend({ applications: [KAVYA, RAVI, TARA] })
  const consent: Record<number, string> = { [KAVYA.id]: 'recorded', [RAVI.id]: 'not_recorded', [TARA.id]: 'not_recorded' }
  const screen = await myTalentScreen({
    role: 'administrator',
    pathname: '/module/talent-management/recruitment',
    search,
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/interview-details')) return { message: 'ok', data: INTERVIEWS }
      if (call.method === 'GET' && call.path.endsWith('/offers')) return { status: 1, data: OFFERS }
      if (call.method === 'POST' && call.path.endsWith('/talent-acquisition/requisitions')) return { status: 1, data: REQUISITIONS, total: REQUISITIONS.length }
      if (options.consent && call.method === 'GET' && call.path.endsWith('/candidate')) {
        return {
          success: true, status: true, message: 'Candidate List',
          data: [KAVYA, RAVI, TARA].map((row) => ({
            candidate_id: row.id, first_name: row.first_name, last_name: row.last_name, email: row.email, mobile: row.mobile, status: row.status, stage: 'Applied',
            job_id: row.job_id, position: 'Mathematics Teacher', created_at: row.created_at, consent_status: consent[row.id],
          })),
          summary: { total: 3, consent_not_recorded_count: 2, consent_recorded_count: 1, consent_not_recorded_people: 2 },
        }
      }
      return backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 200, 'administrator')
  const ui = await helpers(screen)
  const { k } = screen
  const openTab = async (name: string) => {
    const tab = k.all('[role="tab"]').find((node) => textOf(node) === name)
    assert.ok(tab, `the ${name} tab is drawn`)
    await k.click(tab)
    await k.tick(80)
  }
  const row = (label: string) => k.one(`[role="group"][aria-label="${label}"]`) as HTMLElement | null
  const comboNames = (group: Element | null) => Array.from(group?.querySelectorAll('button[role="combobox"]') ?? []).map((node) => node.getAttribute('aria-label'))
  const rows = () => k.all('tbody tr').map((node) => textOf(node))
  const searchBox = (label: string) => k.one(`input[aria-label="${label}"]`) as HTMLInputElement | null
  const type = async (label: string, value: string, wait = 450) => {
    const box = searchBox(label)
    assert.ok(box, `the search box "${label}" is drawn`)
    await typeInto(k, box, value)
    await k.tick(wait)
  }
  const comboText = (label: string) => textOf(k.all('button[role="combobox"]').find((node) => node.getAttribute('aria-label') === label))
  const showTable = async () => {
    const toggle = ui.button('Table')
    assert.ok(toggle, 'the Table view is offered')
    await k.click(toggle)
    await k.tick(40)
  }
  const tickRow = async (name: string) => {
    const box = k.one(`input[aria-label="Select ${name}"]`)
    assert.ok(box, `a box to tick ${name}`)
    await k.click(box)
    await k.tick(20)
  }
  return { screen, k, ui, openTab, row, comboNames, rows, searchBox, type, comboText, showTable, tickRow }
}

/* ------------------------------------------------------------------ *
 * The four table tabs
 * ------------------------------------------------------------------ */

describe('Recruitment: Requisitions is the search alone, directly above its table', () => {
  it('draws one row below the tabs and the figures and above the table, with no Status dropdown, no More filters and no Clear', async () => {
    const s = await openRecruitment('')
    const row = s.row('Filter requisitions')
    assert.ok(row, 'the row is drawn')

    const search = row.querySelector('input') as HTMLInputElement
    assert.equal(search.getAttribute('aria-label'), 'Search requisitions')
    assert.equal(search.getAttribute('placeholder'), 'Search requisitions on this page…')
    assert.deepEqual(s.comboNames(row), [], 'Requisitions has no status to choose: the list is a server page of open requisitions')
    assert.equal(s.ui.button('Clear filters'), undefined, 'nothing is filtered yet')
    assert.ok(!s.k.all('button').some((node) => (node.getAttribute('aria-label') ?? '').startsWith('More filters')), 'no More filters')
    assert.equal(s.k.all('input[type="search"]').length, 1, 'one search box on the page, not one above the figures as well')

    const tabs = s.k.one('[role="tablist"]')!
    const table = s.k.one('table')!
    const figures = s.k.withText('Open Requisitions', 'span')
    assert.ok(figures, 'the figures are drawn')
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & s.k.w.Node.DOCUMENT_POSITION_FOLLOWING)
    assert.ok(follows(figures, row), 'below the figures')
    assert.ok(follows(tabs, row), 'below the tabs')
    assert.ok(follows(row, table), 'above the table')
    assert.equal(row.closest('[role="tabpanel"]') !== null, true, 'inside the tab panel it filters')
  })

  it('narrows the page on screen once typing pauses, shows "Clear filters", and Clear brings both rows back and empties the box', async () => {
    const s = await openRecruitment('')
    assert.equal(s.rows().length, 2)

    await s.type('Search requisitions', 'maths', 100)
    assert.equal(s.rows().length, 2, 'nothing changes while the person is still typing')
    await s.k.tick(400)
    assert.equal(s.rows().length, 1)
    assert.ok(s.rows()[0].includes('Maths teacher'))

    await s.ui.press('Clear filters')
    assert.equal(s.rows().length, 2)
    assert.equal(s.searchBox('Search requisitions')?.value, '')
    assert.equal(s.ui.button('Clear filters'), undefined, 'and the button goes away')
  })
})

describe('Recruitment: Interviews, Job openings and Offers are the search and a Status dropdown', () => {
  it('Interviews: Status offers All, Scheduled, Completed and Cancelled; the choice narrows the table; Clear filters puts it back', async () => {
    const s = await openRecruitment('tab=interviews')
    const row = s.row('Filter interviews')
    assert.ok(row)
    assert.deepEqual(s.comboNames(row), ['Status'])
    assert.equal(s.searchBox('Search interviews')?.getAttribute('placeholder'), 'Search interviews…')
    assert.deepEqual(await s.ui.optionsOf('Status'), ['All', 'Scheduled', 'Completed', 'Cancelled'])
    assert.equal(s.rows().length, 3)
    assert.equal(s.ui.button('Clear filters'), undefined)

    await s.ui.choose('Status', 'Cancelled')
    assert.equal(s.rows().length, 1)
    assert.ok(s.rows()[0].includes('Tara Joshi'))
    assert.ok(s.ui.button('Clear filters'), 'Clear filters appears once a status is chosen')

    await s.ui.press('Clear filters')
    assert.equal(s.rows().length, 3)
    assert.equal(s.comboText('Status'), 'All')
  })

  it('Interviews: the search and the Status work together, and Clear filters clears both', async () => {
    const s = await openRecruitment('tab=interviews')
    await s.ui.choose('Status', 'Completed')
    await s.type('Search interviews', 'kavya')
    assert.equal(s.rows().length, 0, 'Kavya has no completed interview')
    await s.ui.choose('Status', 'Scheduled')
    assert.equal(s.rows().length, 1)

    await s.ui.press('Clear filters')
    assert.equal(s.rows().length, 3)
    assert.equal(s.searchBox('Search interviews')?.value, '')
    assert.equal(s.comboText('Status'), 'All')
  })

  it('Job openings: Status offers All, Open and Closed, and a closed filter empties the list of open ones', async () => {
    const s = await openRecruitment('tab=job-openings')
    assert.deepEqual(s.comboNames(s.row('Filter job openings')), ['Status'])
    assert.equal(s.searchBox('Search job openings')?.getAttribute('placeholder'), 'Search job openings…')
    assert.deepEqual(await s.ui.optionsOf('Status'), ['All', 'Open', 'Closed'])
    assert.equal(s.rows().length, 1)
    await s.ui.choose('Status', 'Closed')
    assert.equal(s.rows().length, 0)
    await s.ui.choose('Status', 'Open')
    assert.equal(s.rows().length, 1)
  })

  it('Offers: Status offers All, Draft, Sent, Accepted, Declined and Expired, and narrows the table', async () => {
    const s = await openRecruitment('tab=offers')
    assert.deepEqual(s.comboNames(s.row('Filter offers')), ['Status'])
    assert.deepEqual(await s.ui.optionsOf('Status'), ['All', 'Draft', 'Sent', 'Accepted', 'Declined', 'Expired'])
    assert.equal(s.rows().length, 2)
    await s.ui.choose('Status', 'Accepted')
    assert.equal(s.rows().length, 1)
    assert.ok(s.rows()[0].includes('Ravi Menon'))
  })

  it('the search is shared by the four tabs and each tab draws its own row; every tab keeps its own Status', async () => {
    const s = await openRecruitment('tab=interviews')
    await s.ui.choose('Status', 'Cancelled')
    await s.type('Search interviews', 'tara')
    assert.equal(s.rows().length, 1)

    await s.openTab('Offers')
    assert.equal(s.searchBox('Search offers')?.value, 'tara', 'the word typed on Interviews is in the Offers search')
    assert.equal(s.comboText('Status'), 'All', 'Offers has not been given the Cancelled status of Interviews')
    assert.equal(s.rows().length, 0, 'and nobody called Tara has an offer')

    await s.openTab('Interviews')
    assert.equal(s.searchBox('Search interviews')?.value, 'tara')
    assert.equal(s.comboText('Status'), 'Cancelled', 'Interviews kept its own status')
    assert.equal(s.rows().length, 1)
  })
})

describe('Recruitment: the old filter words are gone from every tab', () => {
  it('has no "Filter by", "Clear N filters", "No filters", "All statuses", "All Jobs" or "Any consent" on any tab', async () => {
    const s = await openRecruitment('')
    const old = /Filter by|Clear \d+ filters?|No filters|All statuses|All Jobs|Any consent/
    for (const tab of ['Requisitions', 'Job Openings', 'Candidates', 'Interviews', 'Offers']) {
      await s.openTab(tab)
      assert.doesNotMatch(s.ui.text(), old, `${tab}: no old word on the page`)
      const named = s.k.all('[aria-label]').map((node) => node.getAttribute('aria-label') ?? '')
      assert.ok(!named.some((label) => /^Filter by/.test(label)), `${tab}: no "Filter by ..." name`)
    }
  })
})

/* ------------------------------------------------------------------ *
 * Candidates
 * ------------------------------------------------------------------ */

describe('Recruitment: Candidates', () => {
  it('draws the search, Job, Stage, Source and Recruiter as dropdowns, Location, Tag and Consent in More filters, and the view switch at the right end', async () => {
    const s = await openRecruitment('tab=candidates', { consent: true })
    const row = s.row('Candidate filters')
    assert.ok(row, 'the row is drawn')

    const search = row.querySelector('input') as HTMLInputElement
    assert.equal(search.getAttribute('placeholder'), 'Search candidates...', 'the placeholder the tests and the default-tab probe rely on')
    assert.equal(search.getAttribute('aria-label'), 'Search candidates')
    assert.deepEqual(s.comboNames(row), ['Job', 'Stage', 'Source', 'Recruiter'])
    assert.deepEqual(await s.ui.moreFieldNames(), ['Location', 'Tag', 'Consent'])
    assert.deepEqual(await s.ui.optionsOfMore('Consent'), ['All', 'Not recorded', 'Recorded'])
    await s.ui.closeMore()

    const last = row.lastElementChild as HTMLElement
    assert.match(last.className, /ml-auto/, 'the right end of the row')
    const switchGroup = last.querySelector('[role="group"][aria-label="Candidate view"]')
    assert.ok(switchGroup, 'the view switch is the last thing in the row')
    assert.deepEqual(Array.from(switchGroup.querySelectorAll('button')).map((node) => textOf(node)), ['Kanban', 'Table', 'Calendar'])
  })

  it('has no Consent field when the server does not answer for it', async () => {
    const s = await openRecruitment('tab=candidates')
    assert.deepEqual(await s.ui.moreFieldNames(), ['Location', 'Tag'])
    await s.ui.closeMore()
  })

  it('switches between Kanban, Table and Calendar with the segmented switch, and says which one is on', async () => {
    const s = await openRecruitment('tab=candidates')
    const pressed = () => Array.from(s.k.one('[role="group"][aria-label="Candidate view"]')!.querySelectorAll('button')).filter((node) => node.getAttribute('aria-pressed') === 'true').map((node) => textOf(node))
    assert.deepEqual(pressed(), ['Kanban'], 'it opens on the board')
    assert.equal(s.rows().length, 0, 'no table yet')

    await s.showTable()
    assert.deepEqual(pressed(), ['Table'])
    assert.equal(s.rows().length, 3)

    await s.k.click(s.ui.button('Calendar')!)
    await s.k.tick(40)
    assert.deepEqual(pressed(), ['Calendar'])
    assert.ok(s.ui.text().includes('Interview calendar'))
  })

  it('sends the search once typing pauses and asks the server for nothing', async () => {
    const s = await openRecruitment('tab=candidates')
    await s.showTable()
    const before = s.screen.calls.length

    await s.type('Search candidates', 'Tara', 100)
    assert.equal(s.rows().length, 3, 'still the whole list while typing')
    await s.k.tick(400)
    assert.equal(s.rows().length, 1)
    assert.ok(s.rows()[0].includes('Tara Joshi'))
    assert.equal(s.screen.calls.length, before, 'filtering made no request')
  })

  it('a changed filter drops the ticked rows, whichever control changed it: search, dropdown, More filters, Clear filters', async () => {
    const s = await openRecruitment('tab=candidates')
    await s.showTable()

    await s.tickRow('Ravi Menon')
    assert.match(s.ui.text(), /1 selected/)
    await s.type('Search candidates', 'Tara')
    assert.match(s.ui.text(), /0 selected/, 'the search dropped it')

    await s.ui.press('Clear filters')
    await s.tickRow('Ravi Menon')
    await s.ui.choose('Recruiter', 'No recruiter')
    assert.match(s.ui.text(), /0 selected/, 'a dropdown dropped it')

    await s.ui.press('Clear filters')
    await s.tickRow('Ravi Menon')
    await s.ui.chooseMore('Tag', 'Hold')
    assert.match(s.ui.text(), /0 selected/, 'a More filters field dropped it')

    await s.tickRow('Kavya Iyer')
    assert.match(s.ui.text(), /1 selected/)
    await s.ui.press('Clear filters')
    assert.match(s.ui.text(), /0 selected/, 'Clear filters dropped it')
  })

  it('Clear filters clears EVERY filter of the row: the search, the dropdowns and More filters, on page 1', async () => {
    const s = await openRecruitment('tab=candidates')
    await s.showTable()
    assert.equal(s.ui.button('Clear filters'), undefined, 'nothing is on yet')

    await s.ui.choose('Recruiter', 'No recruiter')
    await s.ui.chooseMore('Tag', 'Strong fit')
    await s.type('Search candidates', 'Kavya')
    assert.equal(s.rows().length, 1)
    assert.ok(s.k.all('button').some((node) => node.getAttribute('aria-label') === 'More filters, 1 applied'), 'More filters counts its own')
    assert.ok(s.ui.button('Clear filters'))

    await s.ui.press('Clear filters')
    assert.equal(s.rows().length, 3)
    assert.equal(s.searchBox('Search candidates')?.value, '')
    assert.equal(s.comboText('Recruiter'), 'All')
    assert.equal(await s.ui.moreValue('Tag'), 'All')
    assert.equal(s.ui.button('Clear filters'), undefined, 'and the button goes away')
    await s.ui.closeMore()
  })

  it('keeps the "No recruiter" choice (the sentinel never shows) and offers Rejected among the stages', async () => {
    const s = await openRecruitment('tab=candidates')
    await s.showTable()
    assert.deepEqual(await s.ui.optionsOf('Recruiter'), ['All', 'Asha Rao', 'No recruiter'])
    assert.deepEqual((await s.ui.optionsOf('Stage')).slice(-2), ['Hired', 'Rejected'])
    await s.ui.choose('Recruiter', 'No recruiter')
    absent(s.rows().find((text) => text.includes('Ravi Menon')), 'Ravi has a recruiter')
    assert.equal(s.rows().length, 2)
    assert.doesNotMatch(s.ui.text(), /__no-recruiter__/)
  })
})

/* ------------------------------------------------------------------ *
 * Candidate assessments
 * ------------------------------------------------------------------ */

describe('Candidate assessments: one row, filtered by the server', () => {
  const reportRow = (id: number, extra: Record<string, unknown> = {}) => ({
    id, application_id: id + 100, candidate: `Candidate ${id}`, email: `c${id}@example.test`, job_title: 'Accountant', blueprint: 'Hiring exam', test_types: ['aptitude'],
    status: 'graded', score: 16, max_score: 20, pass_mark: 10, qualified: true, invited_by: 'Hema Rao', invited_at: '2026-12-01 10:00:00', graded_at: '2026-12-02 11:00:00', ...extra,
  })
  const BLUEPRINT = {
    id: 9, department_id: null, jobrole_id: 101, jobrole: 'Accountant', department_name: 'Finance', title: 'Hiring exam', test_types: ['aptitude'], question_count: 10, total_marks: 100,
    qualification_marks: 40, time_limit_minutes: 45, is_active: true,
  }

  async function mountAssessments() {
    const t = await harness({
      pathname: '/module/talent-management/recruitment',
      configure: (server) => { server.state.menu = [menuRow(1, 'Home', '/dashboard')] },
    })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
    const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')
    const reports: Array<Record<string, unknown> | undefined> = []
    mock.method(recruitmentService, 'getCandidateAssessments', (async (params?: Record<string, unknown>) => {
      reports.push(params)
      return {
        status: 1, data: [reportRow(1), reportRow(2)], summary: { total: 2, invited: 0, started: 0, submitted: 0, graded: 2, passed: 2, failed: 0, avg_percent: 80 },
        jobs: [{ id: 7, title: 'Accountant' }, { id: 8, title: 'Clerk' }], statuses: ['graded', 'invited'],
      }
    }) as never)
    mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({ status: 1, data: [BLUEPRINT], test_types: { aptitude: 'Aptitude' } })) as never)
    mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: [] })) as never)
    await t.mount(t.k.h(CmCandidateAssessments, null))
    await waitFor(t.k, () => (t.k.w.document.body.textContent ?? '').includes('Candidate 1'), 'the report', 200)
    await t.k.tick(300)
    return { ...t, reports }
  }

  const combos = (group: Element | null) => Array.from(group?.querySelectorAll('button[role="combobox"]') ?? []).map((node) => node.getAttribute('aria-label'))
  const press = async (t: Awaited<ReturnType<typeof mountAssessments>>, label: string) => {
    const button = t.k.all('button').find((node) => textOf(node) === label)
    assert.ok(button, `a "${label}" button`)
    await t.k.click(button)
  }
  const choose = async (t: Awaited<ReturnType<typeof mountAssessments>>, label: string, option: string) => {
    const trigger = t.k.all('button[role="combobox"]').find((node) => node.getAttribute('aria-label') === label)
    assert.ok(trigger, `the "${label}" filter is drawn`)
    await t.k.click(trigger)
    await t.k.tick(20)
    const found = t.k.all('[role="option"]').find((node) => textOf(node) === option)
    assert.ok(found, `"${option}" is offered`)
    await t.k.act(async () => { found.dispatchEvent(new t.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await t.k.tick(220)
  }

  it('draws the search, Stage, Outcome and Position as labelled dropdowns, each starting with All, and no Clear button', async () => {
    const t = await mountAssessments()
    const row = t.k.one('[role="group"][aria-label="Candidate assessment filters"]')
    assert.ok(row, 'the row is drawn')
    assert.equal((row.querySelector('input') as HTMLInputElement).getAttribute('aria-label'), 'Search candidate, email or position')
    assert.deepEqual(combos(row), ['Stage', 'Outcome', 'Position'])
    assert.equal(t.k.all('button').some((node) => textOf(node) === 'Clear filters'), false)
    assert.equal(t.k.all('button').some((node) => textOf(node) === 'Clear'), false, 'the old Clear button is gone')

    const optionsOf = async (label: string) => {
      const trigger = t.k.all('button[role="combobox"]').find((node) => node.getAttribute('aria-label') === label)!
      await t.k.click(trigger)
      await t.k.tick(20)
      const labels = t.k.all('[role="option"]').map((node) => textOf(node))
      await t.k.click(trigger)
      await t.k.tick(220)
      return labels
    }
    assert.deepEqual(await optionsOf('Outcome'), ['All', 'Qualified', 'Not qualified', 'Awaiting result'])
    assert.deepEqual(await optionsOf('Position'), ['All', 'Accountant', 'Clerk'])
    assert.equal((await optionsOf('Stage'))[0], 'All')
  })

  it('asks the server for the chosen outcome and position, shows Clear filters, and Clear filters asks for the whole report again', async () => {
    const t = await mountAssessments()
    await choose(t, 'Outcome', 'Qualified')
    await choose(t, 'Position', 'Clerk')
    await t.k.tick(500)
    assert.equal(t.reports.at(-1)?.outcome, 'pass')
    assert.equal(t.reports.at(-1)?.job_id, '8')
    assert.ok(t.k.all('button').some((node) => textOf(node) === 'Clear filters'))

    await press(t, 'Clear filters')
    await t.k.tick(500)
    assert.equal(t.reports.at(-1)?.outcome, undefined)
    assert.equal(t.reports.at(-1)?.job_id, undefined)
    assert.equal(t.k.all('button').some((node) => textOf(node) === 'Clear filters'), false)
  })
})

/* ------------------------------------------------------------------ *
 * The interview panel and feedback drawers
 * ------------------------------------------------------------------ */

describe('the interview panel and feedback drawers: the search and one Status dropdown, no More filters', () => {
  const PANEL = { id: 9, panel_name: 'Senior Engineering Panel', status: 'available', description: 'Reviews senior hires.', available_interviewers: [], target_positions: '', schedules: [] }
  const FEEDBACK = {
    id: 31, candidate_id: 5, job_id: 3, panel_id: 9, candidate_name: 'Meera Shah', job_title: 'Mathematics Teacher', panel_name: 'Senior Engineering Panel',
    status: 'submitted', recommendation: 'hire', evaluation_criteria: [{ name: 'Technical competency', score: 8 }, { name: 'Communication', score: 7 }],
    key_strengths: 'Clear', areas_of_concern: '', additional_comments: '',
  }

  async function openDrawer(mode: 'panels' | 'feedback', tab: string) {
    const screen = await myTalentScreen({ role: 'hr_manager' })
    active = screen
    const { k } = screen
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
    const { InterviewToolsDrawer } = require('../../components/domain/talent/recruitment/interview-tools-drawer') as typeof import('../../components/domain/talent/recruitment/interview-tools-drawer')
    mock.method(recruitmentService, 'getPanels', (async () => [PANEL]) as never)
    mock.method(recruitmentService, 'getInterviewers', (async () => []) as never)
    mock.method(recruitmentService, 'getFeedback', (async () => [FEEDBACK]) as never)
    await screen.mount(
      k.h(InterviewToolsDrawer, { open: true, mode, interviewId: null, jobs: [{ id: '3', title: 'Mathematics Teacher' }], candidates: [{ id: '5', name: 'Meera Shah' }], onClose: () => undefined, onSaved: () => undefined } as never),
      80,
      'hr_manager',
    )
    const tabButton = k.all('[role="tab"]').find((node) => textOf(node) === tab)
    assert.ok(tabButton, `the ${tab} tab is drawn`)
    await k.click(tabButton)
    await k.tick(120)
    const dialog = k.one('[role="dialog"]') as HTMLElement
    assert.ok(dialog, 'the drawer is open')
    const dialogText = () => textOf(dialog)
    const choose = async (label: string, option: string) => {
      const trigger = Array.from(dialog.querySelectorAll('button[role="combobox"]')).find((node) => node.getAttribute('aria-label') === label)
      assert.ok(trigger, `the "${label}" filter is drawn`)
      await k.click(trigger)
      await k.tick(20)
      const found = k.all('[role="option"]').find((node) => textOf(node) === option)
      assert.ok(found, `"${option}" is offered`)
      await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
      await k.tick(220)
    }
    const press = async (label: string) => {
      const button = Array.from(dialog.querySelectorAll('button')).find((node) => textOf(node) === label)
      assert.ok(button, `a "${label}" button in the drawer`)
      await k.click(button)
      await k.tick(40)
    }
    return { k, dialog, dialogText, choose, press }
  }

  it('View Panels: the search and Status (All, Available, Active, Assigned, Inactive); a status narrows the list and Clear filters brings it back', async () => {
    const d = await openDrawer('panels', 'View Panels')
    const row = d.dialog.querySelector('[role="group"][aria-label="Panel filters"]')
    assert.ok(row, 'the row is drawn inside the drawer')
    assert.deepEqual(combos(row), ['Status'])
    assert.equal((row.querySelector('input') as HTMLInputElement).getAttribute('aria-label'), 'Search panels')
    assert.ok(!Array.from(d.dialog.querySelectorAll('button')).some((node) => (node.getAttribute('aria-label') ?? '').startsWith('More filters')), 'no More filters inside a drawer')
    assert.ok(d.dialogText().includes('Senior Engineering Panel'))
    assert.equal(Array.from(d.dialog.querySelectorAll('button')).some((node) => textOf(node) === 'Clear filters'), false)

    await d.choose('Status', 'Inactive')
    assert.ok(!d.dialogText().includes('Senior Engineering Panel'), 'the panel is hidden by the status')
    await d.press('Clear filters')
    assert.ok(d.dialogText().includes('Senior Engineering Panel'), 'and is back after Clear filters')
  })

  it('View Panels: the search narrows the list once typing pauses', async () => {
    const d = await openDrawer('panels', 'View Panels')
    const box = d.dialog.querySelector('input[aria-label="Search panels"]') as HTMLInputElement
    await typeInto(d.k, box, 'zzz')
    await d.k.tick(450)
    assert.ok(!d.dialogText().includes('Senior Engineering Panel'))
    await d.press('Clear filters')
    assert.equal((d.dialog.querySelector('input[aria-label="Search panels"]') as HTMLInputElement).value, '')
    assert.ok(d.dialogText().includes('Senior Engineering Panel'))
  })

  it('View Feedback: the search and Status (All, Submitted, Approved, Draft, Rejected, Hired); a status narrows the list', async () => {
    const d = await openDrawer('feedback', 'View Feedback')
    const row = d.dialog.querySelector('[role="group"][aria-label="Feedback filters"]')
    assert.ok(row, 'the row is drawn inside the drawer')
    assert.deepEqual(combos(row), ['Status'])
    assert.equal((row.querySelector('input') as HTMLInputElement).getAttribute('aria-label'), 'Search feedback')
    assert.ok(!Array.from(d.dialog.querySelectorAll('button')).some((node) => (node.getAttribute('aria-label') ?? '').startsWith('More filters')), 'no More filters inside a drawer')
    assert.ok(d.dialogText().includes('Meera Shah'))

    await d.choose('Status', 'Draft')
    assert.ok(!d.dialogText().includes('Meera Shah'), 'a submitted form is not a draft')
    await d.choose('Status', 'Submitted')
    assert.ok(d.dialogText().includes('Meera Shah'))
  })

  const combos = (group: Element | null) => Array.from(group?.querySelectorAll('button[role="combobox"]') ?? []).map((node) => node.getAttribute('aria-label'))
})
