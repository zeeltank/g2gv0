import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { answering, buttonNamed, byLabel, DIRECTORY_PATH, press, ROW } from './employee-drawer-kit'

/**
 * The employee drawer as a person meets it: the real shell, the real tabs and the real drawer in a fake browser, only the network replaced. What is proved is the shape the
 * two tracks agreed (CONTRACT section 7: seven tabs, in this order, each drawn only while it is open) and what the shell owns: the one read of the person, the unsaved-changes
 * question, and who is offered what.
 */

const ADMIN = { id: '2', email: 'hr@example.test', name: 'HR Admin', role: 'administrator' }
const HEAD = { id: '3', email: 'head@example.test', name: 'Department Head', role: 'department_head' }

const WEEK = {
  monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0,
  monday_in_date: '09:00:00', monday_out_date: '18:00:00', tuesday_in_date: '09:00:00', tuesday_out_date: '18:00:00',
  wednesday_in_date: '09:00:00', wednesday_out_date: '18:00:00', thursday_in_date: '09:00:00', thursday_out_date: '18:00:00',
  friday_in_date: '09:00:00', friday_out_date: '18:00:00', saturday_in_date: '09:00:00', saturday_out_date: '14:00:00',
  sunday_in_date: null, sunday_out_date: null,
}

/** What the directory's own read of one person returns. */
const DIRECTORY = {
  id: 7, first_name: 'Meera', middle_name: null, last_name: 'Shah', full_name: 'Meera Shah', email: 'meera@example.test', mobile: '9876543210', status: 1, department_id: 1,
  user_profile_id: 3, location_id: 1, location_name: 'Surat', jobrole: 'Teacher', department_name: 'Science', total_experience: '6.5', country_code: 'IN', gender: 'F',
  birthdate: '1990-04-12', joined_date: '2024-06-03', address: '12 Example Street', city: 'Surat', state: 'Gujarat', pincode: '395007', employee_no: 'E-7',
}

/** What the older edit payload returns: the week, and the lists it always carried. */
const LEGACY = {
  status: 1, message: 'ok', data: { ...WEEK, shift_name: 'General' },
  departments: [{ id: 1, name: 'Science' }], jobroleList: [{ id: 5, jobrole: 'Teacher', department_id: 1 }], user_profiles: [{ id: 3, name: 'HR Manager' }], employees: [],
}

const REFERENCE = {
  shifts: [], departments: [{ id: 1, name: 'Science', location_id: 1 }], job_roles: [{ id: 5, name: 'Teacher', department_id: 1 }], user_profiles: [{ id: 3, name: 'HR Manager' }],
  levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [{ id: 1, name: 'Surat' }],
}

const HISTORY = { status: 1, message: 'ok', data: { items: [], next_cursor: null, recorded_since: {} } }

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

type Open = { user?: typeof ADMIN | typeof HEAD; respond?: (call: Call) => unknown }

async function open(opts: Open = {}) {
  const screen = await screenKit({
    pathname: DIRECTORY_PATH,
    respond: answering([], false, (call) => {
      const own = opts.respond?.(call)
      if (own !== undefined) return own
      if (call.path.endsWith('/user/add_user/7/edit')) return LEGACY
      if (call.path.endsWith('/employees-management/7') && call.method === 'GET') return { status: 1, message: 'ok', data: DIRECTORY }
      if (call.path.endsWith('/employee-record/7/history')) return HISTORY
      return undefined
    }),
  })
  active = screen
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const { EmployeeDirectorySheets, DRAWER_TABS } = await import('../../components/domain/organization/employee-directory-sheets')

  const log = { closed: 0, changed: 0 }
  await screen.mount(
    screen.k.h(AuthContext.Provider, { value: { user: opts.user ?? ADMIN } as never }, screen.k.h(EmployeeDirectorySheets, {
      isAddSheetOpen: false,
      onAddSheetOpenChange: () => undefined,
      activeEmployee: ROW,
      onCloseEmployeeSheet: () => { log.closed += 1 },
      referenceData: REFERENCE,
      onEmployeeChanged: async () => { log.changed += 1 },
    })),
    80,
  )
  await settle(screen.k, 10, 20)
  return { ...screen, log, tabs: DRAWER_TABS }
}

const tabNamed = (k: Awaited<ReturnType<typeof open>>['k'], name: string) => k.all('[role="tab"]').find((tab) => textOf(tab) === name)

async function openTab(s: Awaited<ReturnType<typeof open>>, name: string) {
  const tab = tabNamed(s.k, name)
  assert.ok(tab, `the tab "${name}" is drawn`)
  await s.k.click(tab)
  await settle(s.k, 10, 20)
}

describe('the drawer’s tabs', () => {
  it('lists exactly seven tabs, in the order the contract names, and opens on the Profile', async () => {
    const s = await open()
    const names = s.k.all('[role="tab"]').map((tab) => textOf(tab))

    assert.deepEqual(names, ['Profile', 'Attendance', 'Documents', 'Job role', 'Skills and competencies', 'Certificates', 'History'])
    assert.deepEqual(s.tabs.map((tab) => tab.id), ['profile', 'attendance', 'documents', 'job-role', 'skills', 'certificates', 'history'], 'the ids the other tab files are mounted by')
    assert.equal(s.k.all('[role="tablist"]').length, 1)
    assert.equal(textOf(s.k.one('[role="tab"][aria-selected="true"]')), 'Profile')
  })

  it('does not bring the old tabs back', async () => {
    const s = await open()
    const text = s.k.all('[role="tab"]').map((tab) => textOf(tab)).join('|')
    for (const gone of ['Personal Information', 'Upload Document', 'Jobrole Skill', 'Jobrole Tasks', 'Level of Responsibility', 'Competency', 'Capability Progress', 'Transfer History']) {
      assert.equal(text.includes(gone), false, gone)
    }
  })

  it('draws only the tab that is open', async () => {
    const s = await open()
    const panels = s.k.all('[role="tabpanel"]')
    const shown = panels.filter((panel) => !panel.hasAttribute('hidden'))

    assert.equal(shown.length, 1)
    assert.match(textOf(shown[0]), /Personal/)
    for (const panel of panels.filter((candidate) => candidate.hasAttribute('hidden'))) assert.equal(textOf(panel), '', 'a tab that is not open holds nothing')
  })

  it('names the person, what they do and what they are on, once the details have been read', async () => {
    const s = await open()
    const text = s.k.bodyText()
    assert.match(text, /Meera Shah/)
    assert.match(text, /Teacher/)
    assert.match(text, /Science/)
    assert.match(text, /Surat/)
    assert.match(text, /Mon–Fri 09:00–18:00/)
  })

  it('opens another tab and draws it, and only it', async () => {
    const s = await open()
    await openTab(s, 'History')

    assert.equal(textOf(s.k.one('[role="tab"][aria-selected="true"]')), 'History')
    assert.match(s.k.bodyText(), /Nothing has been recorded for this person yet\./)
    assert.equal(byLabel(s.k, 'Mobile number'), null, 'the Profile is not drawn behind it')
    assert.equal(s.to('/employee-record/7/history').length, 1, 'read once, when the tab was opened')
  })
})

describe('what the shell keeps for the tabs', () => {
  it('keeps what was typed in the Profile while another tab is open', async () => {
    const s = await open()
    await typeInto(s.k, byLabel(s.k, 'Mobile number') as Element, '9123456789')

    await openTab(s, 'History')
    await openTab(s, 'Profile')

    assert.equal((byLabel(s.k, 'Mobile number') as HTMLInputElement).value, '9123456789')
    assert.match(s.k.bodyText(), /1 unsaved change/)
  })

  it('reads the person once for all the tabs, not once for each', async () => {
    const s = await open()
    await openTab(s, 'History')
    await openTab(s, 'Profile')

    assert.equal(s.to('/user/add_user/7/edit').length, 1)
    assert.equal(s.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management/7')).length, 1)
  })

  it('asks before the drawer is closed with something unsaved, and closes at once with nothing', async () => {
    const s = await open()
    await s.k.press('Escape')
    await settle(s.k, 4)
    assert.equal(s.log.closed, 1, 'nothing was changed, so nothing was asked')

    await typeInto(s.k, byLabel(s.k, 'Mobile number') as Element, '9123456789')
    await s.k.press('Escape')
    await settle(s.k, 4)

    assert.equal(s.log.closed, 1, 'the drawer did not close')
    assert.match(s.k.bodyText(), /Discard your changes\?/)
  })

  it('saves the changed field only, tells the list behind the drawer, and reads the person again', async () => {
    const s = await open({ respond: (call) => (call.method === 'PUT' && call.path.endsWith('/employees-management/7') ? { status: 1, message: 'ok', data: {} } : undefined) })
    await typeInto(s.k, byLabel(s.k, 'Mobile number') as Element, '9123456789')
    await press(s.k, 'Save')

    const writes = s.calls.filter((call) => call.method === 'PUT')
    assert.equal(writes.length, 1)
    assert.deepEqual(writes[0].body, { mobile: '9123456789' })
    assert.equal(s.log.changed, 1, 'the list is told')
    assert.equal(s.to('/user/add_user/7/edit').length, 2, 'the person is read again after the save')
    assert.match(s.k.bodyText(), /Saved/)
  })
})

describe('who is offered what', () => {
  it('offers HR a Transfer button and a Save button', async () => {
    const s = await open()
    assert.ok(buttonNamed(s.k, 'Transfer'))
    assert.ok(buttonNamed(s.k, 'Save'))
    assert.doesNotMatch(s.k.bodyText(), /Only HR can change it/)
  })

  it('offers somebody else neither, and says why the record is read only', async () => {
    const s = await open({ user: HEAD })
    assert.equal(buttonNamed(s.k, 'Transfer'), undefined)
    assert.equal(buttonNamed(s.k, 'Save'), undefined)
    assert.match(s.k.bodyText(), /You can view this record\. Only HR can change it\./)
  })

  it('opens the transfer question over the drawer', async () => {
    const s = await open()
    await press(s.k, 'Transfer')
    assert.match(s.k.bodyText(), /Transfer employee/)
  })
})

describe('when the person cannot be read', () => {
  it('says so in one sentence, with a way to try again, and reads again when asked', async () => {
    const down = (call: Call) => (call.path.endsWith('/user/add_user/7/edit') || (call.path.endsWith('/employees-management/7') && call.method === 'GET')
      ? { status: 0, message: 'The server is busy.', __status: 500 }
      : undefined)
    const s = await open({ respond: down })

    assert.ok(s.k.one('[role="alert"]'), 'a failure is announced')
    assert.match(s.k.bodyText(), /The server is busy\./)
    assert.equal(byLabel(s.k, 'Mobile number'), null, 'no empty form is drawn in its place')

    const before = s.calls.length
    await press(s.k, 'Try again')
    assert.ok(s.calls.length >= before + 2, 'both reads were asked for again')
  })
})
