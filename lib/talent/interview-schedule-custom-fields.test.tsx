import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

/**
 * Talent > Recruitment: the existing Schedule interview / Reschedule interview drawer draws the organisation's own questions, sends the answers WITH the interview, and, when the
 * interview was made but its answers were not kept, says so instead of closing over it. The real drawer, hook, section and service; only `fetch` is a stand-in.
 */

const PREP: ResolvedField = {
  id: 92,
  key: 'interview_prep',
  label: 'Interview preparation',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
}

const JOB = { id: '7', title: 'Teacher' }
const CANDIDATE = { id: '12', jobId: '7', name: 'Asha Rao', role: 'Teacher', jobOpening: 'Teacher', stage: 'Screened' }
const PANELS = { status: true, data: [{ id: 3, panel_name: 'Panel A', available_interviewers: [7], status: 'available' }] }
const SAVED = { message: 'added successfully !!', data: { id: 51, job_id: 7, applicant_id: '12', status: 'Scheduled' } }

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  action?: 'interview' | 'interview-edit'
  fields?: ResolvedField[]
  canManage?: boolean
  create?: (call: Call) => unknown
  update?: (call: Call) => unknown
}

async function openDrawer(opts: OpenOptions = {}) {
  const action = opts.action ?? 'interview'
  const screen = await screenKit({
    pathname: '/module/talent/recruitment',
    respond: (call: Call) => {
      if (call.path.endsWith('/interview-panel/list')) return PANELS
      if (call.path.endsWith('/interview-schedules') && call.method === 'POST') return opts.create ? opts.create(call) : SAVED
      if (/\/interview-schedules\/\d+$/.test(call.path) && call.method === 'PUT') return opts.update ? opts.update(call) : SAVED
      if (call.path.includes('/field-settings/resolve/talent_interview_schedules/')) {
        return { success: true, message: 'ok', data: { entity: 'talent_interview_schedules', surface: action === 'interview' ? 'create' : 'edit', can_manage: opts.canManage ?? false, fields: opts.fields ?? [] } }
      }
      return undefined
    },
  })
  active = screen

  const { RecruitmentActionDrawer } = await import('../../components/domain/talent/recruitment/recruitment-action-drawer')
  const closed: number[] = []
  let saved = 0
  await screen.mount(
    screen.k.h(RecruitmentActionDrawer, {
      action,
      jobs: [JOB] as never,
      candidates: [CANDIDATE] as never,
      selectedInterview: action === 'interview-edit'
        ? ({ id: 51, job_id: 7, applicant_id: '12', interview_date: '2026-12-30', time: '10:00', duration: 45, location: 'Room 1', panel_id: 3, status: 'Scheduled' } as never)
        : null,
      preselectedCandidate: action === 'interview' ? (CANDIDATE as never) : null,
      onClose: () => { closed.push(1) },
      onSaved: () => { saved += 1 },
    }),
    120,
  )

  const { k } = screen
  const dialog = () => k.one('[role="dialog"]') as HTMLElement | null
  const button = (name: string) => k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const prep = () => {
    const label = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).startsWith(PREP.label)) as HTMLLabelElement | undefined
    return label?.htmlFor ? (k.one(`[id="${label.htmlFor}"]`) as HTMLInputElement | null) : null
  }
  const type = async (selector: string, text: string) => {
    const box = k.one(selector) as HTMLInputElement | null
    assert.ok(box, `${selector} is drawn`)
    await typeInto(k, box, text)
  }
  const pickPanel = async () => {
    const trigger = k.all('[role="dialog"] button[role="combobox"]').find((candidate) => textOf(candidate).includes('Select panel'))
    assert.ok(trigger, 'the panel picker is drawn')
    await k.click(trigger)
    await settle(k, 4)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === 'Panel A')
    assert.ok(option, 'Panel A is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  // The date is the product's date picker (a button that opens a calendar), not a native date input: open it and pick a day, the way a person does.
  const pickDate = async () => {
    const trigger = k.one('#iv-date') as HTMLElement | null
    assert.ok(trigger, 'the date box is drawn')
    await k.click(trigger)
    await settle(k, 6)
    const day = k.all('[role="gridcell"] button, button[name="day"]').find((candidate) => /^\d+$/.test(textOf(candidate)))
    assert.ok(day, 'a day of the month is offered')
    await k.click(day)
    await settle(k, 6)
  }
  const fillSchedule = async () => {
    await pickDate()
    await type('input[type="time"]', '10:00')
    await type('#iv-duration', '45')
    await type('#iv-location', 'Room 1')
    await pickPanel()
  }
  const submit = async (name: string) => {
    const found = button(name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 12)
  }
  const sent = (method: string, suffix: string) => screen.calls.filter((call) => call.method === method && call.path.endsWith(suffix))

  return { ...screen, dialog, button, prep, fillSchedule, submit, sent, closed, savedCount: () => saved }
}

describe('Interview schedule custom fields', () => {
  it('draws the shared custom section in the existing Schedule interview drawer and sends the typed answer with the interview', async () => {
    const s = await openDrawer({ fields: [PREP] })
    await s.fillSchedule()

    const box = s.prep()
    assert.ok(box, 'the organisation’s question is drawn in the drawer')
    assert.ok(textOf(s.dialog()).includes('Additional details'), 'under its own heading')
    await typeInto(s.k, box, 'Bring the portfolio')
    await s.submit('Schedule interview')

    const posts = s.sent('POST', '/interview-schedules')
    assert.equal(posts.length, 1)
    const body = posts[0].body as { custom_fields?: unknown; job_id?: string; applicant_id?: string; location?: string; panel_id?: string }
    assert.deepEqual(body.custom_fields, { '92': 'Bring the portfolio' })
    assert.equal(body.job_id, '7', 'and the interview is what the drawer always sent')
    assert.equal(body.applicant_id, '12')
    assert.equal(body.location, 'Room 1')
    assert.equal(body.panel_id, '3')
    assert.deepEqual(s.closed, [1], 'the drawer closes after a clean save')
  })

  it('blocks the save while a required answer is empty, with the sentence beside the question', async () => {
    const s = await openDrawer({ fields: [PREP] })
    await s.fillSchedule()

    await s.submit('Schedule interview')

    assert.equal(s.sent('POST', '/interview-schedules').length, 0, 'nothing was sent')
    assert.deepEqual(s.closed, [], 'the drawer stays open')
    const box = s.prep()
    assert.ok(box)
    assert.equal(box.getAttribute('aria-invalid'), 'true')
    assert.ok(textOf(s.dialog()).includes('This field is required.'))
  })

  it('shows the server’s sentence beside the question when it refuses the answer, and keeps what was typed', async () => {
    const s = await openDrawer({
      fields: [PREP],
      create: () => ({ status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.92': ['Say who is on the panel.'] }, __status: 422 }),
    })
    await s.fillSchedule()
    await typeInto(s.k, s.prep() as Element, 'Bring the portfolio')
    await s.submit('Schedule interview')

    assert.equal(s.sent('POST', '/interview-schedules').length, 1)
    assert.ok(textOf(s.dialog()).includes('Say who is on the panel.'))
    assert.equal((s.prep() as HTMLInputElement).value, 'Bring the portfolio')
    assert.deepEqual(s.closed, [])
  })

  it('stays open and says so when the interview was scheduled but its custom fields were not saved, and offers no second Schedule', async () => {
    const s = await openDrawer({
      fields: [PREP],
      create: () => ({ ...SAVED, custom_fields: { error: 'The answers could not be stored. Send them again from the record’s page.' } }),
    })
    await s.fillSchedule()
    await typeInto(s.k, s.prep() as Element, 'Bring the portfolio')
    await s.submit('Schedule interview')

    assert.equal(s.sent('POST', '/interview-schedules').length, 1)
    assert.equal(s.savedCount(), 1, 'the list is refreshed: the interview exists')
    assert.deepEqual(s.closed, [], 'but the drawer does not close over the lost answers')
    assert.ok(textOf(s.dialog()).includes('Its custom fields were NOT saved: The answers could not be stored.'))
    assert.equal(s.button('Schedule interview'), undefined, 'so the same interview cannot be scheduled twice from here')
    assert.ok(s.button('Close'), 'and the drawer can be closed')
  })

  it('on Reschedule shows the stored answer and sends only an answer that was changed', async () => {
    const stored: ResolvedField = { ...PREP, value: 'Old preparation' } as ResolvedField
    const s = await openDrawer({ action: 'interview-edit', fields: [stored] })

    assert.equal((s.prep() as HTMLInputElement).value, 'Old preparation', 'the stored answer is drawn')
    await s.submit('Reschedule interview')

    const untouched = s.sent('PUT', '/interview-schedules/51')
    assert.equal(untouched.length, 1)
    assert.equal((untouched[0].body as { custom_fields?: unknown }).custom_fields, undefined, 'an untouched answer is not sent back')
  })

  it('on Reschedule sends the new answer when it was changed', async () => {
    const stored: ResolvedField = { ...PREP, value: 'Old preparation' } as ResolvedField
    const s = await openDrawer({ action: 'interview-edit', fields: [stored] })

    await typeInto(s.k, s.prep() as Element, 'New preparation')
    await s.submit('Reschedule interview')

    const puts = s.sent('PUT', '/interview-schedules/51')
    assert.equal(puts.length, 1)
    assert.deepEqual((puts[0].body as { custom_fields?: unknown }).custom_fields, { '92': 'New preparation' })
  })

  it('offers the Field settings link only to a person who may manage the fields', async () => {
    const manager = await openDrawer({ fields: [PREP], canManage: true })
    assert.ok(textOf(manager.dialog()).includes('Add or change custom fields'))
    assert.ok(manager.k.all('[role="dialog"] a').some((link) => (link.getAttribute('href') ?? '').includes('entity=talent_interview_schedules&surface=create')))
  })

  it('is the drawer it always was when the organisation has no questions of its own', async () => {
    const s = await openDrawer({ fields: [] })
    await s.fillSchedule()

    assert.equal(textOf(s.dialog()).includes('Additional details'), false)
    assert.equal(textOf(s.dialog()).includes('Add or change custom fields'), false)
    await s.submit('Schedule interview')

    const posts = s.sent('POST', '/interview-schedules')
    assert.equal(posts.length, 1)
    assert.equal((posts[0].body as { custom_fields?: unknown }).custom_fields, undefined, 'no custom_fields key is sent')
    assert.deepEqual(s.closed, [1])
  })
})
