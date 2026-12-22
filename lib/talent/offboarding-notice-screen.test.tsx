import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { format } from 'date-fns'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * The real Offboarding screen, with a stand-in server: the "Register an exit case" form fills in the last working day from the organisation's notice period when the employee is
 * chosen, and goes on with its own 30 days when that cannot be read. Only what the notice period adds is checked here; the rest of the form has its own tests.
 */

const FILTERS = {
  departments: [],
  employees: [{ value: '412', label: 'Anita Joshi', employee_no: 'E-412', department_id: null, joined_date: null, manager_id: null }],
  reasons: [{ value: 'Resignation', label: 'Resignation' }],
  exit_types: [{ value: 'voluntary', label: 'Voluntary' }],
  owners: [],
}

let active: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

/** The day `days` after a `Y-m-d`, as the server would say it. */
function plus(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)

  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** A day as the date box writes it. */
function shown(day: string): string {
  const [y, m, d] = day.split('-').map(Number)

  return format(new Date(y, m - 1, d), 'PPP')
}

/** The product's list takes a choice on pointer down, not on click. */
async function choosing(screen: Awaited<ReturnType<typeof myTalentScreen>>, option: Element) {
  await screen.k.act(async () => {
    option.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true }))
  })
}

async function openForm(noticeDefault: (call: Call) => unknown) {
  const screen = await myTalentScreen({
    role: 'hr_manager',
    respond: (call) => {
      if (call.path.endsWith('/offboarding/filters')) return ok(FILTERS)
      if (call.path.endsWith('/offboarding/overview')) return ok({ kpis: [], totals: { total_exits: 0, resignations: 0, notice_period: 0, clearance_pending: 0, exit_interviews: 0, closed: 0 } })
      if (call.path.endsWith('/offboarding/cases')) return { status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 10, total: 0, last_page: 1 } }
      if (call.path.endsWith('/offboarding/notice-default')) return noticeDefault(call)

      return undefined
    },
  })
  active = screen
  const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
  await screen.mount(screen.k.h(OffboardingCenter, null), 150)

  const button = screen.k.all('button').find((candidate) => candidate.textContent?.includes('Create exit case'))
  assert.ok(button, `the button that opens the form: ${screen.k.all('button').map((b) => (b.textContent ?? '').trim()).filter(Boolean).slice(0, 12).join(' | ')}`)
  await screen.k.click(button)
  await screen.k.tick(80)

  return screen
}

describe('Register an exit case: the last working day', () => {
  it('is filled in from the notice period the server gives for the employee and the notice date', async () => {
    const screen = await openForm((call) => ({ status: 1, message: 'ok', data: { notice_days: 60, last_working_day: plus(call.query.get('notice_date') ?? '', 60), source: 'category' } }))
    assert.equal(screen.to('/offboarding/notice-default').length, 0, 'nobody is chosen yet, so nothing is asked')

    const trigger = screen.k.all('[role="dialog"] button').find((candidate) => candidate.textContent?.includes('Select employee'))
    assert.ok(trigger, 'the employee list')
    await screen.k.click(trigger)
    await screen.k.tick(60)
    const option = screen.k.all('[role="option"]').find((candidate) => candidate.textContent?.includes('Anita Joshi'))
    assert.ok(option, 'the employee in the list')
    await choosing(screen, option)
    await screen.k.tick(150)

    const asked = screen.to('/offboarding/notice-default')
    assert.equal(asked.length, 1)
    assert.deepEqual(asked[0].query.getAll('user_id'), ['412'], 'the employee who is leaving')
    const noticeDate = asked[0].query.get('notice_date') ?? ''
    assert.match(noticeDate, /^\d{4}-\d{2}-\d{2}$/)

    const dateButtons = screen.k.all('[role="dialog"] button').filter((candidate) => /\b20\d\d\b/.test(candidate.textContent ?? ''))
    assert.equal(dateButtons.length, 2, 'the notice date and the last working day')
    assert.equal((dateButtons[0].textContent ?? '').trim(), shown(noticeDate), 'the notice date is the one the form opened with')
    assert.equal((dateButtons[1].textContent ?? '').trim(), shown(plus(noticeDate, 60)), 'the last working day is 60 days on, not 30')
  })

  it('never replaces a last working day that a person picked', async () => {
    const screen = await openForm((call) => ({ status: 1, message: 'ok', data: { notice_days: 60, last_working_day: plus(call.query.get('notice_date') ?? '', 60), source: 'category' } }))
    const dateButtons = () => screen.k.all('[role="dialog"] button').filter((candidate) => /\b20\d\d\b/.test(candidate.textContent ?? ''))
    const opening = (dateButtons()[1].textContent ?? '').trim()

    await screen.k.click(dateButtons()[1])
    await screen.k.tick(80)
    const cells = screen.k.all('[role="gridcell"] button, td button').filter((candidate) => (candidate.textContent ?? '').trim() === '15' && !candidate.hasAttribute('disabled'))
    assert.ok(cells.length > 0, 'a day in the calendar')
    await screen.k.click(cells[0])
    await screen.k.tick(80)
    const picked = (dateButtons()[1].textContent ?? '').trim()
    assert.notEqual(picked, opening, 'the person picked another day')
    assert.match(picked, /15(th)?, 20\d\d$/)

    const trigger = screen.k.all('[role="dialog"] button').find((candidate) => candidate.textContent?.includes('Select employee'))
    assert.ok(trigger, 'the employee list')
    await screen.k.click(trigger)
    await screen.k.tick(60)
    const option = screen.k.all('[role="option"]').find((candidate) => candidate.textContent?.includes('Anita Joshi'))
    assert.ok(option, 'the employee in the list')
    await choosing(screen, option)
    await screen.k.tick(150)

    assert.equal(screen.to('/offboarding/notice-default').length, 0, 'a day that was picked is not asked about again')
    assert.equal((dateButtons()[1].textContent ?? '').trim(), picked, 'and is still the picked day')
  })

  it('keeps 30 days when the notice period cannot be read', async () => {
    const screen = await openForm(() => ({ __status: 500, status: 0, message: 'Boom' }))

    const trigger = screen.k.all('[role="dialog"] button').find((candidate) => candidate.textContent?.includes('Select employee'))
    assert.ok(trigger, 'the employee list')
    const before = screen.k.all('[role="dialog"] button').filter((candidate) => /\b20\d\d\b/.test(candidate.textContent ?? '')).map((candidate) => candidate.textContent)
    await screen.k.click(trigger)
    await screen.k.tick(60)
    const option = screen.k.all('[role="option"]').find((candidate) => candidate.textContent?.includes('Anita Joshi'))
    assert.ok(option, 'the employee in the list')
    await choosing(screen, option)
    await screen.k.tick(150)

    assert.equal(screen.to('/offboarding/notice-default').length, 1, 'it asked')
    const after = screen.k.all('[role="dialog"] button').filter((candidate) => /\b20\d\d\b/.test(candidate.textContent ?? '')).map((candidate) => candidate.textContent)
    assert.deepEqual(after, before, 'the form still says what it said when it opened: today and 30 days on')
  })
})
