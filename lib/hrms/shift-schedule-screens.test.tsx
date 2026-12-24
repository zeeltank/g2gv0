import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { byLabel, PERSON, press, profileHarness, savesOf } from '../organization/employee-drawer-kit'
import { SHIFTS_TAB_HREF, weekOf, MON_TO_FRI } from './shift-schedule'

/**
 * The screens of the shift/schedule merge, real components in a fake browser with only the network replaced:
 *   - Organisation > Shift Master leads to the Shifts tab, and keeps its menu entry;
 *   - the assign dialog shows what it would change BEFORE it writes, asks again when the box for days people
 *     chose themselves is ticked, and only then writes;
 *   - an Employee save from the Edit drawer says nothing about the roster.
 */

const ADMIN = { id: '2', email: 'hr@example.test', name: 'HR Admin', role: 'administrator' }
const root = path.resolve(__dirname, '..', '..')

afterEach(async () => { await disposeAll() })

describe('Organisation > Shift Master', () => {
  it('sends a visit to the Shifts tab of the attendance desk, replacing the history entry', async () => {
    const screen = await screenKit({ pathname: '/module/organizational-management/organization-setup/shift-master' })
    const { ShiftMaster } = await import('../../components/domain/organization/shift-master')

    await screen.mount(screen.k.h(ShiftMaster, null), 40)

    assert.deepEqual(screen.router.written, [SHIFTS_TAB_HREF])
    assert.match(screen.k.bodyText(), /Opening Shifts/)
    assert.equal(screen.calls.length, 0, 'the redirect asks the server for nothing')
  })

  it('keeps its entry in the content map, so the menu row keeps working', () => {
    const map = readFileSync(path.join(root, 'hooks/content-map-m1.ts'), 'utf8')
    assert.match(map, /accessLink: SHIFT_MASTER_ACCESS_LINK,\s+component: ShiftMaster/)
    assert.match(map, /import\('@\/domain\/organization\/shift-master'\)/)
  })

  it('is no longer a screen: no table, no editor, no colours of its own', () => {
    const source = readFileSync(path.join(root, 'components/domain/organization/shift-master.tsx'), 'utf8')
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}|shiftService|DataTable|Dialog/)
    assert.match(source, /router\.replace\(SHIFTS_TAB_HREF\)/)
  })
})

describe('the assign dialog', () => {
  const GENERAL = {
    id: 3, name: 'General', code: 'GN', start_time: '09:00', end_time: '18:00', is_overnight: 0, break_minutes: 60, grace_minutes: 0,
    color: 'var(--chart-blue)', description: null, status: 1, category: 'general' as const, days: weekOf(MON_TO_FRI),
  }

  async function open(respond: (call: Call) => unknown) {
    const screen = await screenKit({ pathname: '/module/hrit-solutions/attendance-management/manage-employee-attendance', respond })
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    const { AssignScheduleDialog } = await import('../../components/domain/hrms/hrit/attendance-management/manage-employee-attendance/assign-schedule-dialog')
    const applied: string[] = []
    await screen.mount(
      screen.k.h(AuthContext.Provider, { value: { user: ADMIN } as never }, screen.k.h(AssignScheduleDialog, {
        open: true,
        onOpenChange: () => undefined,
        shifts: [GENERAL],
        initialShiftId: 3,
        people: [{ user_id: 7, name: 'Asha Patel' }, { user_id: 8, name: 'Ravi Shah' }],
        onApplied: (message: string) => { applied.push(message) },
      })),
      60,
    )
    await settle(screen.k, 12, 30)
    return { screen, applied }
  }

  const assignCalls = (screen: Awaited<ReturnType<typeof open>>['screen']) => screen.to('/shifts/assign').map((call) => call.body as Record<string, unknown>)

  const respondWithPreview = (call: Call) => {
    if (!call.path.endsWith('/shifts/assign')) return undefined
    const body = call.body as { preview?: boolean; override_employee_hours?: boolean }
    if (body.preview) {
      return {
        status: 1, message: 'ok',
        data: {
          employees: 2,
          employees_touched: body.override_employee_hours ? 2 : 1,
          total_would_change: 1,
          employees_left_alone: body.override_employee_hours ? 0 : 1,
          employees_left_alone_list: body.override_employee_hours ? [] : [{ user_id: 8, weekdays: ['saturday'] }],
          per_weekday: [{ weekday: 'monday', is_working: true, in_time: '09:00', out_time: '18:00', would_change: 1, would_set: 0 }],
          warnings: [{ rule_id: 'daily', weekday: 'monday', message: 'Over 10 hours on Monday. Example Act s.12.' }],
        },
      }
    }
    return { status: 1, message: 'Put 2 people on General.', updated: 2, unchanged: 0, left_alone: 0 }
  }

  it('shows what it would change before it writes anything, and says who keeps days they chose', async () => {
    const { screen } = await open(respondWithPreview)

    const sent = assignCalls(screen)
    assert.equal(sent.length, 1, 'one request so far')
    assert.equal(sent[0].preview, true, 'and it is a preview')
    assert.deepEqual(sent[0].employee_ids, [7, 8])
    assert.equal('override_employee_hours' in sent[0], false, 'days people chose are left alone unless the box is ticked')
    assert.equal('weekdays' in sent[0], false, 'the whole week')

    const text = screen.k.bodyText()
    assert.match(text, /Will change/)
    assert.match(text, /Keep own days/)
    assert.match(text, /Ravi Shah/, 'the person who keeps their days is named')
    assert.match(text, /Over 10 hours on Monday/, 'the compliance hint is shown')
    const apply = screen.k.all('button').find((button) => textOf(button).startsWith('Apply to'))
    assert.ok(apply, 'the apply button is drawn')
    assert.equal(textOf(apply), 'Apply to 1 person')
  })

  it('asks again when the days people chose are to be changed too, and applies with that tick and not before', async () => {
    const { screen, applied } = await open(respondWithPreview)

    const tick = screen.k.all('input[type="checkbox"]').find((input) => (input.closest('label')?.textContent ?? '').includes('Change their days too'))
    assert.ok(tick, 'the box is drawn')
    await screen.k.click(tick)
    await settle(screen.k, 12, 30)

    const afterTick = assignCalls(screen)
    assert.equal(afterTick.length, 2)
    assert.equal(afterTick[1].preview, true)
    assert.equal(afterTick[1].override_employee_hours, true, 'the figures on screen are the ones the write will produce')
    assert.equal(afterTick.filter((body) => !body.preview).length, 0, 'nothing has been written yet')

    const apply = screen.k.all('button').find((button) => textOf(button).startsWith('Apply to'))
    assert.ok(apply)
    assert.equal(textOf(apply), 'Apply to 2 people')
    await screen.k.click(apply)
    await settle(screen.k, 8, 20)

    const written = assignCalls(screen).filter((body) => !body.preview)
    assert.equal(written.length, 1)
    assert.equal(written[0].shift_id, 3)
    assert.deepEqual(written[0].employee_ids, [7, 8])
    assert.equal(written[0].override_employee_hours, true)
    assert.deepEqual(applied, ['Put 2 people on General.'])
  })

  it('writes nothing when the preview says nothing would change', async () => {
    const { screen } = await open((call) => {
      if (!call.path.endsWith('/shifts/assign')) return undefined
      return { status: 1, message: 'ok', data: { employees: 2, employees_touched: 0, total_would_change: 0, employees_left_alone: 0, employees_left_alone_list: [], per_weekday: [] } }
    })

    const apply = screen.k.all('button').find((button) => textOf(button) === 'Nothing to change') as HTMLButtonElement | undefined
    assert.ok(apply, 'the button says so')
    assert.equal(apply.disabled, true)
    assert.equal(assignCalls(screen).filter((body) => !body.preview).length, 0)
  })

  it('shows a refused preview in the server\'s words and leaves the apply button off', async () => {
    const { screen } = await open((call) => (call.path.endsWith('/shifts/assign') ? { status: 0, message: 'That shift is inactive.', __status: 422 } : undefined))

    assert.match(screen.k.bodyText(), /That shift is inactive\./)
    const apply = screen.k.all('button').find((button) => textOf(button).startsWith('Apply to') || textOf(button) === 'Nothing to change') as HTMLButtonElement | undefined
    assert.ok(apply)
    assert.equal(apply.disabled, true)
  })
})

describe('Edit Employee, Attendance', () => {
  // The drawer's Profile saves what changed and nothing else, and its Attendance tab shows what the person is on and offers the one way to change it. These were the guarantees of
  // the old "Attendance" sub-section button and its Save; they hold in the merged tab (this block was keyed to those and is retargeted on purpose).
  const COLUMNS = {
    monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0,
    monday_in_date: '09:00:00', monday_out_date: '18:00:00', tuesday_in_date: '09:00:00', tuesday_out_date: '18:00:00',
    wednesday_in_date: '09:00:00', wednesday_out_date: '18:00:00', thursday_in_date: '09:00:00', thursday_out_date: '18:00:00',
    friday_in_date: '09:00:00', friday_out_date: '18:00:00', saturday_in_date: '09:00:00', saturday_out_date: '14:00:00',
    sunday_in_date: null, sunday_out_date: null,
  }
  const WEEKLESS = { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0, saturday: 0, sunday: 0, shift_id: null, shift_name: null }

  const respond = (call: Call) => {
    if (call.path.includes('/field-settings/resolve/tbluser/edit')) {
      return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'edit', can_manage: false, fields: [] } }
    }
    // The month is refused, so the tab draws its sentence and not a calendar (the calendar library is not what this block is about).
    if (call.path.endsWith('/employee-attendance-monthly-report')) return { status: 0, message: 'You may only view your own attendance.', __status: 403 }
    if (call.path.endsWith('/shifts/assign')) {
      return { status: 1, message: 'ok', data: { employees: 1, employees_touched: 0, total_would_change: 0, employees_left_alone: 0, employees_left_alone_list: [], per_weekday: [] } }
    }
    return undefined
  }

  async function openProfile(employee: Record<string, unknown>) {
    const screen = await screenKit({ pathname: '/module/organizational-management/user-management/employee-directory', respond })
    const Harness = await profileHarness()
    await screen.mount(screen.k.h(Harness, { employee: { ...PERSON, shift_id: 4, shift_name: 'General', ...employee }, canEdit: true }), 80)
    return screen
  }

  async function openAttendance(employee: Record<string, unknown>, props: Record<string, unknown> = {}) {
    const screen = await screenKit({ pathname: '/module/organizational-management/user-management/employee-directory', respond })
    const { AttendanceTab } = await import('../../components/domain/organization/edit-employee/attendance-tab')
    await screen.mount(
      screen.k.h(AttendanceTab, {
        employee: { ...PERSON, shift_id: 4, shift_name: 'General', ...employee },
        canEdit: true, referenceData: null, detailsLoaded: true, onScheduleChanged: () => undefined, onRetry: () => undefined, ...props,
      }),
      80,
    )
    await settle(screen.k, 8)
    return screen
  }

  it('does not send the week or the shift when somebody saves a change of phone number', async () => {
    const screen = await openProfile(COLUMNS)
    await typeInto(screen.k, byLabel(screen.k, 'Mobile number') as Element, '9123456789')
    await press(screen.k, 'Save')

    const saved = savesOf(screen.calls)
    assert.equal(saved.length, 1)
    const body = saved[0].body as Record<string, unknown>
    assert.deepEqual(body, { mobile: '9123456789' })
    assert.equal('schedule' in body, false, 'the roster is not rewritten by an unrelated save')
    assert.equal('shift_id' in body, false, 'and neither is the shift')
  })

  it('shows what the person is on and offers one way to change it', async () => {
    const screen = await openAttendance(COLUMNS)

    const text = screen.k.bodyText()
    assert.match(text, /Own hours|General/)
    assert.match(text, /Mon–Fri 09:00–18:00 · Sat 09:00–14:00/, 'the half-day Saturday is in the line')
    const changes = screen.k.all('button').filter((candidate) => textOf(candidate) === 'Change schedule')
    assert.equal(changes.length, 1, 'one way to change it, not two')

    await screen.k.click(changes[0])
    await settle(screen.k, 8, 20)
    assert.equal(screen.k.all('[role="dialog"]').length, 1, 'it opened the schedule dialog, once')
    assert.match(screen.k.bodyText(), /Change Meera Shah’s schedule/)
  })

  it('offers no way to change it to a person who may not', async () => {
    const screen = await openAttendance(COLUMNS, { canEdit: false })
    assert.match(screen.k.bodyText(), /Mon–Fri 09:00–18:00/)
    assert.equal(screen.k.all('button').some((candidate) => textOf(candidate) === 'Change schedule'), false)
  })

  it('does not claim "not set" for a drawer whose profile never loaded', async () => {
    const screen = await openAttendance({ monday: undefined, shift_name: null })

    assert.doesNotMatch(screen.k.bodyText(), /Schedule not set/)
    assert.match(screen.k.bodyText(), /could not be read/)
  })

  it('says nothing about the schedule, and not that it is "not set", while the profile is still being read', async () => {
    const screen = await openAttendance({ monday: undefined, shift_name: null }, { detailsLoaded: false })

    assert.doesNotMatch(screen.k.bodyText(), /Schedule not set|could not be read/)
    assert.match(screen.k.bodyText(), /Loading the schedule/)
  })

  it('says "Schedule not set" for a person who really has no week', async () => {
    const screen = await openAttendance(WEEKLESS)

    assert.match(screen.k.bodyText(), /Schedule not set/)
  })
})

describe('the attendance desk', () => {
  const week = weekOf(MON_TO_FRI)
  const ROW = {
    employee_code: null, department_id: 5, department_name: 'Operations', shift_id: null, shift_name: null, shift_color: null, category: null,
    drift: false, drift_detail: null, source: null, since: null, pending_request: false,
  }
  const OVERVIEW = {
    status: 1,
    data: {
      employees: [
        { ...ROW, user_id: 7, name: 'Asha Patel', kind: 'shift', shift_id: 3, shift_name: 'General', shift_color: 'var(--chart-blue)', week, since: '2026-12-01' },
        { ...ROW, user_id: 8, name: 'Ravi Shah', kind: 'shift', shift_id: 3, shift_name: 'General', shift_color: 'var(--chart-blue)', week, drift: true, drift_detail: { shift_week: week, own_week: week } },
        { ...ROW, user_id: 9, name: 'Meera Joshi', kind: 'unset', week: weekOf([]) },
      ],
      meta: { page: 1, per_page: 25, total: 3, total_pages: 1, counts: { all: 3, unset: 1, drift: 1, custom: 0, pending: 0 } },
    },
  }
  const GRID = { status: 1, data: { month: '2026-12', days: [], employees: [], meta: { page: 1, per_page: 25, total: 0, total_pages: 1, without_roster: 0 } } }

  async function openDesk(search: string) {
    // The month panel imports a stylesheet; the test runner has no loader for one, and nothing here reads it.
    ;(require.extensions as Record<string, unknown>)['.css'] = () => undefined
    const screen = await screenKit({
      pathname: '/module/hrit-solutions/attendance-management/manage-employee-attendance',
      search,
      respond: (call) => {
        if (call.path.endsWith('/attendance/admin/schedule-overview')) return OVERVIEW
        if (call.path.endsWith('/attendance/admin/department-defaults')) return { status: 1, data: [{ department_id: 5, department_name: 'Operations', employee_count: 3, shift_id: null, shift_name: null }] }
        if (call.path.endsWith('/attendance/admin/grid')) return GRID
        if (call.path.endsWith('/shifts')) return { status: 1, data: [{ id: 3, name: 'General', code: null, start_time: '09:00', end_time: '18:00', is_overnight: 0, break_minutes: 60, grace_minutes: 0, color: 'var(--chart-blue)', description: null, status: 1, category: 'general', days: week, employee_count: 2 }] }
        return undefined
      },
    })
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    const { default: Page } = await import('../../components/domain/hrms/hrit/attendance-management/manage-employee-attendance/page')
    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user: ADMIN } as never }, screen.k.h(Page, null)), 60)
    await settle(screen.k, 12, 30)
    return screen
  }

  const selectedTab = (screen: Awaited<ReturnType<typeof openDesk>>) => screen.k.all('[role="tab"][aria-selected="true"]').map((tab) => textOf(tab))

  it('has the four tabs and opens the one the address names', async () => {
    const screen = await openDesk('tab=shifts')
    assert.deepEqual(screen.k.all('[role="tab"]').map((tab) => textOf(tab)), ['Attendance', 'Shifts', 'Schedules', 'History'])
    assert.deepEqual(selectedTab(screen), ['Shifts'])
    assert.match(screen.k.bodyText(), /1 shift/)
  })

  it('opens Attendance for a plain address, and Schedules for the retired "hours" tab', async () => {
    const plain = await openDesk('')
    assert.deepEqual(selectedTab(plain), ['Attendance'])
    await disposeAll()
    const hours = await openDesk('tab=hours')
    assert.deepEqual(selectedTab(hours), ['Schedules'])
  })

  it('writes the tab into the address when it is changed, and keeps the rest of the address', async () => {
    const screen = await openDesk('')
    const shifts = screen.k.all('[role="tab"]').find((tab) => textOf(tab) === 'Shifts')
    assert.ok(shifts)
    await screen.k.click(shifts)
    await settle(screen.k, 6)
    assert.equal(screen.router.lastSearch(), 'tab=shifts')
    assert.deepEqual(selectedTab(screen), ['Shifts'])
  })

  it('lists everybody with their shift, says who has none and who has drifted, and puts the selection into the assign dialog', async () => {
    const screen = await openDesk('tab=schedules')
    const text = screen.k.bodyText()
    assert.match(text, /Asha Patel/)
    assert.match(text, /Meera Joshi/)
    assert.match(text, /Not set/, 'the person with no schedule is called that')
    assert.match(text, /Hours differ/, 'the person who drifted is flagged')
    assert.match(text, /Mon–Fri 09:00–18:00/)

    const chips = screen.k.all('[role="radio"]').map((chip) => chip.getAttribute('aria-label') ?? textOf(chip))
    assert.ok(chips.includes('Not set 1'), `the count of people with no schedule is on its chip: ${chips.join(' | ')}`)
    assert.ok(chips.includes('Hours differ 1'))

    const pick = screen.k.all('input[type="checkbox"]').find((input) => input.getAttribute('aria-label') === 'Select Meera Joshi')
    assert.ok(pick)
    await screen.k.click(pick)
    await settle(screen.k, 4)
    assert.match(screen.k.bodyText(), /1 selected/)
    const put = screen.k.all('button').find((button) => textOf(button) === 'Put on a shift')
    assert.ok(put, 'the selection can be put on a shift')
    await screen.k.click(put)
    await settle(screen.k, 8, 30)
    assert.match(screen.k.bodyText(), /Meera Joshi/, 'the dialog names who it is for')
    assert.ok(screen.k.one('[role="dialog"]'))
  })

  it('asks the overview for the filter it was given, and for the page of 25', async () => {
    const screen = await openDesk('tab=schedules&state=unset')
    const asked = screen.to('/attendance/admin/schedule-overview')
    assert.ok(asked.length >= 1)
    assert.equal(asked[0].query.get('state'), 'unset')
    assert.equal(asked[0].query.get('per_page'), '25')
  })
})
