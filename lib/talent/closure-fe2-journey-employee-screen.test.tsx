/**
 * LINK EMPLOYEE ON THE REAL ONBOARDING CENTRE (24 Dec 2026, closure track FE-2, T-B1; contract C4 with the back end).
 *
 * The real management centre is mounted as HR in the fake browser against a fake Laravel (only `fetch` is replaced; every request is on record). Pinned:
 *   - a selected journey that was made by hand and has no employee shows "... is not linked to an employee record yet." and a "Link employee" action;
 *   - a journey that has an employee, or that came from an accepted offer, shows neither;
 *   - the action opens the small dialog, which sends `PUT /onboarding/journeys/{id}` with `employee_id` and closes when it worked;
 *   - a refusal (422) is shown in the dialog, which stays open;
 *   - the New journey sheet, opened from the header, sends `employee_id` to `POST /onboarding/journeys`, and shows a refusal in the sheet.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

/** A body the fake server answers; a refusal is the body with the status the client should see. */
type Answerer = (call: Call) => unknown
const ok = (body: unknown) => body
const created = (body: unknown) => body
const refused = (status: number, message: string) => ({ __status: status, status: 0, message })

const journey = (over: Record<string, unknown> = {}) => ({
  id: 5, journey_code: 'ONB-0005', name: 'Asha Rao', initials: 'AR', email: null, employee_no: null, image: null, employee_id: null, offer_id: null, application_id: null, position: 'Teacher',
  department_id: null, department: null, location: null, joining_date: null, joining_date_label: null, stage: 'preboarding', stage_label: 'Preboarding', status: 'in-progress', status_label: 'In progress',
  manager_id: null, manager_name: null, buddy_id: null, buddy_name: null, probation_start: null, probation_end: null, probation_label: null, extension_end: null, confirmation_status: 'pending',
  confirmation_label: 'Pending', confirmed_on: null, completed_at: null, task_total: 0, task_completed: 0, progress_pct: 0, created_at: null, ...over,
})

const FILTERS = {
  journeys: [{ value: '5', label: 'Asha Rao', journey_code: 'ONB-0005', position: 'Teacher', stage: 'preboarding', status: 'in-progress', joining_date: null }],
  departments: [], owners: [],
  employees: [{ value: '9', label: 'Meera Shah', employee_no: 'E-9', department_id: null }, { value: '10', label: 'Dev Patel', employee_no: 'E-10', department_id: null }],
  offers: [], document_types: [], categories: [], task_statuses: [], journey_statuses: [], stages: [], document_statuses: [], confirmation_statuses: [],
}

const TOTALS = { total_journeys: 1, open_journeys: 1, total_tasks: 0, completed_tasks: 0, overdue_tasks: 0, completion_pct: 0, probation_due: 0, first_day_thisweek: 0 }

/** A Laravel stand-in for the centre: the filters and the one journey are what the test says, every list is empty, and the writes answer as the test says. */
function server(selected: Record<string, unknown>, writes: { put?: Answerer; post?: Answerer } = {}): Answerer {
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /onboarding/filters') return ok({ status: 1, message: 'ok', data: FILTERS })
    if (key === 'GET /onboarding/overview') return ok({ status: 1, message: 'ok', data: { kpis: [], totals: TOTALS } })
    // The journey the screen opens on, and the one it lands on after a create (it asks for any journey, and gets the same person back under that number).
    const detail = /^GET \/onboarding\/journeys\/(\d+)$/.exec(key)
    if (detail) return ok({ status: 1, message: 'ok', data: { ...selected, id: Number(detail[1]) } })
    if (/^GET \/onboarding\/journeys\/\d+\/stages$/.test(key)) return ok({ status: 1, message: 'ok', data: { stages: [], total: 0, completed: 0, progress_pct: 0 } })
    if (key === 'GET /onboarding/tasks') return ok({ status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 25, total: 0, last_page: 1 }, summary: null })
    if (key === 'PUT /onboarding/journeys/5' && writes.put) return writes.put(call)
    if (key === 'POST /onboarding/journeys' && writes.post) return writes.post(call)
    if (call.method === 'GET' && call.path.includes('/onboarding/')) return ok({ status: 1, message: 'ok', data: [] })

    return undefined
  }
}

async function mountCentre(selected: Record<string, unknown>, writes: { put?: Answerer; post?: Answerer } = {}) {
  const screen = await screenKit({ pathname: '/module/talent-management/onboarding', respond: server(selected, writes) })
  active = screen
  const { OnboardingCenter } = await import('../../components/domain/talent/onboarding/onboarding-center')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const user = { id: '2', email: 'hr@example.test', name: 'HR', role: 'hr_manager' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(OnboardingCenter)), 120)
  const t = { ...screen }
  await until(t, () => callsTo(t, 'GET', '/onboarding/journeys/5').length > 0 && callsTo(t, 'GET', '/onboarding/filters').length > 0, 'the filters and the journey')
  await settle(t.k, 8, 20)

  return t
}

type Centre = Awaited<ReturnType<typeof mountCentre>>

/** The requests made to one endpoint, by method and the end of the path. */
const callsTo = (t: { calls: Call[] }, method: string, endsWith: string) => t.calls.filter((call) => call.method === method && call.path.endsWith(endsWith))
const pageText = (t: Centre) => textOf(t.k.w.document.body as unknown as HTMLElement)
const buttonNamed = (t: Centre, name: string | RegExp) => t.k.all('button').find((button) => (typeof name === 'string' ? textOf(button) === name : name.test(textOf(button)))) ?? null

/** Waits, a few rounds at a time, until the condition holds (the screen answers a request after a few ticks). */
async function until(t: { k: Centre['k'] }, condition: () => boolean, what: string, rounds = 60) {
  for (let round = 0; round < rounds; round += 1) {
    if (condition()) return
    await settle(t.k, 1, 25)
  }
  assert.fail(`${what} did not happen: ${textOf(t.k.w.document.body as unknown as HTMLElement).slice(0, 300)}`)
}

const linkButton = (t: Centre) => buttonNamed(t, 'Link employee')
const dialogText = (t: Centre) => textOf(t.k.one('[role="dialog"]'))

async function choose(t: Centre, option: string) {
  const label = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === 'Employee')
  const trigger = label?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, 'the Employee choice is in the dialog')
  await t.k.click(trigger)
  await t.k.tick(10)
  const found = t.k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
  assert.ok(found, `${option} is offered`)
  await t.k.act(async () => { found.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await t.k.tick(200)
}

describe('the Onboarding centre: Link employee', () => {
  it('offers the action, and says why, for a journey made by hand that has no employee', async () => {
    const t = await mountCentre(journey())

    assert.match(pageText(t), /Asha Rao is not linked to an employee record yet\./)
    assert.ok(linkButton(t), 'the action is there')
  })

  it('offers nothing for a journey that has an employee', async () => {
    const t = await mountCentre(journey({ employee_id: 9, employee_no: 'E-9' }))

    assert.doesNotMatch(pageText(t), /not linked to an employee record/)
    assert.equal(linkButton(t), null)
  })

  it('offers nothing for a journey that came from an accepted offer', async () => {
    const t = await mountCentre(journey({ offer_id: 12, employee_id: null }))

    assert.doesNotMatch(pageText(t), /not linked to an employee record/)
    assert.equal(linkButton(t), null)
  })

  it('links the journey: the dialog sends employee_id to the journey\'s update, says so, and closes', async () => {
    const t = await mountCentre(journey(), { put: () => ok({ status: 1, message: 'Onboarding journey updated successfully', data: journey({ employee_id: 9 }) }) })
    await t.k.click(linkButton(t)!)
    await until(t, () => Boolean(t.k.one('[role="dialog"]')), 'the dialog')

    assert.match(dialogText(t), /Link Asha Rao to their employee record\./)
    assert.match(dialogText(t), /Not in the list\? Add them in the Employee Directory first, then link them here\./)
    await choose(t, 'Meera Shah (E-9)')
    await t.k.click(t.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Link employee')!)
    await until(t, () => callsTo(t, 'PUT', '/onboarding/journeys/5').length > 0, 'the update to be sent')
    await until(t, () => !t.k.one('[role="dialog"]'), 'the dialog to close')

    const sent = callsTo(t, 'PUT', '/onboarding/journeys/5')
    assert.equal(sent.length, 1)
    assert.equal((sent[0].body as Record<string, unknown>).employee_id, 9)
    assert.match(pageText(t), /Onboarding journey updated successfully/)
  })

  it('gives focus back to the Link employee button when the dialog is cancelled, because a dialog opened from a button has no trigger to return it to', async () => {
    const t = await mountCentre(journey())
    const opener = linkButton(t)!
    await t.k.act(async () => { opener.focus() })
    await t.k.click(opener)
    await until(t, () => Boolean(t.k.one('[role="dialog"]')), 'the dialog')
    await t.k.click(t.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Cancel')!)
    await until(t, () => !t.k.one('[role="dialog"]'), 'the dialog to close')
    await settle(t.k, 6, 30)

    assert.ok(t.k.w.document.activeElement === opener, `focus is on the button that opened it, not on ${t.k.w.document.activeElement?.tagName}`)
  })

  it('shows the server\'s sentence IN the dialog when it refuses, and keeps the dialog open', async () => {
    const refusal = 'That employee already has an onboarding journey.'
    const t = await mountCentre(journey(), { put: () => refused(422, refusal) })
    await t.k.click(linkButton(t)!)
    await until(t, () => Boolean(t.k.one('[role="dialog"]')), 'the dialog')
    await choose(t, 'Dev Patel (E-10)')
    await t.k.click(t.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Link employee')!)
    await until(t, () => callsTo(t, 'PUT', '/onboarding/journeys/5').length > 0, 'the update to be sent')
    await t.k.tick(60)

    assert.ok(t.k.one('[role="dialog"]'), 'the dialog is still open')
    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), refusal)
    assert.equal(pageText(t).split(refusal).length - 1, 1, 'it is said once, in the dialog, and not again as a banner behind it')
  })
})

describe('the Onboarding centre: the New journey sheet', () => {
  async function openNewJourney(t: Centre) {
    // A Radix menu opens from the keyboard (Enter on its button), which is how a person without a mouse opens it too.
    await t.k.press('Enter', buttonNamed(t, /More actions/)!)
    await settle(t.k, 6, 20)
    const item = t.k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === 'New journey')
    assert.ok(item, `New journey is in the More actions menu: ${t.k.all('[role="menuitem"]').map((candidate) => textOf(candidate)).join(' | ')}`)
    await t.k.click(item)
    await until(t, () => pageText(t).includes('New onboarding journey'), 'the sheet')
  }

  async function chooseInSheet(t: Centre, label: string, option: string) {
    const field = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\s*\*$/, '') === label)
    const trigger = field?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
    assert.ok(trigger, `the ${label} choice is in the sheet`)
    await t.k.click(trigger)
    await t.k.tick(10)
    const found = t.k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(found, `${option} is offered`)
    await t.k.act(async () => { found.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await t.k.tick(200)
  }

  const nameBox = (t: Centre) => t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\s*\*$/, '') === 'Hire name')?.parentElement?.querySelector('input') as HTMLInputElement

  it('sends the person chosen as employee_id when the journey is created', async () => {
    const t = await mountCentre(journey(), { post: () => created({ status: 1, message: 'Onboarding journey created successfully', data: journey({ id: 6, employee_id: 10 }) }) })
    await openNewJourney(t)
    await chooseInSheet(t, 'Employee', 'Dev Patel (E-10)')
    await typeInto(t.k, nameBox(t), 'Dev Patel')
    await t.k.click(buttonNamed(t, 'Create journey')!)
    await until(t, () => callsTo(t, 'POST', '/onboarding/journeys').length > 0, 'the journey to be sent')

    const sent = callsTo(t, 'POST', '/onboarding/journeys')
    assert.equal(sent.length, 1)
    assert.equal((sent[0].body as Record<string, unknown>).employee_id, 10)
  })

  it('shows the server\'s sentence IN the sheet when it refuses, and keeps the sheet open', async () => {
    const refusal = 'That employee is not in your organisation.'
    const t = await mountCentre(journey(), { post: () => refused(422, refusal) })
    await openNewJourney(t)
    await chooseInSheet(t, 'Employee', 'Dev Patel (E-10)')
    await typeInto(t.k, nameBox(t), 'Dev Patel')
    await t.k.click(buttonNamed(t, 'Create journey')!)
    await until(t, () => callsTo(t, 'POST', '/onboarding/journeys').length > 0, 'the journey to be sent')
    await t.k.tick(60)

    assert.ok(t.k.one('[role="dialog"]'), 'the sheet is still open')
    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), refusal)
  })
})
