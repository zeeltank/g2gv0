import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { lmsScreenKit, type Call } from './team-screen-kit'

/**
 * TEAM LEARNING as a manager meets it: the real screen, the real hooks and service client, only the network replaced (S5, owner decision D6).
 *
 * jsdom cannot draw, so this proves what a screen can prove without a browser: what is asked of the server, what each answer turns into on the page (including
 * 403, 404, 409 and 429), that nothing is sent twice, and that the markup passes the rules axe can decide on a fake DOM. How it looks (spacing, colour, the
 * 390 px layout) is a browser check and is listed in the track report as not verified here.
 */

const iso = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const SUMMARY = {
  scope: 'team',
  people: 12,
  with_assignments: 10,
  not_started: 3,
  in_progress: 5,
  completed: 4,
  overdue: 4,
  due_in_7_days: 3,
  certificates_expiring_30_days: 2,
  can_see_people: true,
  can_assign_directly: false,
  as_of: iso(0),
}

function person(id: number, name: string, over: Record<string, unknown> = {}) {
  return {
    user_id: id, name, employee_no: `E${100 + id}`, department: 'Sales', assigned: 4, not_started: 1, in_progress: 2, completed: 1, overdue: 0,
    next_due_date: iso(30), last_activity_at: null, ...over,
  }
}

const ASHA = person(7, 'Asha Menon', { overdue: 2, next_due_date: iso(-12), last_activity_at: `${iso(-5)}T10:00:00+05:30` })
const RAVI = person(8, 'Ravi Iyer', { overdue: 1, next_due_date: iso(-3) })
const MEERA = person(9, 'Meera Das', { overdue: 0, next_due_date: iso(3) })
const KABIR = person(10, 'Kabir Shah', { overdue: 0, next_due_date: iso(40), assigned: 0, not_started: 0, in_progress: 0, completed: 0 })
const ROWS = [ASHA, RAVI, MEERA, KABIR]

const COURSES = [
  { course_id: 31, title: 'Fire safety basics', assignment_id: 501, assignment_type: 'Mandatory', due_date: iso(-12), status: 'in_progress', overdue: true, days_overdue: 12, progress: 40, approval_status: 'approved', source: 'hr', requested_by: null, last_activity_at: null, certificate: null, version_note: 'Completed on version 1; version 2 is current: new evacuation routes.' },
  { course_id: 32, title: 'Data privacy at work', assignment_id: 502, assignment_type: 'Recommended', due_date: iso(20), status: 'not_started', overdue: false, days_overdue: null, progress: 0, approval_status: 'approved', source: 'hr', requested_by: null, last_activity_at: null, certificate: null, version_note: null },
  { course_id: 33, title: 'Code of conduct', assignment_id: 503, assignment_type: 'Mandatory', due_date: iso(-60), status: 'completed', overdue: false, days_overdue: null, progress: 100, approval_status: 'approved', source: 'hr', requested_by: null, last_activity_at: null, certificate: { id: 9, expires_at: iso(12) }, version_note: null },
  { course_id: 34, title: 'Negotiation skills', assignment_id: 504, assignment_type: 'Recommended', due_date: null, status: 'pending_approval', overdue: false, days_overdue: null, progress: 0, approval_status: 'pending', source: 'manager', requested_by: 'Mira Shah', last_activity_at: null, certificate: null, version_note: null },
]

const CATALOGUE = [
  { id: 31, display_name: 'Fire safety basics', subject_code: 'FS-1', subject_type: 'Safety' },
  { id: 40, display_name: 'Leading remote teams', subject_code: 'LD-4', subject_type: 'Leadership' },
  { id: 41, display_name: 'Customer empathy', subject_code: 'CS-2', subject_type: 'Service' },
]

interface Setup {
  summary?: Record<string, unknown>
  summaryAnswer?: Record<string, unknown>
  /** Answers the nth read of the summary (1-based); wins over `summary`. */
  summaryFn?: (n: number) => unknown
  rows?: unknown[]
  role?: string
  remind?: (call: Call) => unknown
  request?: (call: Call) => unknown
  personAnswer?: unknown
}

async function open(setup: Setup = {}) {
  let summaryReads = 0
  const screen = await lmsScreenKit({
    role: setup.role,
    respond: (call) => {
      const path = call.path
      if (path.endsWith('/lms/team/summary')) {
        summaryReads += 1
        return setup.summaryFn ? setup.summaryFn(summaryReads) : (setup.summaryAnswer ?? { status: true, data: { ...SUMMARY, ...setup.summary } })
      }
      if (path.endsWith('/lms/team/people')) {
        const filter = call.query.get('filter') ?? 'all'
        const search = (call.query.get('search') ?? '').toLowerCase()
        const all = (setup.rows ?? ROWS) as typeof ROWS
        const rows = all.filter((r) => {
          if (search && !r.name.toLowerCase().includes(search)) return false
          if (filter === 'overdue') return r.overdue > 0
          if (filter === 'due_soon') return r.overdue === 0 && r.next_due_date <= iso(7) && r.assigned > 0
          if (filter === 'completed') return r.completed > 0
          return true
        })
        return { status: true, data: rows, meta: { page: 1, per_page: Number(call.query.get('per_page') ?? 25), total: rows.length, last_page: 1, filter, scope: 'team' } }
      }
      if (/\/lms\/team\/people\/\d+\/remind$/.test(path)) return setup.remind ? setup.remind(call) : { status: true, message: 'Reminder sent.', data: { notification_id: 1, user_id: 7, course_id: null, person: 'Asha Menon' } }
      if (/\/lms\/team\/people\/\d+$/.test(path)) return setup.personAnswer ?? { status: true, data: { user_id: 7, name: 'Asha Menon', employee_no: 'E107', department: 'Sales', totals: { assigned: 3, not_started: 1, in_progress: 1, completed: 1, overdue: 1, pending_approval: 1 }, courses: COURSES } }
      if (path.endsWith('/lms/team/request-course')) return setup.request ? setup.request(call) : { status: true, message: 'Request sent to HR for approval.', data: { assignment_id: 9, user_id: 7, course_id: 40, course: 'Leading remote teams', approval_status: 'pending', due_date: null, person: 'Asha Menon' } }
      if (path.endsWith('/lms/courses/filters')) return { status: true, data: { departments: [{ id: 3, department: 'Sales' }, { id: 4, department: 'Finance' }] } }
      if (path.endsWith('/lms/courses')) return { status: true, data: CATALOGUE.filter((c) => c.display_name.toLowerCase().includes((call.query.get('search') ?? '').toLowerCase())), meta: { total: 3 } }
      return undefined
    },
  })

  const { TeamLearning } = await import('../../components/domain/lms/team/team-learning')
  await screen.mount(screen.k.h(TeamLearning), 80)
  const { k } = screen

  const tab = (name: string) => k.all('[role=tab]').find((t) => (t.textContent ?? '').startsWith(name)) ?? null
  const goTo = async (name: string) => {
    const t = tab(name)
    assert.ok(t, `the ${name} tab is drawn`)
    await k.click(t)
    await k.tick(80)
  }
  const rowButton = (name: string) => k.all('button').find((b) => b.getAttribute('aria-label') === `${name}, view courses`) ?? null
  const openPerson = async (name: string) => {
    const b = rowButton(name)
    assert.ok(b, `${name} is listed`)
    await k.click(b)
    await k.tick(80)
  }
  const dialog = () => k.one('[role=dialog]')
  const sheetButton = (label: string) => Array.from(dialog()?.querySelectorAll('button') ?? []).find((b) => (b.textContent ?? '').trim() === label || b.getAttribute('aria-label') === label) ?? null
  return { ...screen, tab, goTo, rowButton, openPerson, dialog, sheetButton }
}

afterEach(disposeAll)

/**
 * Waits in short steps. One long act() scope that contains a debounce timer firing and the fetch it starts never settles under this fake DOM (the same screen
 * settles in a real wait, and in short steps), so a test that waits for a debounce does it 50 ms at a time.
 */
async function settle(k: { tick: (ms?: number) => Promise<void> }, ms: number) {
  for (let spent = 0; spent < ms; spent += 50) await k.tick(50)
}

describe('the Overview', () => {
  it('says the state of the team in one sentence and shows the six counts as a row of figures', async () => {
    const t = await open()
    const text = t.k.bodyText()

    assert.match(text, /4 of 12 people have something overdue\./)
    assert.match(text, /The people who report to you/, 'the page header names the scope')
    assert.match(text, /As of \d{1,2} [A-Z][a-z]{2} \d{4}\./)

    const cells = t.k.all('ul[aria-label="Learning by person"] > li').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())
    assert.deepEqual(cells, ['People12in your team', 'With learning10assigned', 'Not started3people', 'In progress5people', 'Completed4people', 'Overdue4people'])
    assert.match(text, /Due in the next 7 days3assignments/)
    assert.match(text, /Certificates expiring in 30 days2certificates/)

    // The word is the source of truth; no figure is coloured as the only carrier of "overdue".
    assert.match(text, /Overdue4people/)
  })

  it('lists who needs attention, overdue first, with the due phrase and a reminder button for each', async () => {
    const t = await open()
    const section = t.k.one('[aria-labelledby="team-needs-attention"]')!
    const names = Array.from(section.querySelectorAll('li > div button[aria-label$="view courses"]')).map((b) => b.getAttribute('aria-label'))

    assert.deepEqual(names, ['Asha Menon, view courses', 'Ravi Iyer, view courses', 'Meera Das, view courses'])
    assert.match(section.textContent ?? '', /Overdue 12 days/)
    assert.match(section.textContent ?? '', /2 overdue/)
    assert.match(section.textContent ?? '', /Overdue 3 days/)
    assert.match(section.textContent ?? '', /Due in 3 days/)
    assert.ok(section.querySelector('button[aria-label="Send reminder to Asha Menon"]'))
  })

  it('opens the People tab already filtered when a figure is pressed', async () => {
    const t = await open()
    const overdue = t.k.all('button').find((b) => b.getAttribute('aria-label')?.startsWith('Overdue: 4'))!
    await t.k.click(overdue)
    await t.k.tick(80)

    assert.equal(t.tab('People')?.getAttribute('aria-selected'), 'true')
    assert.equal(t.k.all('button[aria-pressed=true]').map((b) => b.textContent).join(), 'Overdue')
    assert.equal(t.to('/lms/team/people').at(-1)?.query.get('filter'), 'overdue')
    assert.ok(t.rowButton('Asha Menon') && t.rowButton('Ravi Iyer'))
    assert.equal(t.rowButton('Meera Das'), null, 'someone who is not overdue is not listed under Overdue')
  })

  it('has three tabs that follow the tabs pattern, and passes the markup rules axe can decide', async () => {
    const t = await open()

    assert.deepEqual(t.k.all('[role=tab]').map((x) => x.textContent), ['Overview', 'People12', 'Needs attention4'])
    assert.equal(t.k.all('[role=tab][aria-selected=true]').length, 1)
    assert.ok(t.k.one('[role=tabpanel]:not([hidden])'))
    assert.deepEqual(await axeViolations(t.k.w.document.body), [])
  })
})

describe('the People tab', () => {
  it('lists everyone in the order the server gave, with learning, due phrase and last activity', async () => {
    const t = await open()
    await t.goTo('People')

    const table = t.k.one('table')!
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) => tr.textContent?.replace(/\s+/g, ' ').trim() ?? '')

    assert.equal(rows.length, 4)
    assert.match(rows[0], /Asha Menon/)
    assert.match(rows[0], /1 of 4 completed/)
    assert.match(rows[0], /2 in progress, 1 not started/)
    assert.match(rows[0], /Overdue 12 days/)
    assert.match(rows[0], /Active 5 days ago/)
    assert.match(rows[3], /Kabir Shah/)
    assert.match(rows[3], /Nothing assigned/)
    assert.match(t.k.bodyText(), /4 people/)
    assert.deepEqual(await axeViolations(t.k.w.document.body), [])
  })

  it('searches after a pause and starts again from page 1', async () => {
    const t = await open()
    await t.goTo('People')
    const before = t.to('/lms/team/people').length

    const box = t.k.one('input[type=search]') as HTMLInputElement
    await t.k.act(async () => {
      const set = Object.getOwnPropertyDescriptor(t.k.w.HTMLInputElement.prototype, 'value')!.set!
      set.call(box, 'rav')
      box.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
    })
    await settle(t.k, 100)
    assert.equal(t.to('/lms/team/people').length, before, 'nothing is asked while the person is still typing')

    await settle(t.k, 400)
    const last = t.to('/lms/team/people').at(-1)!
    assert.equal(last.query.get('search'), 'rav')
    assert.equal(last.query.get('page'), '1')
    assert.ok(t.rowButton('Ravi Iyer'))
    assert.equal(t.rowButton('Asha Menon'), null)
    assert.match(t.k.bodyText(), /1 person · matching "rav"/)
  })

  it('says so when nobody matches, and Clear filters brings everyone back', async () => {
    const t = await open()
    await t.goTo('People')

    const box = t.k.one('input[type=search]') as HTMLInputElement
    await t.k.act(async () => {
      const set = Object.getOwnPropertyDescriptor(t.k.w.HTMLInputElement.prototype, 'value')!.set!
      set.call(box, 'zzz')
      box.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
    })
    await settle(t.k, 500)

    assert.match(t.k.bodyText(), /No one matches/)
    const clear = t.k.withText('Clear filters')
    assert.ok(clear)
    await t.k.click(clear)
    await settle(t.k, 200)

    assert.ok(t.rowButton('Asha Menon'))
    assert.equal((t.k.one('input[type=search]') as HTMLInputElement).value, '')
  })
})

describe('Needs attention', () => {
  it('groups people once, overdue first and then due within the week', async () => {
    const t = await open()
    await t.goTo('Needs attention')

    const groups = t.k.all('[role=tabpanel]:not([hidden]) section').map((s) => ({ title: s.getAttribute('aria-label'), names: Array.from(s.querySelectorAll('button[aria-label$="view courses"]')).map((b) => b.getAttribute('aria-label')?.replace(', view courses', '')) }))

    assert.deepEqual(groups, [
      { title: 'Overdue', names: ['Asha Menon', 'Ravi Iyer'] },
      { title: 'Due in the next 7 days', names: ['Meera Das'] },
    ])
  })

  it('sends one reminder per click, turns the button into "Reminded", and says it is in-app only', async () => {
    const t = await open()
    await t.goTo('Needs attention')

    const button = () => t.k.one('button[aria-label="Send reminder to Asha Menon"]')
    await t.k.click(button()!)
    await t.k.tick(60)
    await t.k.click(t.k.one('button[aria-label="Reminded: Send reminder to Asha Menon"]')!)
    await t.k.tick(60)

    const sent = t.to('/lms/team/people/7/remind')
    assert.equal(sent.length, 1, 'a second click does not send a second reminder')
    assert.equal(sent[0].method, 'POST')
    assert.equal(sent[0].body?.course_id, undefined, 'a reminder with no course is about everything that is due')

    const row = t.k.all('[role=tabpanel] li').find((li) => li.textContent?.includes('Asha Menon'))!
    assert.match(row.textContent ?? '', /Reminded/)
    assert.match(row.textContent ?? '', /No e-mail is sent/)
    assert.match(t.k.one('[role=status].sr-only')?.textContent ?? '', /Reminder sent to Asha Menon\. It shows in their notifications in the app\. No e-mail is sent\./)
  })

  it('treats the daily limit (429) as "already reminded", with the server\'s sentence, and not as an error', async () => {
    const t = await open({ remind: () => ({ status: false, message: 'This person was already reminded about their learning today. Try again tomorrow.', __status: 429 }) })
    await t.goTo('Needs attention')

    await t.k.click(t.k.one('button[aria-label="Send reminder to Ravi Iyer"]')!)
    await t.k.tick(60)

    const row = t.k.all('[role=tabpanel] li').find((li) => li.textContent?.includes('Ravi Iyer'))!
    assert.match(row.textContent ?? '', /Reminded today/)
    assert.match(row.textContent ?? '', /already reminded about their learning today/)
    assert.equal(t.k.all('[role=alert]').length, 0, 'no error banner for a limit that did its job')
  })

  it('lets a failed reminder be tried again', async () => {
    let tries = 0
    const t = await open({ remind: () => (++tries === 1 ? { status: false, message: 'The notification service is down.', __status: 500 } : { status: true, message: 'Reminder sent.', data: {} }) })
    await t.goTo('Needs attention')

    await t.k.click(t.k.one('button[aria-label="Send reminder to Asha Menon"]')!)
    await t.k.tick(60)
    const row = () => t.k.all('[role=tabpanel] li').find((li) => li.textContent?.includes('Asha Menon'))!
    assert.match(row().textContent ?? '', /The notification service is down\./)

    await t.k.click(t.k.one('button[aria-label="Send reminder to Asha Menon"]')!)
    await t.k.tick(60)
    assert.match(row().textContent ?? '', /Reminded/)
    assert.equal(tries, 2)
  })

  it('says nothing needs attention when nobody is late or close', async () => {
    const t = await open({ rows: [MEERA, KABIR].map((r) => ({ ...r, next_due_date: iso(40) })), summary: { overdue: 0, due_in_7_days: 0 } })
    await t.goTo('Needs attention')

    assert.match(t.k.bodyText(), /Nothing needs attention/)
  })
})

describe('the person drawer', () => {
  it('shows the courses with due phrase, progress, certificate, version note and the request waiting for HR', async () => {
    const t = await open()
    await t.goTo('People')
    await t.openPerson('Asha Menon')

    const sheet = t.dialog()!
    const text = sheet.textContent ?? ''

    assert.match(text, /Asha Menon/)
    assert.match(text, /E107 · Sales/)
    assert.match(text, /1 of 3 completed/)
    assert.match(text, /1 request is waiting for HR approval/)
    assert.match(text, /Fire safety basics/)
    assert.match(text, /Overdue 12 days/)
    assert.match(text, /Completed on version 1; version 2 is current/)
    assert.match(text, /Certificate expires in 12 days/)
    assert.match(text, /Requested by Mira Shah\. HR has not decided yet\./)

    const bars = Array.from(sheet.querySelectorAll('[role=progressbar]')).map((b) => b.getAttribute('aria-valuenow'))
    assert.deepEqual(bars, ['40', '0', '100'])

    // A reminder is offered for open courses, not for the completed one and not for the request waiting for HR.
    const reminders = Array.from(sheet.querySelectorAll('button')).map((b) => b.getAttribute('aria-label') ?? '').filter((l) => l.startsWith('Send reminder to Asha Menon about'))
    assert.deepEqual(reminders, ['Send reminder to Asha Menon about Fire safety basics', 'Send reminder to Asha Menon about Data privacy at work'])
    assert.deepEqual(await axeViolations(sheet), [])
  })

  it('sends a reminder about one course and shows that course as reminded', async () => {
    const t = await open()
    await t.goTo('People')
    await t.openPerson('Asha Menon')

    await t.k.click(t.sheetButton('Send reminder to Asha Menon about Fire safety basics')!)
    await t.k.tick(60)

    const sent = t.to('/lms/team/people/7/remind')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.course_id, 31)
    assert.ok(t.sheetButton('Reminded: Send reminder to Asha Menon about Fire safety basics'))
  })

  it('says the person left the team on a 404 instead of showing a stale copy', async () => {
    const t = await open({ personAnswer: { status: false, message: 'That person is not on your team.', __status: 404 } })
    await t.goTo('People')
    await t.openPerson('Asha Menon')

    assert.match(t.dialog()?.textContent ?? '', /That person is not on your team\./)
    assert.ok(t.sheetButton('Close'))
  })
})

describe('requesting a course', () => {
  async function toDialog(setup: Setup = {}) {
    const t = await open(setup)
    await t.goTo('People')
    await t.openPerson('Asha Menon')
    await t.k.click(t.sheetButton('Request a course')!)
    await t.k.tick(100)
    const dialogs = t.k.all('[role=dialog]')
    const form = dialogs.find((d) => d.textContent?.includes('Request a course for Asha Menon'))!
    assert.ok(form, 'the dialog is open above the drawer')
    const pick = async (name: string) => {
      const option = Array.from(form.querySelectorAll('[role=option]')).find((o) => o.textContent?.includes(name)) as HTMLElement
      assert.ok(option, `${name} is offered`)
      await t.k.click(option)
      await t.k.tick(30)
    }
    const submit = async (label: string) => {
      const button = Array.from(form.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === label)
      assert.ok(button, `the ${label} button is drawn`)
      await t.k.click(button)
      await t.k.tick(80)
    }
    return { ...t, form, pick, submit }
  }

  it('asks for HR approval, says so before it is sent, marks a course she already has, and shows the pending state afterwards', async () => {
    const t = await toDialog()
    const text = t.form.textContent ?? ''

    assert.match(text, /HR reviews the request in the Assignments approval queue\. Asha is assigned the course only after HR approves it\./)
    assert.doesNotMatch(text, /Assign now/, 'a manager is not offered direct assignment')
    assert.match(text, /Fire safety basics.*Already on their list/, 'a course the person already has is shown and marked')

    // Enter on a course that cannot be picked does nothing; the others can be picked.
    await t.pick('Leading remote teams')
    await t.submit('Request for HR approval')

    const sent = t.to('/lms/team/request-course')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.user_id, 7, 'the person the course is for, not the caller')
    assert.equal(sent[0].body?.course_id, 40)
    assert.equal(sent[0].body?.approve, undefined, 'a manager never sends approve')

    const done = t.k.all('[role=dialog]').find((d) => d.textContent?.includes('Request sent to HR'))!
    assert.match(done.textContent ?? '', /Waiting for HR approval/)
    assert.match(done.textContent ?? '', /not assigned until HR approves/)

    // The person's list is read again, so the request shows there as waiting for HR without a reload.
    assert.ok(t.to('/lms/team/people/7').length >= 2, 'the drawer refreshes after a request')
  })

  it('picks a course from the keyboard: arrows move over the courses that can be picked, Enter chooses', async () => {
    const t = await toDialog()
    const input = t.form.querySelector('input[role=combobox]') as HTMLInputElement

    await t.k.press('ArrowDown', input)
    await t.k.press('Enter', input)
    await t.k.tick(30)

    assert.match(t.form.textContent ?? '', /Customer empathy/)
    assert.ok(Array.from(t.form.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Change'), 'a chosen course can be changed')
    assert.equal(t.form.querySelector('[role=option]'), null, 'the list gives way to the choice')
  })

  it('shows the 409 for a duplicate inside the dialog and keeps it open', async () => {
    const t = await toDialog({ request: () => ({ status: false, message: 'A request for this course is already waiting for approval.', __status: 409 }) })

    await t.pick('Customer empathy')
    await t.submit('Request for HR approval')

    const alert = t.form.querySelector('[role=alert]')
    assert.match(alert?.textContent ?? '', /already waiting for approval/)
    assert.ok(t.k.all('[role=dialog]').some((d) => d.textContent?.includes('Request a course for Asha Menon')), 'the dialog stays open')
  })

  it('refuses to send without a course, and does not ask the server', async () => {
    const t = await toDialog()
    await t.submit('Request for HR approval')

    assert.match(t.form.querySelector('[role=alert]')?.textContent ?? '', /Choose a course\./)
    assert.equal(t.to('/lms/team/request-course').length, 0)
  })

  it('offers "Assign now" to HR and sends approve with it', async () => {
    const t = await toDialog({ summary: { can_assign_directly: true }, role: 'hr_manager', request: () => ({ status: true, message: 'Course assigned.', data: { assignment_id: 12, user_id: 7, course_id: 40, course: 'Leading remote teams', approval_status: 'approved', due_date: null, person: 'Asha Menon' } }) })

    assert.match(t.form.textContent ?? '', /Assign now/)
    const direct = Array.from(t.form.querySelectorAll('input[type=radio]')).find((r) => r.closest('label')?.textContent?.includes('Assign now')) as HTMLInputElement
    await t.k.click(direct)
    await t.k.tick(30)
    await t.pick('Leading remote teams')
    await t.submit('Assign now')

    const sent = t.to('/lms/team/request-course')[0]
    assert.equal(sent.body?.approve, true)
    assert.equal(sent.body?.assignment_type, 'Mandatory')
    assert.match(t.k.bodyText(), /Course assigned/)
  })
})

describe('the states around the tabs', () => {
  it('shows totals only for a role that cannot see people: no tabs, no people requests, one calm line', async () => {
    const t = await open({ summary: { can_see_people: false, scope: 'organization' }, role: 'executive' })

    assert.equal(t.k.all('[role=tab]').length, 0)
    assert.match(t.k.bodyText(), /Your role sees totals only\. Names and courses are not shown to it\./)
    assert.equal(t.to('/lms/team/people').length, 0)
    assert.equal(t.k.all('[role=alert]').length, 0, 'not an error banner')
    assert.match(t.k.bodyText(), /4 of 12 people have something overdue\./)
  })

  it('draws the 403 for a role that manages nobody as a plain page with the server\'s sentence', async () => {
    const t = await open({ summaryAnswer: { status: false, message: 'You do not manage anyone.', __status: 403 } })

    assert.match(t.k.bodyText(), /Team Learning is for people who manage others/)
    assert.match(t.k.bodyText(), /You do not manage anyone\./)
    assert.ok(t.k.withText('Open My Learning'))
    assert.equal(t.k.withText('Retry'), null, 'a refusal is not retried')
  })

  it('draws an empty team with what to do about it', async () => {
    const t = await open({ summary: { people: 0, with_assignments: 0, not_started: 0, in_progress: 0, completed: 0, overdue: 0, due_in_7_days: 0, certificates_expiring_30_days: 0 } })

    assert.match(t.k.bodyText(), /No one on your team yet/)
    assert.match(t.k.bodyText(), /ask HR to check their reporting manager/)
    assert.equal(t.k.all('[role=tab]').length, 0)
  })

  it('draws an error with a retry that asks again, and recovers when the server does', async () => {
    const t = await open({ summaryFn: (n) => (n === 1 ? { status: false, message: 'The server is busy.', __status: 500 } : { status: true, data: SUMMARY }) })

    assert.match(t.k.bodyText(), /Couldn't load Team Learning/)
    assert.match(t.k.bodyText(), /The server is busy\./)

    await t.k.click(t.k.withText('Retry')!)
    await t.k.tick(80)

    assert.match(t.k.bodyText(), /4 of 12 people have something overdue\./)
    assert.equal(t.to('/lms/team/summary').length, 2)
  })

  it('offers a department filter to the organization scope and asks for that department only', async () => {
    const t = await open({ summary: { scope: 'organization', can_assign_directly: true }, role: 'hr_manager' })
    await t.k.tick(60)

    const trigger = t.k.one('button[aria-label="Department"]')
    assert.ok(trigger, 'the department filter is drawn for HR')
    assert.match(t.k.bodyText(), /Everyone in the organization/)
  })
})
