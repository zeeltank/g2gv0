import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { lmsScreenKit, type Call } from './team-screen-kit'

/**
 * SESSIONS & CALENDAR as a learner, an administrator and a trainer meet it (S5): the real screen, the real hooks and service client, only the network replaced.
 *
 * Covers the two fixes owned here (LMS-044: no "Cancel my registration" once attendance is on record, and the server's refusals shown where the person is
 * looking) and the "I'm teaching" tab. Layout and colour are a browser check, listed in the track report.
 */

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const yesterday = () => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function session(over: Record<string, unknown> = {}) {
  return {
    id: 5, room_name: 'Fire drill briefing', session_type: 'classroom', description: null, notes: null, trainer_name: 'Dev Patel', trainer_email: null, trainer_id: 2,
    venue: 'Room 4', seats_total: 20, event_date: today(), from_time: '10:00:00', to_time: '11:00:00', url: null, status: 'active', subject_id: null, course_id: 31,
    standard_id: null, registered_count: 3, seats_available: 17, seat_status: 'open', is_past: false, is_registered: true, my_registration_status: 'registered', ...over,
  }
}

const TEACHING = [
  { id: 5, title: 'Fire drill briefing', course_id: 31, course_title: 'Fire safety basics', event_date: yesterday(), from_time: '10:00:00', to_time: '11:00:00', session_type: 'classroom', venue: 'Room 4', url: null, seats_total: 20, registered: 2, attended: 1, no_show: 1, status: 'active' },
  { id: 6, title: 'Data privacy refresher', course_id: null, course_title: null, event_date: '2099-01-05', from_time: '09:00:00', to_time: '10:00:00', session_type: 'virtual', venue: null, url: 'https://meet.example/x', seats_total: null, registered: 0, attended: 0, no_show: 0, status: 'active' },
]

const ATTENDEES = [
  { id: 1, user_id: 71, learner_name: 'Asha Menon', employee_no: 'E107', email: 'asha@example.test', status: 'registered', registered_at: null },
  { id: 2, user_id: 72, learner_name: 'Ravi Iyer', employee_no: 'E108', email: 'ravi@example.test', status: 'attended', registered_at: null },
  { id: 3, user_id: 73, learner_name: 'Meera Das', employee_no: 'E109', email: 'meera@example.test', status: 'no-show', registered_at: null },
  { id: 4, user_id: 74, learner_name: 'Kabir Shah', employee_no: 'E110', email: 'kabir@example.test', status: 'registered', registered_at: null },
]

interface Setup {
  role?: string
  sessions?: unknown[]
  teaching?: unknown
  cancel?: (call: Call) => unknown
  register?: (call: Call) => unknown
  remove?: (call: Call) => unknown
  attendance?: (call: Call) => unknown
}

async function open(setup: Setup = {}) {
  const screen = await lmsScreenKit({
    role: setup.role ?? 'employee',
    respond: (call) => {
      const path = call.path
      if (path.endsWith('/lms/sessions/stats')) return { status: true, data: { upcoming_sessions: 1, total_registrations: 3, open_sessions: 1, full_sessions: 0, sessions_this_month: 1 } }
      if (path.endsWith('/lms/sessions/deadlines')) return { status: true, data: [] }
      if (path.endsWith('/lms/sessions/teaching')) return setup.teaching ?? { status: true, data: { is_trainer: false, sessions: [] } }
      if (path.endsWith('/lms/sessions')) return { status: true, data: setup.sessions ?? [session()], meta: { from: '', to: '' } }
      if (/\/lms\/sessions\/\d+\/attendees$/.test(path)) return { status: true, data: ATTENDEES }
      if (/\/lms\/sessions\/\d+\/attendance$/.test(path)) return setup.attendance ? setup.attendance(call) : { status: true, message: 'Attendance recorded.', data: { session_id: 5, course_id: 31, status: 'attended', updated: 1, skipped: 0 } }
      if (/\/lms\/sessions\/\d+\/register$/.test(path)) return call.method === 'DELETE' ? (setup.cancel ? setup.cancel(call) : { status: true, data: { id: 5 } }) : (setup.register ? setup.register(call) : { status: true, data: {} })
      if (/\/lms\/sessions\/\d+$/.test(path) && call.method === 'DELETE') return setup.remove ? setup.remove(call) : { status: true, data: { id: 5 } }
      return undefined
    },
  })

  const { SessionsCalendar } = await import('../../components/domain/lms/sessions/sessions-calendar')
  await screen.mount(screen.k.h(SessionsCalendar), 100)
  const { k } = screen

  const openSession = async (name = 'Fire drill briefing') => {
    const tile = k.all('button').find((b) => b.textContent?.includes(name) && !b.getAttribute('role'))
    assert.ok(tile, `${name} is on the calendar`)
    await k.click(tile)
    await k.tick(80)
  }
  const dialogs = () => k.all('[role=dialog], [role=alertdialog]')
  const inDialog = (label: string) => dialogs().flatMap((d) => Array.from(d.querySelectorAll('button'))).find((b) => (b.textContent ?? '').trim() === label || b.getAttribute('aria-label') === label) ?? null
  const tab = (name: string) => k.all('[role=tab]').find((t) => (t.textContent ?? '').startsWith(name)) ?? null
  return { ...screen, openSession, dialogs, inDialog, tab }
}

afterEach(disposeAll)

describe('a learner whose attendance is on record (LMS-044)', () => {
  it('is not offered "Cancel my registration" once attended, and is told why', async () => {
    const t = await open({ sessions: [session({ my_registration_status: 'attended', is_registered: true })] })
    await t.openSession()

    assert.equal(t.inDialog('Cancel my registration'), null)
    assert.equal(t.inDialog('Register'), null, 'a seat that exists is not offered again')
    assert.match(t.dialogs()[0].textContent ?? '', /You attended this session\. Your attendance is on record\./)
  })

  it('is not offered it after a no-show either', async () => {
    const t = await open({ sessions: [session({ my_registration_status: 'no-show', is_registered: true })] })
    await t.openSession()

    assert.equal(t.inDialog('Cancel my registration'), null)
    assert.match(t.dialogs()[0].textContent ?? '', /marked as a no-show/)
  })

  it('keeps the button for a seat that is still open, and shows the server\'s refusal inside the sheet if it answers 409', async () => {
    const t = await open({ sessions: [session()], cancel: () => ({ status: false, message: 'This registration has recorded attendance and cannot be cancelled.', __status: 409 }) })
    await t.openSession()

    const cancel = t.inDialog('Cancel my registration')
    assert.ok(cancel, 'a registered learner can still cancel')
    await t.k.click(cancel)
    await t.k.tick(100)

    const sheet = t.dialogs()[0]
    assert.match(sheet.querySelector('[role=alert]')?.textContent ?? '', /has recorded attendance and cannot be cancelled/)
    assert.ok(t.inDialog('Cancel my registration'), 'the sheet stays open')
    assert.equal(t.k.all('[role=status]').filter((s) => s.textContent?.includes('has recorded attendance')).length, 0, 'the page banner behind the overlay does not repeat it')
  })

  it('shows the server\'s sentence when registering is refused', async () => {
    const t = await open({ sessions: [session({ is_registered: false, my_registration_status: null })], register: () => ({ status: false, message: 'This session is full.', __status: 409 }) })
    await t.openSession()
    await t.k.click(t.inDialog('Register')!)
    await t.k.tick(100)

    assert.match(t.dialogs()[0].querySelector('[role=alert]')?.textContent ?? '', /This session is full\./)
  })
})

describe('deleting a session', () => {
  it('shows the 409 "has recorded attendance" inside the confirmation, which stays open', async () => {
    const t = await open({ role: 'hr_manager', remove: () => ({ status: false, message: 'This session has recorded attendance and cannot be deleted.', __status: 409 }) })

    // The list view carries the row actions.
    await t.k.click(t.k.withText('List')!)
    await t.k.tick(60)
    await t.k.click(t.k.one('button[aria-label="Cancel session"]')!)
    await t.k.tick(60)
    await t.k.click(t.inDialog('Cancel session')!)
    await t.k.tick(100)

    const dialog = t.k.one('[role=alertdialog]')!
    assert.match(dialog.querySelector('[role=alert]')?.textContent ?? '', /has recorded attendance and cannot be deleted/)
    assert.ok(t.inDialog('Keep it'), 'the dialog stays open so the sentence can be read')
  })

  it('closes the confirmation when the server accepts', async () => {
    const t = await open({ role: 'hr_manager' })

    await t.k.click(t.k.withText('List')!)
    await t.k.tick(60)
    await t.k.click(t.k.one('button[aria-label="Cancel session"]')!)
    await t.k.tick(60)
    await t.k.click(t.inDialog('Cancel session')!)
    await t.k.tick(100)

    assert.equal(t.k.one('[role=alertdialog]'), null)
    assert.equal(t.to('/lms/sessions/5').filter((c) => c.method === 'DELETE').length, 1)
  })
})

describe('the "I\'m teaching" tab', () => {
  it('is not drawn for somebody who does not teach, and nothing is said about it', async () => {
    const t = await open()

    assert.equal(t.k.all('[role=tablist]').length, 0)
    assert.equal(t.tab("I'm teaching"), null)
    assert.equal(t.k.all('[role=alert]').length, 0)
  })

  it('is not drawn, and does not complain, when the server has no such route (404)', async () => {
    const t = await open({ teaching: { status: false, message: 'Not found.', __status: 404 } })

    assert.equal(t.tab("I'm teaching"), null)
    assert.equal(t.k.all('[role=alert]').length, 0)
    assert.match(t.k.bodyText(), /Upcoming Sessions/, 'the schedule is untouched')
  })

  it('is drawn for a trainer, with what is coming first, the past 30 days after it, and the people still to mark', async () => {
    const t = await open({ teaching: { status: true, data: { is_trainer: true, sessions: TEACHING } } })

    assert.deepEqual(t.k.all('[role=tab]').map((x) => x.textContent), ['Schedule', "I'm teaching"])
    await t.k.click(t.tab("I'm teaching")!)
    await t.k.tick(80)

    const panel = t.k.one('[role=tabpanel]:not([hidden])')!
    const text = panel.textContent ?? ''
    assert.ok(text.indexOf('Today and coming up') < text.indexOf('Data privacy refresher'))
    assert.ok(text.indexOf('Data privacy refresher') < text.indexOf('Past 30 days'))
    assert.ok(text.indexOf('Past 30 days') < text.indexOf('Fire drill briefing'))
    // The server's counts are exclusive by status: 2 still "registered", 1 attended, 1 no-show. Four people hold a seat; two are still to mark.
    assert.match(text, /4 \/ 20 registered/, 'seats held is registered + attended + no-show')
    assert.match(text, /1 attended, 1 no-show/)
    assert.match(text, /2 to mark/, 'a session that has ended names the people still to mark: the plain "registered" count')
    assert.doesNotMatch(text, /0 to mark/)
    assert.equal(t.k.withText('Export'), null, 'the schedule\'s own actions are not shown on this tab')
    assert.deepEqual(await axeViolations(t.k.w.document.body), [])
  })

  async function toSheet(setup: Setup = {}) {
    const t = await open({ teaching: { status: true, data: { is_trainer: true, sessions: TEACHING } }, ...setup })
    await t.k.click(t.tab("I'm teaching")!)
    await t.k.tick(80)
    const row = t.k.all('button').find((b) => b.getAttribute('aria-label')?.startsWith('Fire drill briefing'))!
    await t.k.click(row)
    await t.k.tick(100)
    return t
  }

  it('lists the attendees with a pressed state for who is marked, and marks one person at a time', async () => {
    const t = await toSheet()
    const sheet = t.dialogs()[0]

    assert.match(sheet.textContent ?? '', /Fire drill briefing/)
    assert.match(sheet.textContent ?? '', /Seats4 of 20/, 'the sheet header counts seats held, not the unmarked')
    assert.match(sheet.textContent ?? '', /counts this session toward their progress in the course/)
    assert.match(sheet.textContent ?? '', /4 registered · 1 attended · 1 no-show · 2 not marked/)

    const group = (name: string) => sheet.querySelector(`[role=group][aria-label="Attendance for ${name}"]`)!
    assert.equal(group('Ravi Iyer').querySelectorAll('[aria-pressed=true]')[0]?.textContent?.trim(), 'Attended')
    assert.equal(group('Meera Das').querySelectorAll('[aria-pressed=true]')[0]?.textContent?.trim(), 'No-show')
    assert.equal(group('Asha Menon').querySelectorAll('[aria-pressed=true]').length, 0)

    await t.k.click(Array.from(group('Asha Menon').querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Attended')!)
    await t.k.tick(100)

    const sent = t.to('/lms/sessions/5/attendance')
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body?.user_ids, [71])
    assert.equal(sent[0].body?.status, 'attended')
  })

  it('takes a person back to registered when the pressed button is pressed again', async () => {
    const t = await toSheet()
    const sheet = t.dialogs()[0]
    const raviAttended = Array.from(sheet.querySelectorAll('[role=group][aria-label="Attendance for Ravi Iyer"] button')).find((b) => b.textContent?.trim() === 'Attended')!

    await t.k.click(raviAttended)
    await t.k.tick(100)

    assert.equal(t.to('/lms/sessions/5/attendance')[0].body?.status, 'registered')
  })

  it('asks before "Mark all attended", says how many, and sends only the people not yet marked', async () => {
    const t = await toSheet()

    await t.k.click(t.inDialog('Mark all attended')!)
    await t.k.tick(80)

    const confirm = t.k.one('[role=alertdialog]')!
    assert.match(confirm.textContent ?? '', /Mark 2 people as attended\?/)
    assert.match(confirm.textContent ?? '', /This records 2 people as attended\. Each one's attendance counts toward Fire safety basics\. 1 marked no-show stays as it is\./)
    assert.equal(t.to('/lms/sessions/5/attendance').length, 0, 'nothing is written before the person confirms')

    await t.k.click(t.inDialog('Mark 2 attended')!)
    await t.k.tick(120)

    const sent = t.to('/lms/sessions/5/attendance')
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body?.user_ids, [71, 74], 'the attended and the no-show are left alone')
    assert.equal(sent[0].body?.status, 'attended')
    assert.equal(t.k.one('[role=alertdialog]'), null)
  })

  it('shows the server\'s refusal when marking fails, and keeps the sheet', async () => {
    const t = await toSheet({ attendance: () => ({ status: false, message: 'You are not the trainer of this session.', __status: 403 }) })
    const asha = Array.from(t.dialogs()[0].querySelectorAll('[role=group][aria-label="Attendance for Asha Menon"] button')).find((b) => b.textContent?.trim() === 'No-show')!

    await t.k.click(asha)
    await t.k.tick(100)

    assert.match(t.dialogs()[0].querySelector('[role=alert]')?.textContent ?? '', /You are not the trainer of this session\./)
  })

  it('is read-only, with the server\'s reason, when the session says attendance is closed', async () => {
    const closed = TEACHING.map((s) => (s.id === 5 ? { ...s, can_mark: false, mark_closed_reason: 'Attendance closed 7 days after the session.' } : s))
    const t = await toSheet({ teaching: { status: true, data: { is_trainer: true, sessions: closed } } })
    const sheet = t.dialogs()[0]

    assert.match(sheet.textContent ?? '', /Attendance closed 7 days after the session\./)
    assert.equal(t.inDialog('Mark all attended'), null)
    assert.ok(Array.from(sheet.querySelectorAll('[role=group] button')).every((b) => (b as HTMLButtonElement).disabled))
  })
})
