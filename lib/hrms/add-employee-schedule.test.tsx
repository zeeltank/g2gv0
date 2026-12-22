import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto, type Kit } from '../fields/dom-helpers'
import { MON_TO_FRI, weekOf } from './shift-schedule'

/**
 * Add Employee, the Attendance step: the new person's week is a shift, hours of their own, or left for later, and the request says exactly that one thing.
 * The real sheet with only the network replaced. Pinned: a department's default shift is picked for them when the department is chosen; the week is never
 * sent as a shift AND hours; and "later" sends no week at all (the person shows as "Not set", never as 09:00-18:00 nobody chose).
 */

const CONTEXT = { token: 'test-token', subInstituteId: '1', syear: '2026', userId: '2', organizationId: '1', orgType: 'school', profileId: '16' }

const GENERAL = { id: 3, name: 'General', start_time: '09:00', end_time: '18:00', color: 'var(--chart-blue)', category: 'general', days: weekOf(MON_TO_FRI) }

const base = {
  shifts: [GENERAL],
  departments: [{ id: 5, name: 'Operations', parent_id: null }],
  job_roles: [], user_profiles: [{ id: 3, name: 'HR Manager' }], levels_of_responsibility: [], managers: [], next_employee_no: 'E-100',
}

let active: { restore: () => void } | null = null
afterEach(async () => { active?.restore(); active = null; await disposeAll() })

async function openSheet(reference: Record<string, unknown>) {
  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: (call: Call) => {
      if (call.path.includes('/field-settings/resolve/tbluser/create')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'create', can_manage: false, fields: [] } }
      if (call.method === 'POST' && call.path.endsWith('/employees-management')) return { status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/x', invite_expires_hours: 24 } }
      return undefined
    },
  })
  active = screen
  const { AddEmployeeSheet } = await import('../../components/domain/organization/employee-directory-parts/add-employee-sheet')
  await screen.mount(
    screen.k.h(AddEmployeeSheet, { open: true, onOpenChange: () => undefined, context: CONTEXT, referenceData: reference, onCreated: () => undefined }),
    60,
  )
  const { k } = screen
  const press = async (name: string) => {
    const found = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 6)
  }
  const pick = async (placeholder: RegExp, option: string) => {
    const combo = k.all('[role="dialog"] button[role="combobox"]').find((candidate) => placeholder.test(candidate.textContent ?? ''))
    assert.ok(combo, `the box ${placeholder} is drawn`)
    await k.click(combo)
    await settle(k, 4)
    const choice = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(choice, `${option} is offered`)
    await k.act(async () => { choice.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  const box = (id: string) => k.one(`#${id}`) as HTMLInputElement
  const toAttendance = async (department: boolean) => {
    await typeInto(k, box('add-first_name'), 'Meera')
    await typeInto(k, box('add-last_name'), 'Shah')
    await typeInto(k, box('add-email'), 'meera.shah@example.test')
    await press('Next Step')
    await pick(/Select profile/, 'HR Manager')
    if (department) await pick(/Select department/, 'Operations')
    for (let step = 2; step <= 4; step += 1) await press('Next Step')
  }
  const posted = () => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/employees-management')).map((call) => call.body as Record<string, unknown>)
  const choices = (kk: Kit) => kk.all('[role="dialog"] [role="radio"]').map((radio) => `${textOf(radio)}${radio.getAttribute('aria-checked') === 'true' ? '*' : ''}`)
  return { ...screen, press, pick, toAttendance, posted, choices }
}

describe('Add Employee, the week of the new person', () => {
  it('picks the department\'s default shift when the department is chosen, shows its week, and sends the shift alone', async () => {
    const s = await openSheet({ ...base, default_schedule: [], department_default_shifts: { '5': 3 } })
    await s.toAttendance(true)

    assert.deepEqual(s.choices(s.k), ['A shift*', 'Custom hours', 'Set later'])
    assert.match(s.k.bodyText(), /The default shift of this department/)
    assert.match(s.k.bodyText(), /Mon–Fri 09:00–18:00/)

    await s.press('Next Step')
    assert.match(s.k.bodyText(), /Review/)
    await s.press('Create Employee')

    const [body] = s.posted()
    assert.equal(body.shift_id, 3)
    assert.equal('schedule' in body, false, 'a shift is sent without hours: the server projects the week itself, so the two cannot disagree')
  })

  it('opens on "Set later" when there is no default and no organisation week, and sends no week at all', async () => {
    const s = await openSheet({ ...base, default_schedule: [] })
    await s.toAttendance(false)

    assert.deepEqual(s.choices(s.k), ['A shift', 'Custom hours', 'Set later*'])
    assert.match(s.k.bodyText(), /Not set/)

    await s.press('Next Step')
    await s.press('Create Employee')

    const [body] = s.posted()
    assert.equal('schedule' in body, false)
    assert.equal('shift_id' in body, false)
  })

  it('opens on the organisation\'s own working week when it has one, and sends it as hours of their own', async () => {
    const week = [
      { day: 'monday', working: true, in_time: '09:00', out_time: '18:00' }, { day: 'tuesday', working: true, in_time: '09:00', out_time: '18:00' },
      { day: 'wednesday', working: true, in_time: '09:00', out_time: '18:00' }, { day: 'thursday', working: true, in_time: '09:00', out_time: '18:00' },
      { day: 'friday', working: true, in_time: '09:00', out_time: '18:00' }, { day: 'saturday', working: false, in_time: null, out_time: null }, { day: 'sunday', working: false, in_time: null, out_time: null },
    ]
    const s = await openSheet({ ...base, default_schedule: week })
    await s.toAttendance(false)

    assert.deepEqual(s.choices(s.k), ['A shift', 'Custom hours*', 'Set later'])
    await s.press('Next Step')
    await s.press('Create Employee')

    const [body] = s.posted()
    assert.equal(Array.isArray(body.schedule), true)
    assert.equal((body.schedule as unknown[]).length, 7)
    assert.equal('shift_id' in body, false)
  })

  it('will not go on with "A shift" chosen and no shift picked, and says what to do', async () => {
    const s = await openSheet({ ...base, default_schedule: [] })
    await s.toAttendance(false)
    const shift = s.k.all('[role="dialog"] [role="radio"]').find((radio) => textOf(radio) === 'A shift')
    assert.ok(shift)
    await s.k.click(shift)
    await settle(s.k, 4)
    await s.press('Next Step')

    assert.match(s.k.bodyText(), /Choose a shift, or pick Set later/)
    assert.equal(s.posted().length, 0)
  })
})
