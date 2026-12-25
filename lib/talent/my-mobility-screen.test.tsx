/**
 * "INTERNAL JOBS" FOR AN EMPLOYEE, THROUGH ITS HOOKS (21 Dec 2026, frontend track 2).
 *
 * The real Mobility screen entry is rendered in a fake browser against a fake Laravel (only `fetch` is replaced), as an employee and as HR. Pinned:
 *   - an employee gets Internal jobs and none of the management controls, and the screen never asks for the endpoints that hold other people's data;
 *   - the jobs list shows what the server sent (open jobs only), searches, filters by department, and keeps the people a job names to the ones a candidate needs;
 *   - Apply is one click, an optional note and a confirm; the request names no one but the signed-in person; the screen then shows the application;
 *   - a refusal stays in the form; an application already made, or a job past its closing date, offers no Apply;
 *   - "My applications" and "My career moves" show only the caller's own rows, read only, and every list has its loading, empty and failed state.
 * HR gets the management centre, unchanged.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, waitFor } from '../screen-access/harness'
import {
  ME,
  buttonNamed,
  callsTo,
  created,
  mobilityList,
  mountScreen,
  ok,
  pageText,
  refused,
  tabNamed,
  textOf,
  typeInto,
  type Answerer,
  type Call,
} from './my-test-kit'

afterEach(cleanup)

const OTHER = 99

const job = (over: Record<string, unknown>) => ({
  id: 1,
  job_id: 'INT-2026-001',
  title: 'A job',
  department_id: 3,
  department: 'Finance',
  location: 'Surat',
  grade: 'G5',
  job_type: 'Permanent',
  posted_on: '2026-12-01',
  deadline: '2099-12-31',
  hiring_manager_id: 63,
  hiring_manager_name: 'Hema Rao',
  current_incumbent: 'Ravi Patel',
  vacancies: 2,
  relocation_required: 'No',
  description: null,
  status: 'Open',
  applications_count: 4,
  ...over,
})

const ACCOUNTANT = job({ id: 11, job_id: 'INT-2026-011', title: 'Senior Accountant', description: 'Own the month-end close.\nReport to the finance head.' })
const TEACHER = job({ id: 12, job_id: 'INT-2026-012', title: 'Maths Teacher', department: 'Academics', location: 'Ahmedabad', grade: 'T2', hiring_manager_name: 'Meera Shah' })
const LAPSED = job({ id: 13, job_id: 'INT-2026-013', title: 'Library Assistant', department: 'Academics', location: 'Surat', grade: 'T1', deadline: '2020-01-31' })
const IN_REVIEW = job({ id: 14, job_id: 'INT-2026-014', title: 'Hidden In Review Job', status: 'In Review' })

const application = (over: Record<string, unknown>) => ({
  id: 5,
  job_posting_id: 12,
  user_id: ME,
  applied_on: '2026-12-10',
  status: 'Screening',
  remarks: 'Keen to move',
  job: TEACHER,
  applicant: { id: ME, name: 'Test Person', employee_no: 'E-28', email: 'person@example.test', initials: 'TP', department: 'Finance', designation: 'Accountant', image: null },
  ...over,
})

const transfer = (over: Record<string, unknown>) => ({
  id: 31,
  user_id: ME,
  from_department_id: 3,
  from_department: 'Finance',
  to_department_id: 4,
  to_department: 'Academics',
  from_jobrole: 'Accountant',
  to_jobrole: 'Bursar',
  effective_date: '2027-02-01',
  status: 'Pending',
  remarks: null,
  employee: { id: ME, name: 'Test Person', employee_no: 'E-28', initials: 'TP', department: 'Finance', designation: 'Accountant', image: null },
  approval: { pending: true, step_name: 'Department head sign-off', approver_role: 'department_head', step: 1, of: 2 },
  ...over,
})

const promotion = (over: Record<string, unknown>) => ({
  id: 41,
  user_id: ME,
  current_grade: 'G5',
  proposed_grade: 'G6',
  current_designation: 'Accountant',
  proposed_designation: 'Senior Accountant',
  effective_date: '2026-04-01',
  status: 'Completed',
  remarks: null,
  employee: { id: ME, name: 'Test Person', employee_no: 'E-28', initials: 'TP', department: 'Finance', designation: 'Accountant', image: null },
  ...over,
})

interface World {
  jobs?: unknown[]
  applications?: unknown[]
  transfers?: unknown[]
  promotions?: unknown[]
  /** Answers that replace the default for `METHOD /path-suffix`. */
  on?: Record<string, (call: Call) => ReturnType<Answerer>>
}

/** A Laravel stand-in with the mobility endpoints an employee may read. Applying adds an application, as the real one does. */
function mobilityServer(world: World = {}): Answerer {
  const jobs = world.jobs ?? [ACCOUNTANT, TEACHER, LAPSED, IN_REVIEW]
  const applications = [...(world.applications ?? [])]
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    const custom = world.on?.[key]
    if (custom) return custom(call)
    if (key === 'GET /mobility/jobs') return mobilityList(jobs)
    if (key === 'GET /mobility/applications') return mobilityList(applications)
    if (key === 'GET /mobility/transfers') return mobilityList(world.transfers ?? [])
    if (key === 'GET /mobility/promotions') return mobilityList(world.promotions ?? [])
    if (key === 'POST /mobility/applications') {
      applications.unshift(application({ id: 77, job_posting_id: Number(call.body?.job_posting_id), status: 'Applied', remarks: call.body?.remarks ?? null, applied_on: '2026-12-21', job: jobs.find((j) => (j as { id: number }).id === Number(call.body?.job_posting_id)) }))
      return created({ status: 1, message: 'Application submitted successfully', data: { id: 77 } })
    }
    return null
  }
}

const gate = () => (require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')).MobilityCenter

async function mountEmployee(world: World = {}) {
  const t = await mountScreen(gate, { answer: mobilityServer(world) })
  await waitFor(t.k, () => !pageText(t).includes('Loading'), 'the lists to load', 80)
  return t
}

async function openJob(t: Awaited<ReturnType<typeof mountEmployee>>, title: string) {
  const row = t.k.all('li button').find((button) => button.textContent?.includes(title))
  assert.ok(row, `${title} is on the list`)
  await t.k.click(row)
  await waitFor(t.k, () => t.k.one('[role="dialog"]') !== null, 'the job panel', 40)
  return t.k.one('[role="dialog"]') as HTMLElement
}

describe('who gets which screen', () => {
  it('gives an employee Internal jobs and none of the management controls', async () => {
    const t = await mountEmployee()
    const text = pageText(t)
    assert.ok(text.includes('Internal jobs'))
    for (const name of ['Open jobs', 'My applications', 'My career moves']) assert.ok(tabNamed(t, name), `the tab "${name}"`)
    assert.equal(t.k.all('[role="tab"]').length, 3, 'three tabs and no more')
    for (const word of ['Transfers', 'Promotions', 'Succession', 'Talent pool', 'Create New', 'Approvals', 'Export']) {
      assert.ok(!new RegExp(word, 'i').test(text), `no "${word}" for an employee`)
    }
  })

  it('never asks for the endpoints that hold other people\'s data: the filter lists, the overview, succession and talent pools', async () => {
    const t = await mountEmployee()
    for (const path of ['/mobility/filters', '/mobility/overview', '/mobility/successions', '/mobility/pools']) {
      assert.equal(callsTo(t, 'GET', path).length, 0, `${path} is not read by an employee screen`)
    }
    assert.ok(callsTo(t, 'GET', '/mobility/jobs').length >= 1)
  })

  it('gives HR the management centre, and no employee screen', async () => {
    const t = await mountScreen(gate, {
      role: 'hr_manager',
      answer: (call) => {
        const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
        if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: { departments: [], employees: [], jobroles: [], locations: [], grades: [], job_types: [] } })
        if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: { kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 }, charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] } } })
        if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])
        return null
      },
    })
    await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center'), 'the management centre', 80)
    const text = pageText(t)
    assert.ok(text.includes('Create New'), 'HR can still create')
    assert.ok(/Succession/.test(text), 'HR still has succession')
    assert.equal(t.k.all('[role="tab"]').some((tab) => tab.textContent?.trim() === 'My applications'), false, 'and no employee tab')
  })
})

describe('the open jobs', () => {
  it('lists the open jobs the server sent, with where and what grade, the closing day and who has applied; the people a job names stay out', async () => {
    const t = await mountEmployee({ applications: [application({})] })
    const text = pageText(t)
    assert.ok(text.includes('Senior Accountant') && text.includes('Maths Teacher') && text.includes('Library Assistant'))
    assert.ok(!text.includes('Hidden In Review Job'), 'a job that is not open is not offered, whatever the server sent')
    assert.ok(text.includes('Finance · Surat · G5'), 'department, place and grade')
    assert.ok(text.includes('Closes 31 Dec 2099'), 'the closing day, as a person writes it')
    assert.ok(text.includes('3 open jobs'), 'the count is the number of jobs on the page')
    const teacherRow = t.k.all('li button').find((button) => button.textContent?.includes('Maths Teacher'))
    assert.ok(teacherRow?.textContent?.includes('You applied'), 'a job already applied for says so on the list')
    const accountantRow = t.k.all('li button').find((button) => button.textContent?.includes('Senior Accountant'))
    assert.ok(!accountantRow?.textContent?.includes('You applied'))
    assert.ok(!text.includes('Ravi Patel'), 'the person whose job it is is not named')
    assert.ok(!/\b4 (applications|applicants)\b/i.test(text), 'nor how many others applied')
  })

  it('asks for open jobs only, in the biggest page the server allows, and names no other person', async () => {
    const t = await mountEmployee()
    const call = callsTo(t, 'GET', '/mobility/jobs')[0]
    assert.equal(call.query.get('status'), 'Open')
    assert.equal(call.query.get('per_page'), '200')
  })

  it('searches by title, department or place (once typing pauses), says how many are shown, and offers a way back through "Clear filters"', async () => {
    const t = await mountEmployee()
    const box = t.k.one('input[type="search"]')!
    assert.equal(box.getAttribute('aria-label'), 'Search jobs', 'the box is named for a screen reader')
    assert.equal(buttonNamed(t, 'Clear filters'), null, 'nothing is filtered: nothing to clear')
    await typeInto(t, box, 'teacher')
    await t.k.tick(400)
    let text = pageText(t)
    assert.ok(text.includes('Maths Teacher') && !text.includes('Senior Accountant'))
    assert.ok(text.includes('Showing 1 of 3 open jobs'))

    await typeInto(t, box, 'ahmedabad')
    await t.k.tick(400)
    assert.ok(pageText(t).includes('Maths Teacher'), 'by place')

    await typeInto(t, box, 'zzzz')
    await t.k.tick(400)
    text = pageText(t)
    assert.ok(text.includes('No open job matches'))
    assert.equal(buttonNamed(t, 'Clear the search and department'), null, 'the empty state has no Clear of its own')
    const clear = buttonNamed(t, 'Clear filters')
    assert.ok(clear, 'a way back, drawn by the filter row')
    await t.k.click(clear!)
    await t.k.tick(400)
    assert.ok(pageText(t).includes('3 open jobs'))
    assert.equal((t.k.one('input[type="search"]') as HTMLInputElement).value, '')
    assert.equal(buttonNamed(t, 'Clear filters'), null, 'and it goes away again')
  })

  it('filters by department, with the departments taken from the jobs themselves', async () => {
    const t = await mountEmployee()
    const box = t.k.all('[role="combobox"]').find((c) => c.getAttribute('aria-label') === 'Department')
    assert.ok(box, 'the department choice is labelled')
    await t.k.click(box)
    await t.k.tick(30)
    const names = t.k.all('[role="option"]').map((option) => option.textContent?.trim())
    assert.deepEqual(names, ['All', 'Academics', 'Finance'], 'only departments an open job belongs to')
    const academics = t.k.all('[role="option"]').find((option) => option.textContent?.trim() === 'Academics')!
    await t.k.act(async () => { academics.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await t.k.tick(30)
    const text = pageText(t)
    assert.ok(text.includes('Maths Teacher') && text.includes('Library Assistant'))
    assert.ok(!text.includes('Senior Accountant'))
    assert.ok(text.includes('Showing 2 of 3 open jobs'))
    assert.equal(callsTo(t, 'GET', '/mobility/filters').length, 0, 'the department list did not come from the filters endpoint')
  })

  it('says so when nothing is open', async () => {
    const t = await mountEmployee({ jobs: [] })
    assert.ok(pageText(t).includes('No internal jobs are open right now'))
    assert.equal(t.k.all('input[type="search"]').length, 0, 'nothing to search')
  })

  it('shows a skeleton that names what it waits for while the jobs load, then the jobs', async () => {
    let release = () => {}
    const t = await mountScreen(gate, {
      answer: mobilityServer(),
      configure: (server) => { release = server.hold((call) => call.path.endsWith('/mobility/jobs')) },
    })
    await t.k.tick(30)
    const status = t.k.all('[role="status"]').find((node) => node.getAttribute('aria-busy') === 'true')
    assert.ok(status, 'a busy region is on the page')
    assert.ok((status.textContent ?? '').includes('Loading the open jobs'))
    assert.ok(!pageText(t).includes('Senior Accountant'), 'no rows before the answer')
    release()
    await waitFor(t.k, () => pageText(t).includes('Senior Accountant'), 'the jobs after the answer', 80)
    assert.equal(t.k.all('[aria-busy="true"]').length, 0, 'the skeleton is gone')
  })

  it('says what went wrong and offers Try again when the jobs cannot be loaded, and loads them when it is pressed', async () => {
    let attempts = 0
    const t = await mountScreen(gate, {
      answer: mobilityServer({ on: { 'GET /mobility/jobs': () => { attempts += 1; return attempts === 1 ? refused(500, 'Server Error') : mobilityList([ACCOUNTANT]) } } }),
    })
    await waitFor(t.k, () => pageText(t).includes('could not be loaded'), 'the failure', 80)
    assert.ok(pageText(t).includes('The open jobs could not be loaded. Server Error'))
    const retry = buttonNamed(t, 'Try again')
    assert.ok(retry, 'a fault can be retried')
    await t.k.click(retry!)
    await waitFor(t.k, () => pageText(t).includes('Senior Accountant'), 'the jobs after a retry', 80)
    assert.equal(attempts, 2)
  })

  it('does not offer Try again for a refusal', async () => {
    const t = await mountScreen(gate, { answer: mobilityServer({ on: { 'GET /mobility/jobs': () => refused(403, 'You do not have permission to perform this action.') } }) })
    await waitFor(t.k, () => pageText(t).includes('You do not have access'), 'the refusal', 80)
    assert.equal(buttonNamed(t, 'Try again'), null)
  })
})

describe('a job, and applying for it', () => {
  it('opens a panel with the facts of the job and the way to apply', async () => {
    const t = await mountEmployee()
    const panel = await openJob(t, 'Senior Accountant')
    const text = textOf(panel)
    assert.ok(text.includes('Senior Accountant'))
    assert.ok(text.includes('Hema Rao'), 'who is hiring')
    assert.ok(text.includes('1 Dec 2026') && text.includes('31 Dec 2099'), 'posted and closing days')
    assert.ok(text.includes('Own the month-end close.'), 'the description')
    assert.ok(!text.includes('Ravi Patel'), 'not the person whose job it is')
    assert.ok(buttonNamed(t, 'Apply for this job'))
  })

  it('applies as the signed-in person in one confirm, with the note, and then shows the application', async () => {
    const t = await mountEmployee()
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    assert.ok(pageText(t).includes('Apply for Senior Accountant?'), 'a confirm, not a silent send')
    assert.equal(callsTo(t, 'POST', '/mobility/applications').length, 0, 'nothing is sent by the first press')
    const label = t.k.all('label').find((l) => l.textContent === 'Note (optional)')
    assert.ok(label, 'the note box is labelled')
    const note = t.k.w.document.getElementById(label.getAttribute('for')!) as HTMLTextAreaElement
    await typeInto(t, note, 'I have six years in the finance team.')
    await t.k.click(buttonNamed(t, 'Send application')!)
    await waitFor(t.k, () => pageText(t).includes('Your application has been sent.') || pageText(t).includes('You applied'), 'the confirmation', 80)

    const posts = callsTo(t, 'POST', '/mobility/applications')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].body?.job_posting_id, 11)
    assert.equal(posts[0].body?.remarks, 'I have six years in the finance team.')
    assert.equal(String(posts[0].body?.user_id), String(ME), 'the person in the request is the signed-in one: the screen has no way to name anyone else')
    assert.ok(!('user_id_target' in (posts[0].body ?? {})))
    assert.equal(buttonNamed(t, 'Apply for this job'), null, 'no second Apply for the same job')

    await waitFor(t.k, () => callsTo(t, 'GET', '/mobility/applications').length >= 2, 'the applications to be read again', 40)
    await waitFor(t.k, () => /You applied on 21 Dec 2026/.test(pageText(t)), 'the application on the job panel', 80)
    assert.ok(pageText(t).includes('Applied'), 'with where it stands')
  })

  it('sends no note at all when none is typed, and Cancel sends nothing', async () => {
    const t = await mountEmployee()
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    await t.k.click(buttonNamed(t, 'Cancel')!)
    assert.equal(callsTo(t, 'POST', '/mobility/applications').length, 0)
    assert.ok(buttonNamed(t, 'Apply for this job'), 'back to where it was')

    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    await t.k.click(buttonNamed(t, 'Send application')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/applications').length === 1, 'the application', 40)
    const body = callsTo(t, 'POST', '/mobility/applications')[0].body ?? {}
    assert.equal(body.job_posting_id, 11)
    assert.ok(!('remarks' in body), 'an empty note is not sent')
  })

  it('keeps a refusal inside the form and sends nothing more', async () => {
    const t = await mountEmployee({ on: { 'POST /mobility/applications': () => refused(422, 'Applications are closed for this job posting') } })
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    await t.k.click(buttonNamed(t, 'Send application')!)
    await waitFor(t.k, () => t.k.all('[role="alert"]').length > 0, 'the refusal', 60)
    const alert = t.k.all('[role="alert"]').find((a) => a.textContent?.includes('Applications are closed'))
    assert.ok(alert, 'the server\'s own sentence, in the form')
    assert.ok(!pageText(t).includes('Your application has been sent.'))
    assert.ok(buttonNamed(t, 'Send application'), 'the form is still there to try again or cancel')
  })

  it('shows the application, not an error, when the server says it was already made', async () => {
    const t = await mountEmployee({ on: { 'POST /mobility/applications': () => refused(400, 'You have already applied for this job') } })
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    await t.k.click(buttonNamed(t, 'Send application')!)
    await waitFor(t.k, () => pageText(t).includes('Your application has been sent.'), 'the applied state', 60)
    assert.equal(t.k.all('[role="alert"]').length, 0)
  })

  it('offers no Apply for a job already applied for, and shows where the application stands', async () => {
    const t = await mountEmployee({ applications: [application({})] })
    const panel = await openJob(t, 'Maths Teacher')
    const text = textOf(panel)
    assert.ok(text.includes('You applied on 10 Dec 2026'))
    assert.ok(text.includes('Being screened'))
    assert.ok(text.includes('Keen to move'))
    assert.equal(buttonNamed(t, 'Apply for this job'), null)
  })

  it('offers no Apply once the closing day has passed, and says when it closed', async () => {
    const t = await mountEmployee()
    const panel = await openJob(t, 'Library Assistant')
    assert.ok(textOf(panel).includes('Applications for this job closed on 31 Jan 2020'))
    assert.equal(buttonNamed(t, 'Apply for this job'), null)
  })
})

describe('my applications', () => {
  it('lists only the caller\'s own applications with where each stands, and offers no withdraw', async () => {
    const t = await mountEmployee({
      applications: [
        application({}),
        application({ id: 6, job_posting_id: 11, status: 'Offered', remarks: null, job: ACCOUNTANT, applied_on: '2026-11-02' }),
        application({ id: 9, user_id: OTHER, job_posting_id: 12, status: 'Interviewing', remarks: 'Colleague secret note', applicant: { id: OTHER, name: 'Colleague Name' } }),
      ],
    })
    assert.ok(/My applications\s*\(2\)/.test(tabNamed(t, 'My applications')?.textContent ?? ''), 'the count is the caller\'s own')
    await t.k.click(tabNamed(t, 'My applications')!)
    const text = pageText(t)
    assert.ok(text.includes('Maths Teacher') && text.includes('Senior Accountant'))
    assert.ok(text.includes('Applied on 10 Dec 2026') && text.includes('Applied on 2 Nov 2026'))
    assert.ok(text.includes('Being screened') && text.includes('Offer made'), 'status in plain words')
    assert.ok(text.includes('Keen to move'))
    assert.ok(!text.includes('Colleague secret note') && !text.includes('Colleague Name') && !text.includes('Interview stage'), 'nobody else\'s application')
    assert.ok(text.includes('To withdraw an application, ask HR.'))
    assert.equal(t.k.all('button').some((b) => /withdraw/i.test(b.textContent ?? '')), false, 'the server lets only HR change an application, so no button for it')
  })

  it('says so, and points to the jobs, when there is no application', async () => {
    const t = await mountEmployee()
    await t.k.click(tabNamed(t, 'My applications')!)
    assert.ok(pageText(t).includes('You have not applied for an internal job yet'))
    const see = buttonNamed(t, 'See open jobs')
    assert.ok(see)
    await t.k.click(see!)
    assert.ok(t.k.one('input[type="search"][aria-label="Search jobs"]'), 'back on the jobs')
  })

  it('says what went wrong and offers Try again', async () => {
    let attempts = 0
    const t = await mountScreen(gate, { answer: mobilityServer({ on: { 'GET /mobility/applications': () => { attempts += 1; return attempts === 1 ? refused(500, 'Server Error') : mobilityList([application({})]) } } }) })
    await waitFor(t.k, () => pageText(t).includes('Maths Teacher'), 'the jobs', 80)
    await t.k.click(tabNamed(t, 'My applications')!)
    assert.ok(pageText(t).includes('Your applications could not be loaded. Server Error'))
    await t.k.click(buttonNamed(t, 'Try again')!)
    await waitFor(t.k, () => pageText(t).includes('Being screened'), 'the application after a retry', 80)
  })
})

describe('my career moves', () => {
  it('shows the caller\'s own transfers and promotions, newest first, read only, and nobody else\'s', async () => {
    const t = await mountEmployee({
      transfers: [transfer({}), transfer({ id: 32, user_id: OTHER, to_department: 'Colleague Department', to_jobrole: 'Colleague Role', employee: { id: OTHER, name: 'Colleague Name' } })],
      promotions: [promotion({})],
    })
    await t.k.click(tabNamed(t, 'My career moves')!)
    const text = pageText(t)
    assert.ok(text.includes('Transfer to Academics') && text.includes('Promotion to Senior Accountant'))
    assert.ok(text.includes('Bursar') && text.includes('Accountant'), 'the roles')
    assert.ok(text.includes('G5') && text.includes('G6'), 'the grades')
    assert.ok(text.includes('Takes effect') && text.includes('1 Feb 2027') && text.includes('1 Apr 2026'))
    assert.ok(text.indexOf('1 Feb 2027') < text.indexOf('1 Apr 2026'), 'the later one first')
    assert.ok(text.includes('Waiting for approval'), 'a pending move says so')
    assert.ok(text.includes('Waiting for: Department head sign-off (step 1 of 2)'), 'and who it is waiting for, by the step\'s name')
    assert.ok(!text.includes('department_head'), 'never the role key')
    assert.ok(!text.includes('Colleague'), 'nobody else\'s move')
    const panel = t.k.one('[role="tabpanel"]')!
    assert.equal(panel.querySelectorAll('button, input, select, textarea, a').length, 0, 'read only: nothing to press in the list')
  })

  it('says so when there is nothing on the record', async () => {
    const t = await mountEmployee()
    await t.k.click(tabNamed(t, 'My career moves')!)
    assert.ok(pageText(t).includes('No transfers or promotions on your record'))
  })

  it('shows one failure with Try again when either list cannot be read', async () => {
    const t = await mountEmployee({ on: { 'GET /mobility/promotions': () => refused(500, 'Server Error') } })
    await t.k.click(tabNamed(t, 'My career moves')!)
    assert.ok(pageText(t).includes('Your career moves could not be loaded. Server Error'))
    assert.ok(buttonNamed(t, 'Try again'))
  })
})

describe('the tabs', () => {
  it('move with the arrow keys, one tab stop, and the panel follows', async () => {
    const t = await mountEmployee()
    const jobsTab = tabNamed(t, 'Open jobs')!
    assert.equal(jobsTab.getAttribute('aria-selected'), 'true')
    assert.equal(tabNamed(t, 'My applications')!.getAttribute('tabindex'), '-1')
    await t.k.press('ArrowRight', jobsTab)
    assert.equal(tabNamed(t, 'My applications')!.getAttribute('aria-selected'), 'true')
    assert.ok(pageText(t).includes('You have not applied for an internal job yet'))
    await t.k.press('End', tabNamed(t, 'My applications')!)
    assert.equal(tabNamed(t, 'My career moves')!.getAttribute('aria-selected'), 'true')
  })
})

describe('names and focus', () => {
  it('gives every control a name: a visible label or an aria-label, or the words on the button', async () => {
    const t = await mountEmployee()
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    const labelled = new Set(t.k.all('label').map((label) => label.getAttribute('for')).filter(Boolean))
    const unnamed = t.k
      .all('input, textarea, [role="combobox"], button')
      .filter((el) => !(el.getAttribute('aria-label') || (el.id && labelled.has(el.id)) || (el.textContent ?? '').trim() !== ''))
      .map((el) => el.outerHTML.slice(0, 90))
    assert.deepEqual(unnamed, [])
    assert.ok(t.k.all('input, textarea').length >= 2, 'the search box and the note box were checked')
  })

  it('puts focus in the note box when the confirm opens, and back on Apply when it is cancelled', async () => {
    const t = await mountEmployee()
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Apply for this job')!)
    assert.ok(t.k.w.document.activeElement === t.k.one('textarea'), 'typing can start at once')
    await t.k.click(buttonNamed(t, 'Cancel')!)
    assert.ok(t.k.w.document.activeElement === buttonNamed(t, 'Apply for this job'), 'and the person is back where they were')
  })

  it('closing the job sheet puts focus back on the job that was opened (the keyboard run of 23 Dec 2026 lost it to the page)', async () => {
    const t = await mountEmployee()
    const row = t.k.all('li > button').find((button) => (button.textContent ?? '').includes('Senior Accountant'))
    assert.ok(row, 'the job is on the list')
    row.focus()
    await openJob(t, 'Senior Accountant')
    await t.k.click(buttonNamed(t, 'Close')!)
    await t.k.tick(120)
    assert.equal(t.k.one('[role="dialog"]'), null, 'the sheet closed')
    assert.ok(t.k.w.document.activeElement === row, 'and the person is back on the job they had opened')
  })

  it('gives the jobs on the list a real button each, reachable by keyboard', async () => {
    const t = await mountEmployee()
    const rows = t.k.all('li > button')
    assert.equal(rows.length, 3)
    for (const row of rows) assert.ok(row.tagName === 'BUTTON' && row.getAttribute('tabindex') !== '-1')
  })
})
