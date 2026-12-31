/**
 * WHAT A JOB POSTING SENDS (30 Dec 2026: the employee grade system was taken out of the product).
 *
 * The real posting form in a fake browser; only `fetch` and the two save calls are replaced. A posting is saved with what it says about the job (title, department, dates, pay range...)
 * and nothing about a grade or a designation step of a ladder: the form draws no Grade or Designation box, a new posting and an edit send no `grade_id` and no `designation_id`, and
 * opening the form asks the server for no ladder (it used to read the posting list a second time, only to build those two boxes). The detail view says no grade and no designation.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components and services come in through `require`, like lib/talent/closure-fe1-job-form.test.tsx: a mocked service has to be the one the form uses */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { myTalentScreen, type Call } from './my-talent-kit'
import type { JobPostingApi } from '../../types/recruitment'

let screen: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

const APP_URL = 'http://erp.invalid'
const SESSION = { token: 'secret-token-1', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026, org_type: 'school', APP_URL }
const ROLE = { id: 41, jobrole: 'Mathematics Teacher', department: 'Science', description: 'Teaches mathematics.' }
const SAVED_POSTING = {
  id: 77, title: 'Mathematics Teacher', department_id: 3, department_name: 'Science', location: 'Surat', employment_type: 'Full-Time', positions: 1, status: 'Active',
} as JobPostingApi

type Form = Awaited<ReturnType<typeof openForm>>

/** The real form, new or editing. Every request it makes is kept in `calls`; every save in `saved`. */
async function openForm(options: { editingJob?: JobPostingApi | null; save?: (data: FormData) => Promise<unknown> } = {}) {
  const calls: Call[] = []
  const saved: FormData[] = []
  const events = { closed: 0, saved: 0 }

  screen = await myTalentScreen({
    role: 'hr_manager',
    respond: (call) => {
      calls.push(call)
      if (call.path === '/table_data') return call.query.get('table') === 's_user_jobrole' ? [ROLE] : []
      return undefined
    },
  })
  const { k } = screen
  k.w.localStorage.setItem('userData', JSON.stringify(SESSION))

  const { employeeDirectoryService } = require('../../services/organization/employee-directory') as typeof import('../../services/organization/employee-directory')
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { JobPostingForm } = require('../../components/domain/talent/recruitment/job-posting-form') as typeof import('../../components/domain/talent/recruitment/job-posting-form')
  mock.method(employeeDirectoryService, 'referenceData', (async () => ({ data: { departments: [{ id: 3, name: 'Science' }], locations: [], managers: [] } })) as never)
  const keep = async (data: FormData) => {
    saved.push(data)
    return options.save ? options.save(data) : { data: {} }
  }
  mock.method(recruitmentService, 'createJobForm', keep as never)
  mock.method(recruitmentService, 'updateJobForm', ((_id: unknown, data: FormData) => keep(data)) as never)

  await screen.mount(
    k.h(JobPostingForm, { editingJob: options.editingJob ?? null, onClose: () => { events.closed += 1 }, onSaved: () => { events.saved += 1 } }),
    120,
    'hr_manager',
  )
  await settle(k, 6, 20)

  const combo = (field: string) => k.one(`#${field} button[role="combobox"]`)
  const choose = async (field: string, option: string) => {
    const trigger = combo(field)
    assert.ok(trigger, `the box ${field} is drawn`)
    await k.click(trigger)
    await settle(k, 4)
    const found = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(found, `${option} is offered`)
    await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 6, 20)
  }
  const submit = async () => {
    const form = k.one('form')
    assert.ok(form, 'the form is drawn')
    await k.act(async () => { form.dispatchEvent(new k.w.Event('submit', { bubbles: true, cancelable: true })) })
    await settle(k, 8, 30)
  }
  /** A new posting needs its title; the department comes first because the roles are the department's. */
  const fillTitle = async () => {
    await choose('jp-department', 'Science')
    await choose('jp-title', 'Mathematics Teacher')
  }
  return { k, calls, saved, events, choose, submit, fillTitle, has: (field: string) => combo(field) !== null }
}

const sent = (form: Form) => {
  const data = form.saved[0]
  assert.ok(data, 'the form was saved')
  return data
}

describe('the posting form', () => {
  it('draws no Grade box and no Designation box, and no label of theirs', async () => {
    const form = await openForm()

    assert.equal(form.has('jp-gradeId'), false, 'no Grade box')
    assert.equal(form.has('jp-designationId'), false, 'no Designation box')
    const labels = form.k.all('label').map((label) => textOf(label))
    assert.ok(labels.some((label) => label.startsWith('Job Title')), `the form is drawn: ${labels.join(' | ')}`)
    assert.ok(!labels.some((label) => /^(Grade|Designation)\b/.test(label)), `no Grade or Designation label: ${labels.join(' | ')}`)
  })

  it('asks the server for no ladder when it opens: the posting list is not read at all', async () => {
    const form = await openForm()
    await form.fillTitle()

    assert.deepEqual(form.calls.filter((call) => call.path.endsWith('/job-postings')), [], 'nothing asked the posting list')
  })

  it('draws neither box when an existing posting is opened to edit, and asks for no ladder then either', async () => {
    const form = await openForm({ editingJob: SAVED_POSTING })

    assert.equal(form.has('jp-gradeId'), false)
    assert.equal(form.has('jp-designationId'), false)
    assert.deepEqual(form.calls.filter((call) => call.path.endsWith('/job-postings')), [])
  })
})

describe('saving a posting', () => {
  it('a new posting sends what it says about the job and no grade_id and no designation_id', async () => {
    const form = await openForm()
    await form.fillTitle()
    await form.submit()

    const data = sent(form)
    assert.equal(data.get('title'), 'Mathematics Teacher')
    assert.equal(data.get('department_id'), '3')
    assert.equal(data.get('jobrole_id'), '41')
    assert.equal(data.has('grade_id'), false)
    assert.equal(data.has('designation_id'), false)
    assert.deepEqual([...data.keys()].filter((key) => /grade|designation/i.test(key)), [], 'no key of the grade system')
    assert.equal(form.events.saved, 1)
    assert.equal(form.events.closed, 1)
  })

  it('an edit sends no grade_id and no designation_id either', async () => {
    const form = await openForm({ editingJob: SAVED_POSTING })
    await form.submit()

    const data = sent(form)
    assert.equal(data.get('title'), 'Mathematics Teacher')
    assert.equal(data.get('department_id'), '3')
    assert.equal(data.has('grade_id'), false)
    assert.equal(data.has('designation_id'), false)
    assert.deepEqual([...data.keys()].filter((key) => /grade|designation/i.test(key)), [], 'no key of the grade system')
    assert.equal(form.events.saved, 1)
    assert.equal(form.events.closed, 1)
  })

  it('shows the server\'s sentence at the top and stays open when the save is refused', async () => {
    const form = await openForm({ save: async () => { throw new Error('Reporting manager must be a person of this organisation.') } })
    await form.fillTitle()
    await form.submit()

    const text = textOf(form.k.one('form'))
    assert.ok(text.includes('Reporting manager must be a person of this organisation.'), text.slice(0, 300))
    assert.equal(form.k.all('[role="alert"]').filter((node) => textOf(node).includes('Reporting manager must be a person of this organisation.')).length, 1, 'at the top')
    assert.equal(form.events.closed, 0, 'the form stays open')
    assert.equal(form.events.saved, 0)
  })
})

describe('the posting\'s detail view', () => {
  it('says no grade and no designation line', async () => {
    screen = await myTalentScreen({ role: 'hr_manager', respond: () => undefined })
    const { RecruitmentActionDrawer } = require('../../components/domain/talent/recruitment/recruitment-action-drawer') as typeof import('../../components/domain/talent/recruitment/recruitment-action-drawer')
    await screen.mount(
      screen.k.h(RecruitmentActionDrawer, { action: 'job-view', jobs: [], candidates: [], selectedJob: SAVED_POSTING, onClose: () => undefined, onSaved: () => undefined }),
      80,
      'hr_manager',
    )
    const text = textOf(screen.k.one('[role="dialog"]'))

    assert.ok(text.includes('Mathematics Teacher'), text.slice(0, 300))
    assert.ok(text.includes('Full-Time'), text.slice(0, 300))
    assert.ok(!/Grade:|Designation:/.test(text), text.slice(0, 300))
  })
})
