import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { lmsScreenKit, type Call } from './team-screen-kit'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Schedule / Edit session sheet of LMS > Sessions & Calendar. The real screen, the real sheet, hook and
 * service client; only the network is replaced. The server's own checks are not run here.
 */

const FIELD = {
  id: 74,
  key: 'session_note',
  label: 'Session note',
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
} as const

const EXISTING = {
  id: 5, room_name: 'Fire drill briefing', session_type: 'classroom', description: null, notes: null, trainer_name: 'Dev Patel', trainer_email: null, trainer_id: null,
  venue: 'Room 4', seats_total: 20, event_date: '2099-01-05', from_time: '10:00:00', to_time: '11:00:00', url: null, status: 'active', subject_id: null, course_id: null,
  standard_id: null, registered_count: 0, seats_available: 20, seat_status: 'open', is_past: false, is_registered: false, my_registration_status: null,
}

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function waitFor(k: Awaited<ReturnType<typeof lmsScreenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

async function open(opts: { canManage?: boolean; postReply?: unknown } = {}) {
  const writes: Call[] = []
  const screen = await lmsScreenKit({
    role: 'administrator',
    respond: (call) => {
      const path = call.path
      if (path.endsWith('/lms/sessions/stats')) return { status: true, data: { upcoming_sessions: 0, total_registrations: 0, open_sessions: 0, full_sessions: 0, sessions_this_month: 0 } }
      if (path.endsWith('/lms/sessions/deadlines')) return { status: true, data: [] }
      if (path.endsWith('/lms/sessions/teaching')) return { status: true, data: { is_trainer: false, sessions: [] } }
      if (path.endsWith('/lms/sessions') && call.method === 'GET') return { status: true, data: [], meta: { from: '', to: '' } }
      if (path.endsWith('/lms/sessions') && call.method === 'POST') {
        writes.push(call)
        return opts.postReply ?? { status: true, message: 'Session scheduled', data: { ...EXISTING, id: 6 } }
      }
      if (path.includes('/field-settings/resolve/lms_virtual_classroom/create')) {
        return { success: true, message: 'ok', data: { entity: 'lms_virtual_classroom', surface: 'create', can_manage: opts.canManage ?? false, fields: [FIELD] } }
      }
      return undefined
    },
  })
  active = screen
  const { SessionsCalendar } = await import('../../components/domain/lms/sessions/sessions-calendar')
  await screen.mount(screen.k.h(SessionsCalendar), 100)

  const opener = screen.k.all('button').find((button) => textOf(button) === 'New Session')
  assert.ok(opener, 'New Session is drawn')
  await screen.k.click(opener!)
  await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the custom field')

  return { screen, writes }
}

type Screen = Awaited<ReturnType<typeof open>>['screen']

const input = (screen: Screen, id: string) => screen.k.all('input').find((candidate) => candidate.getAttribute('id') === id)
const answerBox = (screen: Screen) => {
  const label = screen.k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
  return label?.getAttribute('for') ? screen.k.w.document.getElementById(label.getAttribute('for')!) : null
}
const schedule = (screen: Screen) => screen.k.all('button').find((button) => textOf(button) === 'Schedule session')

async function fillSession(screen: Screen) {
  await typeInto(screen.k, input(screen, 'session-name')!, 'Effective Communication')
  await typeInto(screen.k, input(screen, 'session-date')!, '2099-02-10')
}

describe('training session custom fields', () => {
  it('draws the shared section in the existing session sheet, blocks an empty required answer and sends a filled one with the session', async () => {
    const { screen, writes } = await open()
    await fillSession(screen)

    assert.ok(schedule(screen), 'Schedule session is drawn')
    await screen.k.click(schedule(screen)!)
    await screen.k.tick(40)
    assert.equal(writes.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const box = answerBox(screen)
    assert.ok(box, 'the custom answer box is drawn')
    await typeInto(screen.k, box!, 'Bring a laptop')
    await screen.k.click(schedule(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the session request')

    assert.equal(writes[0].body?.room_name, 'Effective Communication')
    assert.deepEqual(writes[0].body?.custom_fields, { '74': 'Bring a laptop' })
  })

  it('shows the Add or change custom fields link only to a person who may manage fields', async () => {
    const yes = await open({ canManage: true })
    assert.match(yes.screen.k.bodyText(), /Add or change custom fields/)
    active?.restore()
    await disposeAll()

    const no = await open({ canManage: false })
    assert.doesNotMatch(no.screen.k.bodyText(), /Add or change custom fields/)
  })

  it('says so when the session was scheduled but its custom fields were not saved', async () => {
    const { screen, writes } = await open({
      postReply: { status: true, message: 'Session scheduled', data: { ...EXISTING, id: 6 }, custom_fields: { error: 'The answers could not be written.' } },
    })
    await fillSession(screen)
    await typeInto(screen.k, answerBox(screen)!, 'Bring a laptop')
    await screen.k.click(schedule(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the session request')
    await waitFor(screen.k, () => screen.k.bodyText().includes('Its custom fields were NOT saved'), 'the notice')
    assert.match(screen.k.bodyText(), /The answers could not be written\./)
  })

  it('puts the server sentence about a refused answer beside the question and keeps the sheet open', async () => {
    const { screen, writes } = await open({
      postReply: { status: false, message: 'Some custom fields need attention.', errors: { 'custom_fields.74': ['Session note is not allowed here.'] }, __status: 422 },
    })
    await fillSession(screen)
    await typeInto(screen.k, answerBox(screen)!, 'x')
    await screen.k.click(schedule(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the session request')
    await waitFor(screen.k, () => screen.k.bodyText().includes('Session note is not allowed here.'), 'the sentence beside the question')
    assert.ok(schedule(screen), 'the sheet stays open')
  })
})
