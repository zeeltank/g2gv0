/**
 * WHO OWNS AN ONBOARDING TASK (24 Dec 2026, finish run, track FE-3b, decision D1; the back end is BE-7: `owner_id` is set by the kind of task when the journey starts, and `task_id` names
 * the mirror in Task Management), and WHERE THE JOURNEY SAYS THE PERSON WORKS (decision D16: the server now sends the employee's real centre first).
 *
 * The real Onboarding screen as HR, with a stand-in server (only the network is replaced), plus the pieces it is made of:
 *   - a task with an owner prints the owner's NAME; one without prints "No owner yet" (never "Unassigned", never the team label as if it were a person, never "undefined");
 *   - a task that is also in Task Management says so in ONE quiet line in its sheet (the list does not repeat it on every row); one that is not says nothing;
 *   - HR keeps the owner picker and saving a changed owner sends what it always sent;
 *   - the journey's header prints the location the server sends, as it is: nothing on the screen overrides or hides it.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { myTalentScreen, type Call } from './my-talent-kit'
import { buttonNamed, pageText, textOf } from './my-test-kit'
import type { OnbFilterOptions, OnbTask } from '../../services/talent/onboarding'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

function task(over: Partial<OnbTask>): OnbTask {
  return {
    id: 1, journey_id: 77, title: 'Issue a laptop', description: null, category: 'it', category_label: 'IT',
    owner_id: null, owner_label: null, owner_name: null, owner_initials: '?', owner_image: null, task_id: null,
    due_date: '2027-01-10', due_date_label: '10 Jan 2027', status: 'pending', status_label: 'Pending', is_overdue: false, completed_at: null, sort_order: 1,
    ...over,
  }
}

const WITH_OWNER_AND_MIRROR = task({ id: 1, title: 'Issue a laptop', owner_id: 21, owner_name: 'Kiran Joshi', owner_initials: 'KJ', owner_label: 'IT', task_id: 9001 })
const TEAM_ONLY = task({ id: 2, title: 'Buddy introduction', category: 'personal', category_label: 'Personal', owner_label: 'Manager', owner_name: 'Manager', owner_initials: 'M' })
const OWNER_NO_MIRROR = task({ id: 3, title: 'Sign the offer papers', category: 'documents', category_label: 'Documents', owner_id: 5, owner_name: 'Priya Nair', owner_initials: 'PN' })
const NOBODY = task({ id: 4, title: 'Prepare the desk', category: 'personal', category_label: 'Personal' })

// ── the pure rule ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('who a task belongs to', () => {
  it('names the owner when there is one', async () => {
    const { taskOwnerOf } = await import('../../components/domain/talent/onboarding/onboarding-shared')
    assert.deepEqual(taskOwnerOf(WITH_OWNER_AND_MIRROR), { hasOwner: true, name: 'Kiran Joshi', team: null })
  })

  it('says "No owner yet" for a task without one, and keeps the team the template names as a second word, never as the owner', async () => {
    const { taskOwnerOf } = await import('../../components/domain/talent/onboarding/onboarding-shared')
    assert.deepEqual(taskOwnerOf(TEAM_ONLY), { hasOwner: false, name: 'No owner yet', team: 'Manager' })
    assert.deepEqual(taskOwnerOf(NOBODY), { hasOwner: false, name: 'No owner yet', team: null })
  })

  it('never prints "undefined" or a raw id: an owner the directory cannot name falls back to the team, then to a sentence', async () => {
    const { taskOwnerOf } = await import('../../components/domain/talent/onboarding/onboarding-shared')
    assert.equal(taskOwnerOf({ owner_id: 21, owner_name: null, owner_label: 'IT' }).name, 'IT')
    assert.equal(taskOwnerOf({ owner_id: 21, owner_name: '  ', owner_label: null }).name, 'Owner not listed')
    assert.equal(taskOwnerOf({ owner_id: 21, owner_name: null, owner_label: null }).name, 'Owner not listed')
    for (const sample of [WITH_OWNER_AND_MIRROR, TEAM_ONLY, OWNER_NO_MIRROR, NOBODY]) assert.ok(!/undefined|null|\b21\b/.test(taskOwnerOf(sample).name))
  })
})

// ── the pieces ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const OPTIONS: OnbFilterOptions = {
  journeys: [{ value: '77', label: 'Asha Rao', journey_code: 'ONB-77', position: 'Teacher', stage: 'preboarding', status: 'in-progress', joining_date: '2027-01-12' }],
  departments: [{ value: '3', label: 'Science' }],
  owners: [{ value: '21', label: 'Kiran Joshi' }, { value: '5', label: 'Priya Nair' }, { value: '9', label: 'Meera Shah' }, { value: 'label:Manager', label: 'Manager' }],
  employees: [],
  offers: [],
  document_types: [],
  categories: [{ value: 'it', label: 'IT' }, { value: 'personal', label: 'Personal' }, { value: 'documents', label: 'Documents' }],
  task_statuses: [{ value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }],
  journey_statuses: [],
  stages: [],
  document_statuses: [],
  confirmation_statuses: [],
}

async function mountSheet(subject: OnbTask | null, over: Record<string, unknown> = {}) {
  const { kit } = await import('../scaffolds/dom-test-kit')
  const k = await kit()
  const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
  const submitted: unknown[] = []
  const sheet = (open: boolean) =>
    k.h(sheets.TaskSheet, {
      open, task: subject, journeyId: 77, journeyName: 'Asha Rao', options: OPTIONS, saving: false,
      onClose: () => {}, onSubmit: (payload: unknown) => { submitted.push(payload) },
      ...over,
    })
  // The screen keeps the sheet mounted and OPENS it (the draft is seeded from the task when it opens), so the test does the same: closed first, then open.
  await k.render(sheet(false))
  await k.tick(10)
  await k.render(sheet(true))
  await k.tick(30)
  return { k, submitted }
}

type SheetKit = Awaited<ReturnType<typeof mountSheet>>['k']

/** The trigger of the drop-down under a label of the sheet. */
function pickerOf(k: SheetKit, label: string): HTMLElement {
  const found = k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === label)
  const trigger = found?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, `the "${label}" drop-down is in the sheet`)
  return trigger
}

describe('the Owner cell of the task list', () => {
  it('prints the name and the initials of an owner, and "No owner yet" with the team (and no initials) for a task without one', async () => {
    const { kit } = await import('../scaffolds/dom-test-kit')
    const k = await kit()
    const shared = await import('../../components/domain/talent/onboarding/onboarding-shared')

    await k.render(k.h('div', { id: 'owner-cells' }, k.h(shared.TaskOwnerCell, { task: WITH_OWNER_AND_MIRROR }), k.h(shared.TaskOwnerCell, { task: TEAM_ONLY }), k.h(shared.TaskOwnerCell, { task: NOBODY })))
    const cells = Array.from(k.one('#owner-cells')?.children ?? [])
    assert.equal(cells.length, 3)
    const [owned, teamOnly, nobody] = cells.map((cell) => textOf(cell))

    assert.equal(owned, 'KJ Kiran Joshi')
    assert.equal(teamOnly, 'No owner yet Manager', 'the team is a quieter second word')
    assert.equal(nobody, 'No owner yet')
    assert.ok(!/Unassigned|undefined/.test(k.bodyText()))
  })
})

describe('the task sheet (the detail of a task)', () => {
  it('shows the owner in the picker by name, keeps the picker, and says in one quiet line that the task is also in Task Management', async () => {
    const { k } = await mountSheet(WITH_OWNER_AND_MIRROR)
    assert.match(textOf(pickerOf(k, 'Owner')), /Kiran Joshi/)
    assert.equal((k.bodyText().match(/Also a task in Task Management/g) ?? []).length, 1, 'the line is there, once')
    assert.equal(k.all('[role="dialog"] a').filter((link) => /Task Management/.test(link.textContent ?? '')).length, 0, 'and it is not a link: the address of one task is not known here')
  })

  it('says nothing about Task Management for a task that is not mirrored', async () => {
    const { k } = await mountSheet(OWNER_NO_MIRROR)
    assert.match(textOf(pickerOf(k, 'Owner')), /Priya Nair/)
    assert.ok(!k.bodyText().includes('Task Management'))
  })

  it('reads "No owner yet" in the picker of a task nobody owns', async () => {
    const { k } = await mountSheet(NOBODY)
    assert.match(textOf(pickerOf(k, 'Owner')), /No owner yet/)
    assert.ok(!k.bodyText().includes('Unassigned'), 'the old word is gone')
  })

  it('keeps showing the owner when the list of owners was read before they became the owner', async () => {
    const stale = { ...OPTIONS, owners: [{ value: '9', label: 'Meera Shah' }] }
    const { k } = await mountSheet(WITH_OWNER_AND_MIRROR, { options: stale })
    assert.match(textOf(pickerOf(k, 'Owner')), /Kiran Joshi/, 'not an empty box')
  })

  it('does not mention Task Management when a task is being added', async () => {
    const { k } = await mountSheet(null)
    assert.ok(!k.bodyText().includes('Task Management'))
    assert.match(textOf(pickerOf(k, 'Owner')), /No owner yet/)
  })

  it('saves a changed owner the way it always did: the person\'s id, no team label', async () => {
    const { k, submitted } = await mountSheet(NOBODY)
    await k.click(pickerOf(k, 'Owner'))
    await k.tick(10)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith('Meera Shah'))
    assert.ok(option, 'Meera Shah is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(200)
    await k.click(buttonNamed({ k }, 'Save changes')!)

    assert.equal(submitted.length, 1)
    assert.deepEqual(
      { owner_id: (submitted[0] as { owner_id: unknown }).owner_id, owner_label: (submitted[0] as { owner_label: unknown }).owner_label, title: (submitted[0] as { title: unknown }).title },
      { owner_id: 9, owner_label: null, title: 'Prepare the desk' },
    )
  })

  it('still lets HR choose "No owner yet" to take the owner away', async () => {
    const { k, submitted } = await mountSheet(OWNER_NO_MIRROR)
    await k.click(pickerOf(k, 'Owner'))
    await k.tick(10)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith('No owner yet'))
    assert.ok(option, 'the first choice')
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(200)
    await k.click(buttonNamed({ k }, 'Save changes')!)

    assert.equal((submitted[0] as { owner_id: unknown }).owner_id, null)
    assert.equal((submitted[0] as { owner_label: unknown }).owner_label, null)
  })
})

// ── the real screen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const JOURNEY = {
  id: 77, journey_code: 'ONB-77', name: 'Asha Rao', initials: 'AR', email: null, employee_no: 'E-77', image: null, employee_id: 77, offer_id: null, application_id: null,
  position: 'Teacher', department_id: 3, department: 'Science',
  // What the server sends since D16: the employee's real work centre first (the journey's own free text second).
  location: 'Surat Campus',
  joining_date: '2027-01-12', joining_date_label: '12 Jan 2027', stage: 'preboarding', stage_label: 'Preboarding', status: 'in-progress', status_label: 'In Progress',
  manager_id: 9, manager_name: 'Meera Shah', buddy_id: null, buddy_name: null, probation_start: null, probation_end: null, probation_label: null, extension_end: null,
  confirmation_status: 'pending', confirmation_label: 'Pending', confirmed_on: null, completed_at: null, task_total: 4, task_completed: 0, progress_pct: 0, created_at: null,
}

function respond(call: Call): unknown {
  const path = call.path
  if (path.endsWith('/onboarding/filters')) return { status: 1, message: 'ok', data: OPTIONS }
  if (path.endsWith('/onboarding/overview')) return { status: 1, message: 'ok', data: { kpis: [], totals: { total_journeys: 1, open_journeys: 1, total_tasks: 4, completed_tasks: 0, overdue_tasks: 0, completion_pct: 0, probation_due: 0, first_day_thisweek: 0 } } }
  if (call.method === 'GET' && path.endsWith('/onboarding/tasks')) {
    const rows = [WITH_OWNER_AND_MIRROR, TEAM_ONLY, OWNER_NO_MIRROR, NOBODY]
    return { status: 1, message: 'ok', data: rows, pagination: { page: 1, per_page: 25, total: rows.length, last_page: 1 }, summary: { total: 4, completed: 0, pending: 4, sent: 0 } }
  }
  if (path.endsWith('/onboarding/journeys/77')) return { status: 1, message: 'ok', data: JOURNEY }
  if (path.endsWith('/onboarding/journeys/77/stages')) return { status: 1, message: 'ok', data: { stages: [], total: 0, completed: 0, progress_pct: 0 } }
  return undefined
}

async function mountCentre(): Promise<Screen> {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: '/module/talent-management/onboarding', respond })
  active = screen
  const { OnboardingCenter } = await import('../../components/domain/talent/onboarding/onboarding-center')
  await screen.mount(screen.k.h(OnboardingCenter, null), 150)
  await waitFor(screen.k, () => pageText(screen).includes('Prepare the desk') && pageText(screen).includes('Science'), 'the tasks and the journey', 100)
  return screen
}

const rowOf = (screen: Screen, title: string) => screen.k.all('tr').find((row) => (row.textContent ?? '').includes(title))

describe('the real Onboarding screen, as HR', () => {
  it('prints the owner of each task by name, or "No owner yet", in the task list', async () => {
    const screen = await mountCentre()

    assert.match(textOf(rowOf(screen, 'Issue a laptop')), /Kiran Joshi/)
    assert.match(textOf(rowOf(screen, 'Sign the offer papers')), /Priya Nair/)
    const team = textOf(rowOf(screen, 'Buddy introduction'))
    assert.match(team, /No owner yet/)
    assert.match(team, /Manager/, 'the team the template names is still told')
    assert.match(textOf(rowOf(screen, 'Prepare the desk')), /No owner yet/)

    const text = pageText(screen)
    assert.ok(!/Unassigned/.test(text), 'the old word is gone from the list')
    assert.ok(!/undefined/.test(text))
  })

  it('does not repeat the Task Management line on every row (it is in the sheet of the task)', async () => {
    const screen = await mountCentre()
    assert.ok(!pageText(screen).includes('Also a task in Task Management'))

    await screen.k.click(buttonNamed(screen, 'Issue a laptop')!)
    await waitFor(screen.k, () => Boolean(screen.k.one('[role="dialog"]')) && textOf(screen.k.one('[role="dialog"]')).includes('Edit Task'), 'the task sheet', 60)
    assert.ok(textOf(screen.k.one('[role="dialog"]')).includes('Also a task in Task Management'), 'the sheet of a mirrored task says so')
  })

  it('sends a changed owner to the same call as before (PUT /onboarding/tasks/{id})', async () => {
    const screen = await mountCentre()
    await screen.k.click(buttonNamed(screen, 'Prepare the desk')!)
    await waitFor(screen.k, () => Boolean(screen.k.one('[role="dialog"]')) && textOf(screen.k.one('[role="dialog"]')).includes('Edit Task'), 'the task sheet', 60)
    const label = screen.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === 'Owner')
    const trigger = label?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement
    await screen.k.click(trigger)
    await screen.k.tick(10)
    const option = screen.k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith('Meera Shah'))
    assert.ok(option)
    await screen.k.act(async () => { option.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await screen.k.tick(200)
    await screen.k.click(buttonNamed(screen, 'Save changes')!)
    await waitFor(screen.k, () => screen.to('/onboarding/tasks/4', 'PUT').length > 0, 'the save', 80)

    const body = screen.to('/onboarding/tasks/4', 'PUT')[0].body as Record<string, unknown>
    assert.equal(body.owner_id, 9)
    assert.equal(body.owner_label, null)
  })

  it('prints the location the server sends in the journey header, as it is (the centre first: the screen overrides and hides nothing)', async () => {
    const screen = await mountCentre()
    assert.ok(pageText(screen).includes('Science • Surat Campus'), 'department and the location of the journey')
    assert.ok(!/undefined|null/.test(textOf(screen.k.all('[class*="text-xs"]').find((element) => (element.textContent ?? '').includes('Surat Campus')))))
  })
})
