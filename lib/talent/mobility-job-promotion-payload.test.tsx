/**
 * WHAT A JOB AND A PROMOTION SEND IN MOBILITY (30 Dec 2026: the employee grade system was taken out of the product).
 *
 * The REAL management centre rendered in a fake browser against a fake Laravel (only `fetch` is replaced), as HR. A job and a promotion are about a job title and a designation, never a grade:
 *   - a new job and an edited job are sent with no `grade`, their sheets draw no Grade box, the jobs table has no Grade column, the timeline line says no grade, and the list is asked for
 *     with no `grade` in the query;
 *   - Record Promotion sends exactly the employee, the two designations, the day, the status (Pending) and the remarks, and still refuses a promotion with no proposed designation;
 *   - the promotions list has the columns "Current role" and "Proposed role", each saying the designation alone.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, created, mobilityList, mountScreen, ok, pageText, textOf, typeInto, type Answerer } from './my-test-kit'

afterEach(cleanup)

const gate = () => (require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')).MobilityCenter

const OVERVIEW = {
  kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
  charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
}

const FILTERS = {
  departments: [{ value: '11', label: 'Development' }],
  employees: [{ value: '41', label: 'Priya Nair' }],
  jobroles: [],
  locations: [{ value: 'Surat Campus', label: 'Surat Campus' }],
  job_types: [{ value: 'Permanent', label: 'Permanent' }],
}

const JOB = {
  id: 101, job_id: 'INT-2027-101', title: 'Platform Engineer', department_id: 11, department: 'Development', location: 'Surat Campus', job_type: 'Permanent',
  posted_on: '2026-12-10', deadline: '2027-01-31', hiring_manager_id: 3, hiring_manager_name: 'Meera Test', current_incumbent: null, vacancies: 1,
  relocation_required: 'No', description: 'Builds things.', status: 'Open', applications_count: 0,
}

const PROMOTION = {
  id: 61, user_id: 41, current_designation: 'Accountant', proposed_designation: 'Senior Accountant', effective_date: '2027-01-15', status: 'Pending', remarks: 'A good year',
  employee: { id: 41, name: 'Priya Nair', employee_no: 'E-41', initials: 'PN', department: 'Finance', designation: 'Accountant', image: null },
}

/** What every call carries about the signed-in person and the organisation: not part of what a form sends. */
const CONTEXT_KEYS = new Set(['token', 'sub_institute_id', 'syear', 'financial_year', 'organization_id', 'org_type', 'profile_id', 'type'])
const bodyOf = (call: { body: unknown }) => call.body as Record<string, unknown>
const formPartOf = (call: { body: unknown }) => Object.fromEntries(Object.entries(bodyOf(call)).filter(([key]) => !CONTEXT_KEYS.has(key)))

/** A Laravel stand-in for the management centre: one job, one promotion, and every write answered as saved. */
function centreServer(filters: Record<string, unknown>): Answerer {
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: filters })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'GET /mobility/jobs') return mobilityList([JOB])
    if (key === 'GET /mobility/promotions') return mobilityList([PROMOTION])
    if (key === 'POST /mobility/jobs') return created({ status: 1, message: 'Job posting created successfully', data: { id: 901, ...bodyOf(call) } })
    if (key === 'PUT /mobility/jobs/101') return ok({ status: 1, message: 'Job posting updated', data: { ...JOB, ...bodyOf(call), id: 101 } })
    if (key === 'POST /mobility/promotions') return created({ status: 1, message: 'Promotion recorded', data: { id: 62, ...bodyOf(call) } })
    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])

    return null
  }
}

async function mountCentre(filters: Record<string, unknown> = FILTERS) {
  const t = await mountScreen(gate, { role: 'hr_manager', answer: centreServer(filters) })
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0 && callsTo(t, 'GET', '/mobility/jobs').length > 0, 'the management centre, its filters and its jobs', 80)
  await t.k.tick(20)

  return t
}

type Centre = Awaited<ReturnType<typeof mountCentre>>

/** The labels on the screen, as a person reads them (the star of a required field is not part of the name). */
const labelsOf = (t: Centre) => t.k.all('label').map((label) => textOf(label).replace(/\s*\*\s*$/, '').trim())

/** The drop-down of a labelled field, found from its label. */
function dropdown(t: Centre, label: string): HTMLElement {
  const found = t.k.all('label').find((candidate) => (candidate.textContent ?? '').replace(/\s*\*\s*$/, '').trim() === label)
  const trigger = found?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, `the "${label}" drop-down is on the screen`)

  return trigger
}

async function choose(t: Centre, label: string, start: string) {
  await t.k.click(dropdown(t, label))
  await t.k.tick(10)
  const option = t.k.all('[role="option"]').find((candidate) => (candidate.textContent ?? '').trim().startsWith(start))
  assert.ok(option, `"${start}" is offered in "${label}"`)
  await t.k.act(async () => {
    option.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true }))
  })
  await t.k.tick(200) // the closed list stays in the page for a moment; wait it out so the next list is the only one
}

/** A day of the current month, the month a calendar opens on when nothing is chosen yet. */
const thisMonthDay = (day: number) => {
  const now = new Date()

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Picks a day in the date picker next to a label. */
async function pickDay(t: Centre, label: string, isoDay: string) {
  const found = t.k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*$/, '') === label)
  const trigger = found?.parentElement?.querySelector('button') as HTMLElement | null
  assert.ok(trigger, `the "${label}" date is drawn`)
  await t.k.click(trigger)
  await t.k.tick(60)
  const cell = t.k.all('td[data-day]').find((candidate) => candidate.getAttribute('data-day') === isoDay && !candidate.hasAttribute('data-outside'))
  const day = cell?.querySelector('button') as HTMLElement | null
  assert.ok(day, `${isoDay} is offered in the calendar`)
  await t.k.click(day)
  await t.k.tick(60)
}

async function openNewJob(t: Centre) {
  const create = buttonNamed(t, /Create New/)
  assert.ok(create, 'Create New is there for HR')
  await t.k.click(create)
  await waitFor(t.k, () => pageText(t).includes('Create Internal Job vacancy'), 'the new job sheet', 60)
}

async function openEditJob(t: Centre) {
  await t.k.click(t.k.one('[aria-label="Edit Platform Engineer"]')!)
  await waitFor(t.k, () => pageText(t).includes('Edit Job Posting'), 'the edit sheet', 60)
}

async function openPromotion(t: Centre) {
  const create = buttonNamed(t, /Create New/)
  assert.ok(create?.nextElementSibling, 'the menu button is next to Create New')
  await t.k.click(create.nextElementSibling as HTMLElement)
  const item = buttonNamed(t, 'Record Promotion')
  assert.ok(item, 'Record Promotion is in the menu')
  await t.k.click(item)
  await waitFor(t.k, () => pageText(t).includes('Record a career ladder promotion progression details'), 'the promotion dialog', 60)
}

describe('a job', () => {
  it('is asked for with no grade in the query, and the jobs table has no Grade column', async () => {
    const t = await mountCentre()

    const reads = callsTo(t, 'GET', '/mobility/jobs')
    assert.ok(reads.length > 0)
    for (const read of reads) {
      assert.equal(read.query.has('grade'), false, 'the list is not asked for a grade')
      assert.equal(read.query.get('job_type'), 'All', 'the other filters are still sent')
    }
    const headers = t.k.all('thead th').map((header) => textOf(header))
    assert.ok(headers.includes('Job Title') && headers.includes('Location'), headers.join(' | '))
    assert.equal(headers.some((header) => /grade/i.test(header)), false, `no Grade column: ${headers.join(' | ')}`)
    assert.equal(t.k.all('button[aria-label="What is Grade?"]').length, 0, 'and no explanation of one')
  })

  it('says its department and place on the timeline, with no grade after them', async () => {
    const t = await mountCentre()
    await t.k.click(buttonNamed(t, 'Timeline')!)
    await t.k.tick(40)

    const card = t.k.all('button').find((button) => textOf(button).includes('Platform Engineer') && textOf(button).includes('Development'))
    assert.ok(card, 'the job is on the timeline')
    assert.ok(textOf(card).includes('Development · Surat Campus'), textOf(card))
    assert.ok(!/Surat Campus\s*·/.test(textOf(card)), `nothing follows the place: ${textOf(card)}`)
  })

  it('offers no Grade choice under "More filters": Job type is the only one', async () => {
    const t = await mountCentre()
    await t.k.click(t.k.one('button[aria-label^="More filters"]')!)
    await t.k.tick(20)

    const dialog = t.k.one('[role="dialog"][aria-label="More filters"]')
    assert.ok(dialog, 'the More filters popover is open')
    assert.deepEqual(Array.from(dialog.querySelectorAll('label')).map((label) => textOf(label)), ['Job type'])
    assert.equal(dialog.querySelectorAll('select').length, 1)
  })

  it('is created without a grade, from a sheet that draws no Grade box', async () => {
    const t = await mountCentre()
    await openNewJob(t)

    const labels = labelsOf(t)
    assert.ok(labels.includes('Job title') && labels.includes('Department') && labels.includes('Location'), labels.join(' | '))
    assert.equal(labels.some((label) => /grade/i.test(label)), false, `no Grade box: ${labels.join(' | ')}`)
    assert.ok(!/No grades are recorded yet|Type the grade/.test(pageText(t)))

    const title = t.k.all('input').find((input) => input.getAttribute('placeholder') === 'Type the job title')
    assert.ok(title, 'the job title is typed when there are no job roles')
    await typeInto(t, title, 'Senior Executive')
    await t.k.click(buttonNamed(t, 'Create Vacancy')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/jobs').length > 0, 'the job to be sent', 60)

    const body = bodyOf(callsTo(t, 'POST', '/mobility/jobs')[0])
    assert.equal(body.title, 'Senior Executive')
    assert.equal(body.job_type, 'Permanent')
    assert.deepEqual(Object.keys(body).filter((key) => /grade/i.test(key)), [], 'no key of a grade')
  })

  it('is saved without a grade after an edit, from a sheet that draws no Grade box', async () => {
    const t = await mountCentre()
    await openEditJob(t)

    const labels = labelsOf(t)
    assert.ok(labels.includes('Job title') && labels.includes('Department') && labels.includes('Job Type'), labels.join(' | '))
    assert.equal(labels.some((label) => /grade/i.test(label)), false, `no Grade box: ${labels.join(' | ')}`)

    await t.k.click(buttonNamed(t, 'Save Changes')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobs/101').length > 0, 'the save', 60)

    const body = bodyOf(callsTo(t, 'PUT', '/mobility/jobs/101')[0])
    assert.equal(body.title, 'Platform Engineer')
    assert.equal(body.department_id, 11)
    assert.deepEqual(Object.keys(body).filter((key) => /grade/i.test(key)), [], 'no key of a grade')
  })
})

describe('a promotion', () => {
  it('is recorded from a dialog that asks for the two designations and no grade', async () => {
    const t = await mountCentre()
    await openPromotion(t)

    const labels = labelsOf(t)
    assert.ok(labels.includes('Current designation') && labels.includes('Proposed designation'), labels.join(' | '))
    assert.equal(labels.some((label) => /grade/i.test(label)), false, `no Grade box: ${labels.join(' | ')}`)
    assert.ok(!/No grades are recorded yet|Type the grade/.test(pageText(t)))
  })

  it('sends exactly the employee, the two designations, the day, Pending and the remarks', async () => {
    const t = await mountCentre()
    await openPromotion(t)

    await choose(t, 'Select Employee', 'Priya')
    const proposed = t.k.all('input').find((input) => input.getAttribute('placeholder') === 'Type the new designation')
    assert.ok(proposed, 'the proposed designation is typed when there are no job roles')
    await typeInto(t, proposed, 'Senior Executive')
    await pickDay(t, 'Effective date', thisMonthDay(15))
    await t.k.click(buttonNamed(t, 'Submit')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/promotions').length > 0, 'the promotion to be sent', 80)

    assert.deepEqual(formPartOf(callsTo(t, 'POST', '/mobility/promotions')[0]), {
      user_id: 41,
      current_designation: '',
      proposed_designation: 'Senior Executive',
      effective_date: thisMonthDay(15),
      status: 'Pending',
      remarks: '',
    })
  })

  it('is still refused without a proposed designation, in the dialog, and nothing is sent', async () => {
    // With job roles on file the designation is a drop-down (a typed box would be stopped by the browser's own "required" first).
    const t = await mountCentre({ ...FILTERS, jobroles: [{ value: '5', label: 'Accounts Manager' }] })
    await openPromotion(t)

    await choose(t, 'Select Employee', 'Priya')
    await pickDay(t, 'Effective date', thisMonthDay(15))
    await t.k.click(buttonNamed(t, 'Submit')!)
    await waitFor(t.k, () => pageText(t).includes('Choose or enter the proposed designation.'), 'the refusal', 60)
    await t.k.tick(40)

    assert.equal(callsTo(t, 'POST', '/mobility/promotions').length, 0, 'nothing was sent')
    assert.ok(!/grade/i.test(pageText(t)), 'and the refusal does not ask for a grade')
  })

  it('is listed with the columns "Current role" and "Proposed role", each saying the designation alone', async () => {
    const t = await mountCentre()
    await t.k.click(buttonNamed(t, 'Promotions')!)
    await waitFor(t.k, () => callsTo(t, 'GET', '/mobility/promotions').length > 0 && pageText(t).includes('Priya Nair'), 'the promotions list', 80)

    assert.deepEqual(t.k.all('thead th').map((header) => textOf(header)), ['Employee', 'Current role', 'Proposed role', 'Effective Date', 'Status', 'Remarks', 'Actions'])
    const cells = t.k.all('tbody tr')[0]?.querySelectorAll('td')
    assert.ok(cells && cells.length >= 3, 'the row is drawn')
    assert.equal(textOf(cells[1]), 'Accountant')
    assert.equal(textOf(cells[2]), 'Senior Accountant')
  })
})
