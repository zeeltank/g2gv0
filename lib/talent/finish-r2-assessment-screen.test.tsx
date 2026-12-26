/**
 * Recruitment > Candidate assessments, the real screen against a fake back end (Talent round 2, 25 Dec 2026, track B). Only the service calls are replaced.
 *
 * Pinned:
 *   - "New exam template" lists the ORGANISATION'S OWN job roles (not the global catalogue), searchable and grouped by department, each saying "N competencies mapped" or "No competencies
 *     mapped"; a role that already has a template is shown with that said and cannot be chosen;
 *   - the chosen role says what its exam stands on in one plain sentence - and the skills-catalogue path is never blocked: a role with no competencies mapped can still be saved;
 *   - the competencies the role requires and the level each needs are previewed read-only, with a link to Role Requirements only where the profile can open it;
 *   - a failed load of the roles is said, with Try again (it used to become an empty list); an older server's answer (no counts) still works and claims nothing;
 *   - the template card says what it stands on today and how many postings can use it; the Send dialog says how each candidate's paper will be written;
 *   - Results has a Fit column ("78%", or a dash) and pages 50 rows at a time ("Showing 1-50 of 120", Previous, Next), starting again at page 1 when a filter changes;
 *   - the assessment detail shows, per competency, the level reached against the level the role requires, in the organisation's words and never by the bar alone.
 *
 * Everything comes in through `require`, like lib/competency/cmB-candidate-assessments-home.test.tsx.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { DEFAULT_LEVEL_NAMES } from '../competency/proficiency-scale'
import { menuRow } from '../screen-access/fake-server'
import { cleanup, harness, waitFor } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const FRAMEWORK = '/module/capability-intelligence/competency-framework'

const ROLES = [
  { id: 101, jobrole: 'Accountant', department: 'Finance', competency_count: 2, catalogue_linked: false, strategy: 'competency', open_postings: 2, has_template: false },
  { id: 102, jobrole: 'Clerk', department: 'Finance', competency_count: 0, catalogue_linked: true, strategy: 'catalogue', open_postings: 0, has_template: true },
  { id: 103, jobrole: 'Ghost', department: 'Operations', competency_count: 0, catalogue_linked: false, strategy: 'none', open_postings: 0, has_template: false },
  { id: 104, jobrole: 'Nurse', department: null, competency_count: 1, catalogue_linked: true, strategy: 'competency', open_postings: 0, has_template: false },
  { id: 105, jobrole: 'Cashier', department: 'Finance', competency_count: 0, catalogue_linked: true, strategy: 'catalogue', open_postings: 1, has_template: false },
]

const REQUIREMENTS = [
  { id: 1, competency_id: 501, competency_name: 'General Ledger', competency_code: null, required_proficiency: 4, is_mandatory: true },
  { id: 2, competency_id: 502, competency_name: 'Financial Reporting', competency_code: null, required_proficiency: 3, is_mandatory: false },
]

const reportRow = (id: number, extra: Record<string, unknown> = {}) => ({
  id, application_id: id + 100, candidate: `Candidate ${id}`, email: `c${id}@example.test`, job_title: 'Accountant', blueprint: 'Hiring exam', test_types: ['aptitude'],
  status: 'graded', score: 16, max_score: 20, pass_mark: 10, qualified: true, invited_by: 'Hema Rao', invited_at: '2026-12-01 10:00:00', graded_at: '2026-12-02 11:00:00', ...extra,
})

const BLUEPRINT = {
  id: 9, department_id: null, jobrole_id: 101, jobrole: 'Accountant', department_name: 'Finance', title: 'Hiring exam', test_types: ['aptitude'], question_count: 10, total_marks: 100,
  qualification_marks: 40, time_limit_minutes: 45, is_active: true,
}

interface Options {
  roles?: unknown[] | (() => Promise<{ status: number; data: unknown[] }>)
  requirements?: unknown[] | (() => Promise<{ status: number; data: unknown[] }>)
  frameworkRow?: boolean
  report?: Record<string, unknown>
  blueprints?: unknown[]
  invitable?: unknown[]
  result?: unknown
}

async function mountScreen(options: Options = {}) {
  const t = await harness({
    pathname: '/module/talent-management/recruitment',
    configure: (server) => {
      server.state.menu = [
        menuRow(1, 'Home', '/dashboard'),
        ...(options.frameworkRow ? [menuRow(2, 'Competency Management', '/module/capability-intelligence', [menuRow(3, 'Competency Framework', FRAMEWORK)])] : []),
      ]
    },
  })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { roleRequirementsService } = require('../../services/competency/role-requirements') as typeof import('../../services/competency/role-requirements')
  const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')

  const calls = { reports: [] as Array<Record<string, unknown> | undefined>, roles: 0, requirements: [] as number[], invites: 0 }
  const report = options.report ?? {
    status: 1, data: [reportRow(1, { fit_percent: 78.4, strategy: 'competency' }), reportRow(2)],
    summary: { total: 2, invited: 0, started: 0, submitted: 0, graded: 2, passed: 2, failed: 0, avg_percent: 80 }, jobs: [], statuses: ['graded'],
  }

  mock.method(recruitmentService, 'getCandidateAssessments', (async (params?: Record<string, unknown>) => { calls.reports.push(params); return report }) as never)
  mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({ status: 1, data: options.blueprints ?? [BLUEPRINT], test_types: { aptitude: 'Aptitude' } })) as never)
  mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: options.invitable ?? [] })) as never)
  mock.method(recruitmentService, 'getAssessment', (async () => options.result ?? null) as never)
  mock.method(recruitmentService, 'getAssessmentJobRoles', (async () => {
    calls.roles++
    if (typeof options.roles === 'function') return options.roles()
    return { status: 1, data: options.roles ?? ROLES, total: (options.roles ?? ROLES).length }
  }) as never)
  mock.method(roleRequirementsService, 'list', (async (_context: unknown, roleId: number) => {
    calls.requirements.push(roleId)
    if (typeof options.requirements === 'function') return options.requirements()
    return { status: 1, data: options.requirements ?? REQUIREMENTS }
  }) as never)

  await t.mount(t.k.h(CmCandidateAssessments, null))
  await waitFor(t.k, () => text(t).includes('Candidate assessments'), 'the screen', 200)
  await t.k.tick(300)

  return { ...t, calls }
}

type Mounted = Awaited<ReturnType<typeof mountScreen>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')

async function openNewTemplate(t: Mounted) {
  await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Exam templates'))!)
  await t.k.tick(40)
  await t.k.click(t.k.withText('New template')!)
  await t.k.tick(60)
}

const rolePicker = (t: Mounted) => t.k.all('button').find((b) => b.getAttribute('role') === 'combobox' && b.getAttribute('aria-label') === 'Job role')!

async function chooseRole(t: Mounted, name: string) {
  await t.k.click(rolePicker(t))
  await t.k.tick(20)
  const option = t.k.all('[role="option"]').find((o) => o.textContent?.includes(name))
  assert.ok(option, `the option ${name}`)
  await t.k.click(option)
  await t.k.tick(60)
}

async function typeInto(t: Mounted, input: HTMLElement, value: string) {
  await t.k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(t.k.w.HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, value)
    input.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
  })
}

describe('New exam template: the job roles come from the organisation\'s own library', () => {
  it('lists them grouped by department, each saying what an exam for it can stand on, and does not let a role that already has a template be chosen again', async () => {
    const t = await mountScreen()
    await openNewTemplate(t)
    assert.equal(t.calls.roles, 1, 'read once, when the dialog opened')

    await t.k.click(rolePicker(t))
    await t.k.tick(20)

    const groups = t.k.all('[role="listbox"] [role="group"]').map((g) => g.getAttribute('aria-label'))
    assert.deepEqual(groups, ['Finance', 'Operations', 'No department'])

    const options = t.k.all('[role="option"]').map((o) => (o.textContent ?? '').replace(/\s+/g, ' ').trim())
    assert.deepEqual(options, [
      'Accountant2 competencies mapped',
      'CashierNo competencies mapped',
      'ClerkAlready has a template. Edit that one.No competencies mapped',
      'GhostNo competencies mapped',
      'Nurse1 competency mapped',
    ])

    // the one with a template cannot be chosen: nothing changes
    const clerk = t.k.all('[role="option"]').find((o) => o.textContent?.startsWith('Clerk'))!
    assert.equal(clerk.getAttribute('aria-disabled'), 'true')
    await t.k.click(clerk)
    await t.k.tick(20)
    assert.ok(t.k.one('[role="listbox"]'), 'the list stays open')
    assert.equal(rolePicker(t).textContent?.includes('Clerk'), false)
  })

  it('narrows the list as you type, by role name or department', async () => {
    const t = await mountScreen()
    await openNewTemplate(t)
    await t.k.click(rolePicker(t))
    await t.k.tick(20)

    const search = t.k.one('input[aria-label="Search job roles by name or department"]') as HTMLInputElement
    await typeInto(t, search, 'oper')
    assert.deepEqual(t.k.all('[role="option"]').map((o) => o.textContent?.startsWith('Ghost')), [true], 'the department Operations')

    await typeInto(t, search, 'zzz')
    assert.ok(text(t).includes('No job role matches.'))
  })

  it('says what the exam for the chosen role stands on, and never blocks the skills-catalogue path', async () => {
    const t = await mountScreen()
    await openNewTemplate(t)

    await chooseRole(t, 'Accountant')
    assert.ok(text(t).includes("The exam is built from this role's competencies."), 'competencies mapped')

    await chooseRole(t, 'Cashier')
    assert.ok(text(t).includes('This role has no competencies mapped yet, so the exam is written from the skills catalogue. Map them in Role Requirements to anchor the exam on them.'))
    const create = t.k.withText('Create template') as HTMLButtonElement
    assert.equal(create.disabled, false, 'a role with no competencies can still be saved: its exam comes from the catalogue')

    await chooseRole(t, 'Ghost')
    assert.ok(text(t).includes('This role has neither competencies nor a skills-catalogue link, so no exam can be written for it.'))
  })

  it('previews the competencies the role requires and the level each needs, read-only, with a link to Role Requirements for a profile that can open it', async () => {
    const t = await mountScreen({ frameworkRow: true })
    await openNewTemplate(t)
    await chooseRole(t, 'Accountant')
    await waitFor(t.k, () => text(t).includes('General Ledger'), 'the requirements', 100)

    assert.deepEqual(t.calls.requirements, [101], 'read from the Role Requirements list of THIS role')
    assert.ok(text(t).includes('What this role requires'))
    assert.ok(text(t).includes(`Needs level 4, ${DEFAULT_LEVEL_NAMES[4]}`), 'the organisation\'s words for the level')
    assert.ok(text(t).includes('Mandatory'))
    assert.ok(text(t).includes('Financial Reporting'))

    const link = t.k.all('a').find((a) => a.textContent?.includes('Open Role Requirements'))
    assert.ok(link, 'the link is there')
    assert.match(link.getAttribute('href') ?? '', /competency-framework\?.*tab=requirements.*role_id=101/)
    assert.equal(link.getAttribute('target'), '_blank', 'a new tab: the draft template is not lost')
  })

  it('has no link, only plain words, for a profile that cannot open Role Requirements', async () => {
    const t = await mountScreen({ frameworkRow: false })
    await openNewTemplate(t)
    await chooseRole(t, 'Accountant')
    await waitFor(t.k, () => text(t).includes('General Ledger'), 'the requirements', 100)

    assert.equal(t.k.all('a').some((a) => a.textContent?.includes('Role Requirements')), false)
    assert.ok(text(t).includes('Role Requirements is where these are set.'))
  })

  it('says so when no competency is mapped to the role, and says when the requirements could not be read, with Try again', async () => {
    let fail = true
    const t = await mountScreen({
      requirements: async () => {
        if (fail) throw new Error('boom')
        return { status: 1, data: [] }
      },
    })
    await openNewTemplate(t)
    await chooseRole(t, 'Accountant')
    await waitFor(t.k, () => text(t).includes('could not be loaded'), 'the failure', 100)
    assert.equal(text(t).includes('No competencies are mapped to this role yet.'), false, 'a failed read is not an empty list')

    fail = false
    await t.k.click(t.k.withText('Try again')!)
    await waitFor(t.k, () => text(t).includes('No competencies are mapped to this role yet.'), 'the empty answer', 100)
  })

  it('says a failed load of the roles and offers Try again, instead of an empty list', async () => {
    let attempt = 0
    const t = await mountScreen({
      roles: async () => {
        attempt++
        if (attempt === 1) throw new Error('The server did not answer.')
        return { status: 1, data: ROLES }
      },
    })
    await openNewTemplate(t)

    assert.ok(text(t).includes('The job roles could not be loaded. The server did not answer.'))
    await t.k.click(t.k.withText('Try again')!)
    await t.k.tick(60)
    assert.equal(text(t).includes('The job roles could not be loaded.'), false)

    await t.k.click(rolePicker(t))
    await t.k.tick(20)
    assert.equal(t.k.all('[role="option"]').length, 5)
  })

  it('still works against an older server\'s answer (no counts) and claims nothing about it', async () => {
    const t = await mountScreen({ roles: [{ id: 7, jobrole: 'Data analyst', sector: 'IT', track: 'Analytics' }] })
    await openNewTemplate(t)
    await chooseRole(t, 'Data analyst')

    const option = text(t)
    assert.equal(option.includes('No competencies mapped'), false, 'not known is not none')
    assert.equal(option.includes('The exam is built from'), false)
    assert.equal(option.includes('so the exam is written from the skills catalogue'), false)
    assert.equal(option.includes('so no exam can be written'), false)
    assert.equal((t.k.withText('Create template') as HTMLButtonElement).disabled, false)
  })
})

describe('the template cards and the Send dialog say how a paper will be written', () => {
  it('says what each template stands on today and how many postings can use it', async () => {
    const t = await mountScreen({
      blueprints: [
        { ...BLUEPRINT, id: 1, jobrole: 'Accountant', strategy_today: 'competency', competency_count: 5, open_postings: 3 },
        { ...BLUEPRINT, id: 2, jobrole: 'Clerk', title: 'Clerk exam', strategy_today: 'catalogue', competency_count: 0, open_postings: 0 },
        { ...BLUEPRINT, id: 3, jobrole: 'Old', title: 'Older template' },
      ],
    })
    await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Exam templates'))!)
    await t.k.tick(40)

    const body = text(t)
    assert.ok(body.includes("Built from the role's 5 competencies"))
    assert.ok(body.includes('3 postings use this role'))
    assert.ok(body.includes('Built from the skills catalogue'))
    assert.ok(body.includes('No posting uses this role, so candidates are not matched to this template automatically'))
    // the third template came from an older server: it says nothing it was not told
    const older = t.k.all('div').find((d) => d.className.includes('rounded-lg') && d.textContent?.includes('Older template'))!
    assert.equal(older.textContent?.includes('Built from'), false)
    assert.equal(older.textContent?.includes('posting'), false)
  })

  it('says, for each candidate, how their paper will be written', async () => {
    const t = await mountScreen({
      blueprints: [{ ...BLUEPRINT, id: 9, strategy_today: 'competency', competency_count: 2, open_postings: 1 }],
      invitable: [{ id: 5, name: 'Meera Shah', email: 'meera@example.test', status: 'Assessment', applied_date: null, job_id: 3, job_title: 'Accountant', has_assessment: false, assessment_status: null, jobrole_id: 101, blueprint_id: 9, blueprint_title: 'Hiring exam', blocked_reason: null }],
    })
    await t.k.click(t.k.withText('Send assessment')!)
    await t.k.tick(400)

    assert.ok(text(t).includes('Meera Shah'))
    assert.ok(text(t).includes("Built from the role's 2 competencies"))
  })
})

describe('Results: the Fit column and the pager', () => {
  const page = (n: number, last: number, total: number) => ({
    status: 1,
    data: Array.from({ length: 50 }, (_, i) => reportRow(n * 100 + i, i === 0 ? { fit_percent: 78.4, strategy: 'competency' } : {})),
    summary: { total, invited: 0, started: 0, submitted: 0, graded: total, passed: total, failed: 0, avg_percent: 80 }, jobs: [], statuses: ['graded'],
    pagination: { page: n, per_page: 50, total, last_page: last },
  })

  it('has a Fit column: a whole percent where there is a fit, a dash where there is none, with the help in a tooltip', async () => {
    const t = await mountScreen()
    await waitFor(t.k, () => text(t).includes('Candidate 1'), 'the rows', 100)

    const header = t.k.all('th').find((th) => th.textContent?.trim() === 'Fit')
    assert.ok(header, 'a Fit column')
    assert.equal(header.querySelector('span')?.getAttribute('title'), "How closely the candidate's competency levels match what the role requires")

    const cells = t.k.all('tbody tr').map((row) => Array.from(row.querySelectorAll('td')).map((td) => td.textContent?.trim()))
    assert.equal(cells.length, 2)
    assert.ok(cells[0].includes('78%'), 'the decided paper shows its fit')
    assert.ok(cells[1].includes('—'), 'a row with no fit shows a dash, not 0%')
    assert.equal(cells[1].includes('0%'), false)
  })

  it('pages 50 rows at a time with a total, and Next and Previous ask the server for the other pages', async () => {
    const pages: Record<number, Record<string, unknown>> = { 1: page(1, 3, 120), 2: page(2, 3, 120) }
    const t = await mountScreen({ report: pages[1] })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
    mock.method(recruitmentService, 'getCandidateAssessments', (async (params?: Record<string, unknown>) => { t.calls.reports.push(params); return pages[(params?.page as number) ?? 1] }) as never)

    await waitFor(t.k, () => text(t).includes('Showing 1-50 of 120'), 'the first page', 100)
    assert.ok(text(t).includes('Page 1 of 3'))
    assert.equal((t.k.withText('Previous') as HTMLButtonElement).disabled, true, 'no page before the first')
    assert.equal(t.calls.reports[0]?.per_page, 50)

    await t.k.click(t.k.withText('Next')!)
    await t.k.tick(400)
    assert.equal(t.calls.reports.at(-1)?.page, 2, 'the second page was asked for')
    assert.ok(text(t).includes('Showing 51-100 of 120'))
    assert.equal((t.k.withText('Previous') as HTMLButtonElement).disabled, false)

    // a filter starts again at page 1
    await typeInto(t, t.k.one('input[aria-label="Search candidate, email or position"]')!, 'meera')
    // two waits, because the fake page flushes a React update only when a wait ends: the filter row sends the search once typing pauses (300 ms), then the screen's own 250 ms debounce asks the server
    await t.k.tick(400)
    await t.k.tick(400)
    assert.equal(t.calls.reports.at(-1)?.page, 1, 'a new search starts again at page 1')
    assert.equal(t.calls.reports.at(-1)?.search, 'meera')
  })

  it('draws no pager for a single page, and for a server that sends no pagination', async () => {
    const t = await mountScreen()
    await waitFor(t.k, () => text(t).includes('Candidate 1'), 'the rows', 100)
    assert.equal(t.k.withText('Next'), null)
    assert.equal(t.k.withText('Previous'), null)
    assert.ok(text(t).includes('2 of 2') || text(t).includes('Showing 1-2 of 2'), 'still says how many')
  })
})

describe('the assessment detail: each competency against what the role requires', () => {
  const RESULT = {
    id: 1, status: 'graded', title: 'Accountant - hiring assessment', score: 16, max_score: 20, percent: 80, qualification_marks: 10, qualified: true,
    invited_at: '2026-12-01 10:00:00', submitted_at: '2026-12-02 10:00:00', graded_at: '2026-12-02 11:00:00', expires_at: null, link_used: true,
    fit_percent: 78.4, strategy: 'competency', answers: [],
    competencies: [
      { competency_id: 501, name: 'General Ledger', required_level: 4, level: 3, score_percent: 66.7, measured_items: 2, is_mandatory: true },
      { competency_id: 502, name: 'Financial Reporting', required_level: 3, level: 5, score_percent: 100, measured_items: 1, is_mandatory: false },
      { competency_id: 503, name: 'Tax Compliance', required_level: 3, level: null, score_percent: null, measured_items: 0, is_mandatory: false },
    ],
  }

  async function openDetail(t: Mounted) {
    await waitFor(t.k, () => text(t).includes('Candidate 1'), 'the rows', 100)
    await t.k.click(t.k.all('tbody tr')[0])
    await t.k.tick(120)
  }

  it('shows the level reached, the level required, and a verdict in words, with the fit', async () => {
    const t = await mountScreen({ result: RESULT })
    await openDetail(t)

    const rows = t.k.all('[data-testid="competency-row"]')
    assert.equal(rows.length, 3)
    const words = rows.map((r) => (r.textContent ?? '').replace(/\s+/g, ' '))

    assert.ok(words[0].includes('General Ledger') && words[0].includes('Mandatory'))
    assert.ok(words[0].includes(`Level 3, ${DEFAULT_LEVEL_NAMES[3]}. Below the requirement.`))
    assert.ok(words[0].includes(`The role needs level 4, ${DEFAULT_LEVEL_NAMES[4]}`))
    assert.ok(words[1].includes(`Level 5, ${DEFAULT_LEVEL_NAMES[5]}. Meets the requirement.`))
    assert.ok(words[2].includes('Not measured yet. Not measured yet.'), 'no marks yet is not a zero')
    assert.ok(words[2].includes('No marks yet'))

    assert.ok(text(t).includes('Fit to the role 78%'))
    // never by the bar alone: the bar has its own text alternative
    const meter = rows[0].querySelector('[role="meter"]')
    assert.ok(meter)
    assert.match(meter.getAttribute('aria-label') ?? '', /General Ledger: Level 3/)
  })

  it('says why a paper written from the skills catalogue has no competency result, and draws nothing for a server that does not send one', async () => {
    const catalogue = await mountScreen({ result: { ...RESULT, strategy: 'catalogue', fit_percent: null, competencies: [] } })
    await openDetail(catalogue)
    assert.ok(text(catalogue).includes('This paper was written from the skills catalogue, so it has no result per competency.'))
    assert.equal(catalogue.k.all('[data-testid="competency-row"]').length, 0)
    await cleanup()

    const older = await mountScreen({ result: { ...RESULT, strategy: undefined, fit_percent: undefined, competencies: undefined } })
    await openDetail(older)
    assert.equal(older.k.all('[data-testid="competency-row"]').length, 0)
    assert.equal(text(older).includes('skills catalogue, so it has no result'), false, 'nothing is claimed about a paper whose strategy is not known')
    assert.ok(text(older).includes('16'), 'the score is still there')
  })
})
