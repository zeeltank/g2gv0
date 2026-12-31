/**
 * EXIT CLOSES THE DOORS, ON THE REAL OFFBOARDING SCREEN (30 Dec 2026, S2).
 *
 * The real screen, the real service and the real API client, as HR; only the network is replaced. Pinned here: the "two doors" card and the list of what is waiting sit in the case file under
 * the Clearance tab (and are not asked for on any other tab); every call goes to the address the contract gives, with the bearer header and no token in the address; a button posts to its own
 * address and shows the fresh card and the server's sentence; and a "Hand over" posts every id to the existing task and reporting-line endpoints.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { pageText, textOf } from './my-test-kit'
import { CARD, HANDOVER, card } from './exit-access-kit'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const FILTERS = { departments: [], employees: [], reasons: [{ value: 'Relocation', label: 'Relocation' }], exit_types: [{ value: 'voluntary', label: 'Voluntary' }], owners: [] }
const OVERVIEW = { kpis: [], totals: { total_exits: 1, resignations: 1, notice_period: 1, clearance_pending: 0, exit_interviews: 0, closed: 0 } }

const CASE = {
  id: '11', caseId: 'EC-2026-00011',
  employee: { name: 'Anita Joshi', id: 'E-412', initials: 'AJ', title: 'Teacher', manager: 'Meera Shah', manager_id: '9', doj: '01 Jun 2022' },
  department: 'Science', location: 'Surat Campus', exitReason: 'Relocation', exitType: 'voluntary', status: 'Notice Period', withdrawal: null,
  owner: 'Priya Nair', updatedOn: '20 Dec 2026', noticeDate: '2026-12-20', lastWorkingDay: '19 Jan 2027',
  clearance_tasks: [{ id: 'c1', department: 'IT', item: 'Return laptop', status: 'Pending' }],
  documents: [], comments: [], activity_log: [], exit_interview_done: false, exit_interview_date: null, exit_interview_notes: '',
}

const OPEN_CARD = card({
  case_id: 11,
  person: { id: 98, name: 'Anita Joshi' },
  work_access: { state: 'due', enforced: true, closes_after: '2027-01-19', closed_at: null, closed_by: null },
  can: { close_work: true, switch_off_login: true, restore: false },
  why_not: { restore: 'The exit has not been withdrawn.' },
})

const CLOSED_CARD = card({ ...OPEN_CARD, work_access: { state: 'closed', enforced: true, closes_after: '2027-01-19', closed_at: '2027-01-20 07:00:00', closed_by: 'Priya Nair' }, can: { close_work: false, switch_off_login: true, restore: false }, why_not: { close_work: 'Work access is already closed.' } })

const PEOPLE_ROWS = [
  { id: 98, first_name: 'Anita', last_name: 'Joshi' },
  { id: 71, first_name: 'Ravi', last_name: 'Shah' },
  { id: 55, first_name: 'Meera', last_name: 'Joshi' },
]

interface ServerOptions {
  onCloseWork?: (call: Call) => unknown
  onTasks?: (call: Call) => unknown
  onReports?: (call: Call) => unknown
}

function respond(options: ServerOptions = {}) {
  return (call: Call): unknown => {
    const path = call.path
    if (path.endsWith('/offboarding/filters')) return { status: 1, message: 'ok', data: FILTERS }
    if (path.endsWith('/offboarding/overview')) return { status: 1, message: 'ok', data: OVERVIEW }
    if (call.method === 'GET' && path.endsWith('/offboarding/cases')) return { status: 1, message: 'ok', data: [CASE], pagination: { page: 1, per_page: 10, total: 1, last_page: 1 } }
    if (call.method === 'GET' && /\/offboarding\/cases\/11$/.test(path)) return { status: 1, message: 'ok', data: CASE }
    if (call.method === 'GET' && /\/offboarding\/cases\/11\/access$/.test(path)) return { status: 1, data: OPEN_CARD }
    if (call.method === 'GET' && /\/offboarding\/cases\/11\/handover$/.test(path)) return { status: 1, data: HANDOVER }
    if (call.method === 'POST' && /\/offboarding\/cases\/11\/access\/close-work$/.test(path)) {
      return options.onCloseWork ? options.onCloseWork(call) : { status: 1, message: 'Work access closed for Anita Joshi. They can still open their payslips and documents until 18 Feb 2027.', data: CLOSED_CARD }
    }
    if (path.endsWith('/table_data')) return PEOPLE_ROWS
    if (call.method === 'POST' && path.endsWith('/task-management/workspace/bulk/reassign')) {
      return options.onTasks ? options.onTasks(call) : { status: 1, message: 'ok', data: { results: [{ task_id: '5512', ok: true, reason: null }, { task_id: '5513', ok: false, reason: 'HR may not hand over this task.' }], summary: { succeeded: 1, failed: 1 } } }
    }
    if (call.method === 'POST' && path.endsWith('/reporting-line/bulk')) return options.onReports ? options.onReports(call) : { status: 1, message: 'ok', data: {} }

    return undefined
  }
}

async function mountScreen(options: ServerOptions = {}): Promise<Screen> {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: '/module/talent-management/offboarding', respond: respond(options) })
  active = screen
  const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
  await screen.mount(screen.k.h(OffboardingCenter, null), 150)
  await waitFor(screen.k, () => pageText(screen).includes('Anita Joshi'), 'the case in the list', 80)
  return screen
}

async function openCase(screen: Screen) {
  const row = screen.k.all('tr').find((candidate) => (candidate.textContent ?? '').includes('Anita Joshi'))
  assert.ok(row, 'the row of Anita Joshi')
  await screen.k.click(row)
  await waitFor(screen.k, () => screen.calls.some((call) => call.method === 'GET' && /\/offboarding\/cases\/11$/.test(call.path)) && pageText(screen).includes('Exit Details'), 'the case file', 80)
  await screen.k.tick(30)
}

async function openTab(screen: Screen, name: string) {
  const tab = screen.k.all('[role="dialog"] button').find((button) => (button.textContent ?? '').trim().toLowerCase() === name)
  assert.ok(tab, `the ${name} tab`)
  await screen.k.click(tab)
  await screen.k.tick(20)
}

const cardNow = (screen: Screen) => screen.k.all('[role="dialog"] section').find((section) => textOf(section.querySelector('h4')) === 'Access after leaving')
const listNow = (screen: Screen) => screen.k.all('[role="dialog"] section').find((section) => textOf(section.querySelector('h4')) === 'Waiting on this person')
const drawerButton = (screen: Screen, label: string) => screen.k.all('[role="dialog"] button').find((button) => textOf(button) === label && !button.closest('[role="alertdialog"]')) as HTMLElement | undefined
/** The box with the people picker: the case file's own drawer is a dialog too, so the box is the one that holds the picker. */
const handBox = (screen: Screen) => screen.k.all('[role="dialog"]').find((dialog) => dialog.querySelector('button[role="combobox"]'))
const inQuestion = (screen: Screen, label: string) => Array.from(screen.k.one('[role="alertdialog"]')?.querySelectorAll('button') ?? []).find((button) => textOf(button) === label) as HTMLElement | undefined

describe('the case file', () => {
  it('has the two doors and what is waiting under the Clearance tab, in plain words', async () => {
    const screen = await mountScreen()
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => Boolean(cardNow(screen)) && textOf(cardNow(screen)).includes('Work access') && textOf(listNow(screen)).includes('Open tasks'), 'the card and the list', 80)

    assert.match(textOf(cardNow(screen)), /Work access\s*Ready to close\s*The last working day has passed. Close it when you are ready./)
    assert.match(textOf(cardNow(screen)), /Login\s*On\s*Switches off after 29 Sep 2026/)
    assert.match(textOf(cardNow(screen)), /for 30 days/)
    assert.match(textOf(listNow(screen)), /Open tasks\s*12/)
    assert.match(textOf(listNow(screen)), /Prepare Q3 hiring plan\s*Due 5 Sep 2026/)
    assert.ok(textOf(screen.k.one('[role="dialog"]')).includes('Return laptop'), 'the clearance checklist is still there, above')
  })

  it('does not ask for any of it on another tab', async () => {
    const screen = await mountScreen()
    await openCase(screen)

    assert.equal(screen.calls.filter((call) => /\/(access|handover)$/.test(call.path)).length, 0, 'the overview tab does not read the doors')
    assert.equal(cardNow(screen), undefined)
  })

  it('asks each of the two at the address the contract gives, with the bearer header and no token in the address', async () => {
    const screen = await mountScreen()
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => screen.to('/offboarding/cases/11/access', 'GET').length > 0 && screen.to('/offboarding/cases/11/handover', 'GET').length > 0, 'both reads', 80)

    for (const suffix of ['/offboarding/cases/11/access', '/offboarding/cases/11/handover']) {
      const [call] = screen.to(suffix, 'GET')
      assert.ok(call.path.startsWith('/api/'), `${suffix} is under /api`)
      assert.equal(call.headers.Authorization, 'Bearer test-token', 'the credential is in the header')
      assert.equal(call.query.get('sub_institute_id'), '6', 'the organisation, as the other offboarding reads send it')
      assert.equal(call.query.get('type'), 'API')
    }
  })
})

describe('closing work access', () => {
  it('posts to its own address after the question, then shows the fresh card and the server’s sentence', async () => {
    const screen = await mountScreen()
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => Boolean(drawerButton(screen, 'Close work access')), 'the button', 80)

    await screen.k.click(drawerButton(screen, 'Close work access')!)
    await screen.k.tick(20)
    assert.match(textOf(screen.k.one('[role="alertdialog"]')), /Close work access for Anita Joshi\?/)
    assert.equal(screen.to('/offboarding/cases/11/access/close-work', 'POST').length, 0, 'nothing is sent before the answer')

    await screen.k.click(inQuestion(screen, 'Close work access')!)
    await waitFor(screen.k, () => screen.to('/offboarding/cases/11/access/close-work', 'POST').length === 1 && pageText(screen).includes('Closed on 20 Jan 2027 by Priya Nair'), 'the fresh card', 80)

    const [call] = screen.to('/offboarding/cases/11/access/close-work', 'POST')
    assert.equal((call.body as { sub_institute_id?: string }).sub_institute_id, '6', 'the organisation is in the body of a write')
    assert.match(pageText(screen), /Work access closed for Anita Joshi\. They can still open their payslips and documents until 18 Feb 2027\./)
    assert.ok(!drawerButton(screen, 'Close work access'), 'the button is gone')
  })

  it('shows the server’s sentence for a refusal and leaves the card as it was', async () => {
    const screen = await mountScreen({ onCloseWork: () => failure(422, 'The last working day (19 Jan 2027) has not passed yet.') })
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => Boolean(drawerButton(screen, 'Close work access')), 'the button', 80)

    await screen.k.click(drawerButton(screen, 'Close work access')!)
    await screen.k.tick(20)
    await screen.k.click(inQuestion(screen, 'Close work access')!)
    await waitFor(screen.k, () => pageText(screen).includes('has not passed yet'), 'the refusal', 80)

    assert.match(textOf(cardNow(screen)), /The last working day \(19 Jan 2027\) has not passed yet\./)
    assert.ok(drawerButton(screen, 'Close work access'), 'the button can be pressed again')
  })
})

describe('handing over', () => {
  async function openHandOver(screen: Screen, rowTitle: string) {
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => Boolean(listNow(screen)) && textOf(listNow(screen)).includes(rowTitle), 'the list', 80)
    const row = Array.from(listNow(screen)!.querySelectorAll('li')).find((item) => textOf(item.querySelector('h5')) === rowTitle)
    assert.ok(row, rowTitle)
    await screen.k.click(row.querySelector('button')!)
    await waitFor(screen.k, () => Boolean(screen.k.one('[role="dialog"] button[role="combobox"]')), 'the picker', 80)
  }

  async function pick(screen: Screen, person: string) {
    await screen.k.click(screen.k.one('[role="dialog"] button[role="combobox"]')!)
    await screen.k.tick(10)
    const option = screen.k.all('[role="option"]').find((candidate) => textOf(candidate) === person)
    assert.ok(option, `${person} can be picked`)
    await screen.k.click(option)
    await screen.k.tick(10)
  }

  it('offers the organisation’s current employees from the pick-list the task screens use, without the person who is leaving', async () => {
    const screen = await mountScreen()
    await openHandOver(screen, 'Open tasks')
    await screen.k.click(screen.k.one('[role="dialog"] button[role="combobox"]')!)
    await screen.k.tick(10)

    assert.deepEqual(screen.k.all('[role="option"]').map((option) => textOf(option)), ['Ravi Shah', 'Meera Joshi'])
    const [call] = screen.calls.filter((candidate) => candidate.path.endsWith('/table_data'))
    assert.equal(call.query.get('table'), 'tbluser')
    assert.equal(call.query.get('filters[status]'), '1')
  })

  it('posts every task id to the task endpoint, as text, with the person chosen, after one question', async () => {
    const screen = await mountScreen()
    await openHandOver(screen, 'Open tasks')
    await pick(screen, 'Ravi Shah')
    await screen.k.click(Array.from(handBox(screen)!.querySelectorAll('button')).find((button) => textOf(button) === 'Hand over')!)
    await screen.k.tick(20)

    assert.match(textOf(screen.k.one('[role="alertdialog"]')), /Hand over 2 open tasks to Ravi Shah\?/)
    assert.equal(screen.to('/task-management/workspace/bulk/reassign', 'POST').length, 0, 'nothing is sent before the answer')

    await screen.k.click(inQuestion(screen, 'Hand over')!)
    await waitFor(screen.k, () => screen.to('/task-management/workspace/bulk/reassign', 'POST').length === 1 && pageText(screen).includes('could not be handed over'), 'the answer', 80)

    const [call] = screen.to('/task-management/workspace/bulk/reassign', 'POST')
    const body = call.body as { task_ids: string[]; assignee_id: string; sub_institute_id: string; syear: string }
    assert.deepEqual(body.task_ids, ['5512', '5513'])
    assert.equal(body.assignee_id, '71')
    assert.equal(body.sub_institute_id, '6')
    assert.match(pageText(screen), /Handed over 1 of 2 tasks to Ravi Shah\. 1 could not be handed over\./)
    assert.match(pageText(screen), /Hand over the vendor list: HR may not hand over this task\./, 'the refused task is named, with the server’s reason')
    assert.equal(screen.to('/offboarding/cases/11/handover', 'GET').length, 2, 'the list is read again')
  })

  it('posts every person who reports to them, with the new manager, to the reporting-line endpoint', async () => {
    const screen = await mountScreen()
    await openHandOver(screen, 'People who report to them')
    await pick(screen, 'Meera Joshi')
    await screen.k.click(Array.from(handBox(screen)!.querySelectorAll('button')).find((button) => textOf(button) === 'Hand over')!)
    await screen.k.tick(20)

    assert.match(textOf(screen.k.one('[role="alertdialog"]')), /Make Meera Joshi the manager of 3 people\?/)

    await screen.k.click(inQuestion(screen, 'Hand over')!)
    await waitFor(screen.k, () => screen.to('/reporting-line/bulk', 'POST').length === 1 && pageText(screen).includes('now report to'), 'the answer', 80)

    const [call] = screen.to('/reporting-line/bulk', 'POST')
    assert.deepEqual((call.body as { assignments: unknown[] }).assignments, [
      { user_id: 71, manager_id: 55 },
      { user_id: 72, manager_id: 55 },
      { user_id: 73, manager_id: 55 },
    ])
    assert.match(pageText(screen), /3 people now report to Meera Joshi\./)
  })
})

describe('a case file with the doors not set up on this server', () => {
  it('says so, and offers nothing', async () => {
    const screen = await myTalentScreen({
      role: 'hr_manager',
      pathname: '/module/talent-management/offboarding',
      respond: (call) => {
        if (call.method === 'GET' && /\/offboarding\/cases\/11\/access$/.test(call.path)) return { status: 1, data: { case_id: 11, available: false } }
        if (call.method === 'GET' && /\/offboarding\/cases\/11\/handover$/.test(call.path)) return failure(404, 'Not found.')
        return respond()(call)
      },
    })
    active = screen
    const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
    await screen.mount(screen.k.h(OffboardingCenter, null), 150)
    await waitFor(screen.k, () => pageText(screen).includes('Anita Joshi'), 'the case in the list', 80)
    await openCase(screen)
    await openTab(screen, 'clearance')
    await waitFor(screen.k, () => Boolean(cardNow(screen)) && textOf(cardNow(screen)).includes('not set up'), 'the card', 80)

    assert.match(textOf(cardNow(screen)), /Closing access is not set up on this server yet\./)
    assert.equal(cardNow(screen)!.querySelectorAll('button').length, 0)
  })
})
