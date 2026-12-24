/**
 * GRADE AND DESIGNATION ON A JOB POSTING (finish run D4, 24 Dec 2026, track FE-3a).
 *
 * The organisation's ladder (Master setup > Designations and grades) comes with the posting list as `grade_ladder: [{code, grade, designation}]`, EMPTY until the organisation saves
 * one. The real posting form in a fake browser; only `fetch` and the two save calls are replaced. Pinned:
 *   - with a ladder the form draws a Grade box and a Designation box (grade words; a designation only for a step that has one), both optional and empty by default; choosing a step in
 *     either puts that step's CODE (a string) in both, and the codes go in the payload only when chosen;
 *   - with NO ladder the boxes are not drawn and the payload has neither key: the form is exactly what it was;
 *   - an edit pre-selects the saved codes, sends nothing for what the person did not touch, and sends '' for one they cleared;
 *   - the server's 422 sentence is shown, and the form stays open;
 *   - the detail view says the grade and the designation in one plain line each, and nothing when the posting has none.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components and services come in through `require`, like lib/talent/closure-fe1-job-form.test.tsx: a mocked service has to be the one the form uses */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { myTalentScreen, type Call } from './my-talent-kit'
import type { GradeLadderStep, JobPostingApi } from '../../types/recruitment'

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
const LADDER: GradeLadderStep[] = [
  { code: 'G1', grade: 'Junior', designation: null },
  { code: 'G2', grade: 'Senior', designation: 'Teacher' },
  { code: 'G3', grade: 'Lead', designation: 'Head of Department' },
]
const SAVED_POSTING = {
  id: 77, title: 'Mathematics Teacher', department_id: 3, department_name: 'Science', location: 'Surat', employment_type: 'Full-Time', positions: 1, status: 'Active',
  grade_id: 'G2', designation_id: 'G2', grade_name: 'Senior', designation_name: 'Teacher',
} as JobPostingApi

type Form = Awaited<ReturnType<typeof openForm>>

/** The real form. `ladder` is what GET /job-postings answers beside its rows (undefined leaves the field out, as a server that does not know it does). */
async function openForm(options: { ladder?: GradeLadderStep[]; editingJob?: JobPostingApi | null; save?: (data: FormData) => Promise<unknown> } = {}) {
  const calls: Call[] = []
  const saved: FormData[] = []
  const events = { closed: 0, saved: 0 }

  screen = await myTalentScreen({
    role: 'hr_manager',
    respond: (call) => {
      calls.push(call)
      if (call.path === '/table_data') return call.query.get('table') === 's_user_jobrole' ? [ROLE] : []
      if (call.method === 'GET' && call.path.endsWith('/job-postings')) {
        return { message: ' fetched successfully', data: [], ...(options.ladder === undefined ? {} : { grade_ladder: options.ladder }) }
      }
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
  const optionsOf = async (field: string) => {
    const trigger = combo(field)
    assert.ok(trigger, `the box ${field} is drawn`)
    await k.click(trigger)
    await settle(k, 4)
    const labels = k.all('[role="option"]').map((candidate) => textOf(candidate))
    await k.click(trigger)
    await settle(k, 6, 40)
    return labels
  }
  const shown = (field: string) => textOf(combo(field))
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
  return { k, calls, saved, events, choose, optionsOf, shown, submit, fillTitle, has: (field: string) => combo(field) !== null }
}

const sent = (form: Form) => {
  const data = form.saved[0]
  assert.ok(data, 'the form was saved')
  return data
}

describe('the ladder reader', () => {
  it('keeps the steps that can be used and makes anything else an empty ladder', () => {
    const { readGradeLadder } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    assert.deepEqual(readGradeLadder(LADDER), LADDER)
    assert.deepEqual(readGradeLadder([{ code: 'A', grade: 'One', designation: '   ' }, { code: 'B', grade: 'Two' }]), [
      { code: 'A', grade: 'One', designation: null },
      { code: 'B', grade: 'Two', designation: null },
    ], 'a designation that is not a word is none')
    assert.deepEqual(readGradeLadder([{ code: '', grade: 'One' }, { code: 'B', grade: '  ' }, { code: 7, grade: 'Three' }, null, 'G1']), [], 'no code or no grade word is no step; a number is not a code')
    for (const nothing of [undefined, null, 'G1', 5, {}, { code: 'G1', grade: 'One' }]) assert.deepEqual(readGradeLadder(nothing), [])
  })

  it('is read from the posting list by getGradeLadder, and getJobs still hands back the rows alone', async () => {
    const calls: Call[] = []
    screen = await myTalentScreen({
      role: 'hr_manager',
      respond: (call) => {
        calls.push(call)
        return call.method === 'GET' && call.path.endsWith('/job-postings') ? { message: 'ok', data: [SAVED_POSTING], grade_ladder: LADDER } : undefined
      },
    })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    assert.deepEqual(await recruitmentService.getGradeLadder(), LADDER)
    assert.deepEqual(await recruitmentService.getJobs(), [SAVED_POSTING], 'the rows, as before')
  })
})

describe('a new posting, with a ladder', () => {
  it('draws a Grade box and a Designation box, optional and empty, with the grade words and only the designations that exist', async () => {
    const form = await openForm({ ladder: LADDER })

    assert.ok(form.has('jp-gradeId') && form.has('jp-designationId'), 'both boxes are drawn')
    assert.deepEqual(await form.optionsOf('jp-gradeId'), ['No grade', 'Junior', 'Senior', 'Lead'])
    assert.deepEqual(await form.optionsOf('jp-designationId'), ['No designation', 'Teacher', 'Head of Department'], 'Junior has no designation, so it is not offered as one')
    assert.equal(form.shown('jp-gradeId'), 'No grade', 'empty by default')
    assert.equal(form.shown('jp-designationId'), 'No designation')
    // The form writes "(optional)" in a span of its own after the word, which is how every optional field of it reads.
    const labels = form.k.all('label').map((label) => textOf(label))
    assert.ok(labels.includes('Grade(optional)') && labels.includes('Designation(optional)'), `both are optional: ${labels.join(' | ')}`)
  })

  it('puts a chosen step\'s code in both boxes and in the payload: the codes are strings', async () => {
    const form = await openForm({ ladder: LADDER })
    await form.fillTitle()

    await form.choose('jp-gradeId', 'Senior')
    assert.equal(form.shown('jp-designationId'), 'Teacher', 'the step brings its designation')
    await form.submit()

    const data = sent(form)
    assert.equal(data.get('grade_id'), 'G2')
    assert.equal(data.get('designation_id'), 'G2')
    assert.equal(typeof data.get('grade_id'), 'string')
    assert.equal(form.events.saved, 1)
    assert.equal(form.events.closed, 1)
  })

  it('does the same from the Designation box, and lets a person keep only a grade by clearing the designation', async () => {
    const form = await openForm({ ladder: LADDER })
    await form.fillTitle()

    await form.choose('jp-designationId', 'Head of Department')
    assert.equal(form.shown('jp-gradeId'), 'Lead', 'the step brings its grade')
    await form.choose('jp-designationId', 'No designation')
    assert.equal(form.shown('jp-gradeId'), 'Lead', 'clearing one box leaves the other')
    await form.submit()

    const data = sent(form)
    assert.equal(data.get('grade_id'), 'G3')
    assert.equal(data.has('designation_id'), false, 'a designation that was never chosen is not sent')
  })

  it('leaves a designation empty when the chosen step has none, and sends only the grade', async () => {
    const form = await openForm({ ladder: LADDER })
    await form.fillTitle()

    await form.choose('jp-gradeId', 'Junior')
    assert.equal(form.shown('jp-designationId'), 'No designation')
    await form.submit()

    const data = sent(form)
    assert.equal(data.get('grade_id'), 'G1')
    assert.equal(data.has('designation_id'), false)
  })

  it('sends neither key when nothing was chosen', async () => {
    const form = await openForm({ ladder: LADDER })
    await form.fillTitle()
    await form.submit()

    const data = sent(form)
    assert.equal(data.has('grade_id'), false)
    assert.equal(data.has('designation_id'), false)
  })

  it('shows the server\'s sentence for a step that is not in the ladder, beside the box and at the top, and stays open', async () => {
    const form = await openForm({ ladder: LADDER, save: async () => { throw new Error('Grade not found in this organisation.') } })
    await form.fillTitle()
    await form.choose('jp-gradeId', 'Senior')
    await form.submit()

    const text = textOf(form.k.one('form'))
    assert.ok(text.includes('Grade not found in this organisation.'), text.slice(0, 300))
    assert.equal(form.k.all('[role="alert"]').filter((node) => textOf(node).includes('Grade not found in this organisation.')).length, 1, 'at the top')
    assert.ok(textOf(form.k.one('#jp-gradeId')?.parentElement).includes('Grade not found in this organisation.'), 'and beside the Grade box')
    assert.equal(form.events.closed, 0, 'the form stays open')
    assert.equal(form.events.saved, 0)
  })
})

describe('a posting from an organisation with no ladder', () => {
  it('draws neither box and sends neither key, whether the list answers an empty ladder or does not know the field', async () => {
    for (const ladder of [[], undefined]) {
      const form = await openForm({ ladder })
      assert.equal(form.has('jp-gradeId'), false, 'no Grade box')
      assert.equal(form.has('jp-designationId'), false, 'no Designation box')
      assert.ok(!form.k.all('label').some((label) => /^(Grade|Designation)\b/.test(textOf(label))), 'and no label of theirs')
      await form.fillTitle()
      await form.submit()
      const data = sent(form)
      assert.equal(data.has('grade_id'), false)
      assert.equal(data.has('designation_id'), false)
      await disposeAll()
      screen?.restore()
      screen = null
      mock.restoreAll()
    }
  })

  it('does not clear a saved grade when the ladder is gone: an edit then sends nothing about it', async () => {
    const form = await openForm({ ladder: [], editingJob: SAVED_POSTING })
    assert.equal(form.has('jp-gradeId'), false)
    await form.submit()

    const data = sent(form)
    assert.equal(data.has('grade_id'), false)
    assert.equal(data.has('designation_id'), false)
  })
})

describe('editing a posting that has a grade and a designation', () => {
  it('pre-selects the saved codes and sends nothing for what the person did not touch', async () => {
    const form = await openForm({ ladder: LADDER, editingJob: SAVED_POSTING })

    assert.equal(form.shown('jp-gradeId'), 'Senior')
    assert.equal(form.shown('jp-designationId'), 'Teacher')
    await form.submit()

    const data = sent(form)
    assert.equal(data.has('grade_id'), false, 'a saved code that was not touched is not sent back')
    assert.equal(data.has('designation_id'), false)
    assert.equal(form.events.saved, 1)
  })

  it('sends the new codes for another step, and an empty string for one the person cleared', async () => {
    const changed = await openForm({ ladder: LADDER, editingJob: SAVED_POSTING })
    await changed.choose('jp-gradeId', 'Lead')
    await changed.submit()
    assert.equal(sent(changed).get('grade_id'), 'G3')
    assert.equal(sent(changed).get('designation_id'), 'G3')
    await disposeAll()
    screen?.restore()
    screen = null
    mock.restoreAll()

    const cleared = await openForm({ ladder: LADDER, editingJob: SAVED_POSTING })
    await cleared.choose('jp-designationId', 'No designation')
    await cleared.submit()
    const data = sent(cleared)
    assert.equal(data.get('designation_id'), '', 'an empty string is how the server is told to clear it')
    assert.equal(data.has('grade_id'), false, 'the grade was not touched')
  })
})

describe('the posting\'s detail view', () => {
  async function openDetail(job: JobPostingApi) {
    screen = await myTalentScreen({ role: 'hr_manager', respond: () => undefined })
    const { RecruitmentActionDrawer } = require('../../components/domain/talent/recruitment/recruitment-action-drawer') as typeof import('../../components/domain/talent/recruitment/recruitment-action-drawer')
    await screen.mount(
      screen.k.h(RecruitmentActionDrawer, { action: 'job-view', jobs: [], candidates: [], selectedJob: job, onClose: () => undefined, onSaved: () => undefined }),
      80,
      'hr_manager',
    )
    return textOf(screen.k.one('[role="dialog"]'))
  }

  it('says the grade and the designation in one plain line each', async () => {
    const text = await openDetail(SAVED_POSTING)
    assert.ok(text.includes('Grade: Senior'), text.slice(0, 300))
    assert.ok(text.includes('Designation: Teacher'), text.slice(0, 300))
  })

  it('says nothing about either when the posting has none (or the ladder lost the step)', async () => {
    const text = await openDetail({ ...SAVED_POSTING, grade_id: null, designation_id: null, grade_name: null, designation_name: null })
    assert.ok(!/Grade:|Designation:/.test(text), text.slice(0, 300))

    await disposeAll()
    screen?.restore()
    screen = null
    const lost = await openDetail({ ...SAVED_POSTING, grade_name: null, designation_name: null })
    assert.ok(!/Grade:|Designation:/.test(lost), 'a code whose step the ladder no longer has has no words, so no line')
  })
})
