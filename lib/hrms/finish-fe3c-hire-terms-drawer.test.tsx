import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { answering, buttonNamed, byLabel, DIRECTORY_PATH, openPart, ROW } from '../organization/employee-drawer-kit'

/**
 * MOUNT POINT 1: THE EMPLOYEE DRAWER OF THE EMPLOYEE DIRECTORY (24 Dec 2026, finish run track FE-3c, decision D6).
 *
 * The "Hired on an offer" panel sits under the work facts of the drawer's Profile (its "Work" part): the real shell, the real Profile tab and the real panel in a fake browser, only the
 * network replaced. Pinned: HR sees the panel under the work form and the form itself is as it was (its fields and its Save button); the panel is read when the Work part is open and not
 * before; anybody else is never asked for it and sees the drawer as it was; a person who was not hired on an offer, and a read that fails, leave the Work part exactly as it was.
 */

const ADMIN = { id: '2', email: 'hr@example.test', name: 'HR Admin', role: 'administrator' }
const HR = { id: '4', email: 'hr2@example.test', name: 'HR Executive', role: 'hr_executive' }
const HEAD = { id: '3', email: 'head@example.test', name: 'Department Head', role: 'department_head' }

const DIRECTORY = {
  id: 7, first_name: 'Meera', middle_name: null, last_name: 'Shah', full_name: 'Meera Shah', email: 'meera@example.test', mobile: '9876543210', status: 1, department_id: 1,
  user_profile_id: 3, location_id: 1, location_name: 'Surat', jobrole: 'Teacher', department_name: 'Science', total_experience: '6.5', country_code: 'IN', gender: 'F',
  birthdate: '1990-04-12', joined_date: '2024-06-03', address: '12 Example Street', city: 'Surat', state: 'Gujarat', pincode: '395007', employee_no: 'E-7',
}

const LEGACY = {
  status: 1, message: 'ok', data: { monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 0, sunday: 0, shift_name: 'General' },
  departments: [{ id: 1, name: 'Science' }], jobroleList: [{ id: 5, jobrole: 'Teacher', department_id: 1 }], user_profiles: [{ id: 3, name: 'HR Manager' }], employees: [],
}

const REFERENCE = {
  shifts: [], departments: [{ id: 1, name: 'Science', location_id: 1 }], job_roles: [{ id: 5, name: 'Teacher', department_id: 1 }], user_profiles: [{ id: 3, name: 'HR Manager' }],
  levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [{ id: 1, name: 'Surat' }],
}

const FULL = {
  employee_id: 7,
  employment_type: 'Full-Time',
  designation: 'Senior Teacher',
  grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 },
  salary_structure: { exists: false, latest_year: null },
}

const NOTHING = { employee_id: 7, employment_type: null, designation: null, grade: null, ctc: null, salary_structure: { exists: false, latest_year: null } }

const READ = (data: unknown) => () => ({ status: 1, message: 'Success', data })
const REFUSED = (status: number, message: string) => () => ({ status: 0, message, __status: status })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function open(user: typeof ADMIN | typeof HEAD | typeof HR, hireTerms: (call: Call) => unknown) {
  const screen = await screenKit({
    pathname: DIRECTORY_PATH,
    respond: answering([], false, (call) => {
      if (call.path.endsWith('/employees-management/7/hire-terms')) return hireTerms(call)
      if (call.path.endsWith('/user/add_user/7/edit')) return LEGACY
      if (call.path.endsWith('/employees-management/7') && call.method === 'GET') return { status: 1, message: 'ok', data: DIRECTORY }
      if (call.path.endsWith('/employee-record/7/history')) return { status: 1, message: 'ok', data: { items: [], next_cursor: null, recorded_since: {} } }
      return undefined
    }),
  })
  active = screen
  /* eslint-disable @typescript-eslint/no-require-imports -- the drawer shares one copy of the auth context with the harness, see lib/organization/employee-drawer-shell.test.ts */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const { EmployeeDirectorySheets } = await import('../../components/domain/organization/employee-directory-sheets')

  await screen.mount(
    screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(EmployeeDirectorySheets, {
      isAddSheetOpen: false,
      onAddSheetOpenChange: () => undefined,
      activeEmployee: ROW,
      onCloseEmployeeSheet: () => undefined,
      referenceData: REFERENCE,
      onEmployeeChanged: async () => undefined,
    })),
    80,
  )
  await settle(screen.k, 10, 20)
  return { ...screen, reads: () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management/7/hire-terms')) }
}

type Drawer = Awaited<ReturnType<typeof open>>

/** The page as a person reads it (a space where one block ends and the next begins). */
const bodyText = (s: Drawer) => textOf(s.k.w.document.body)

describe('the employee drawer: what HR sees under the work facts', () => {
  it('draws the panel under the work form, once the Work part is open, and not before', async () => {
    const s = await open(ADMIN, READ(FULL))

    assert.equal(s.reads().length, 0, 'the Personal part is open: nothing about the hire is read yet')
    assert.doesNotMatch(bodyText(s), /Hired on an offer/)

    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)

    const text = bodyText(s)
    assert.equal(s.reads().length, 1, 'read once, when the Work part was opened')
    assert.match(text, /Hired on an offer/)
    assert.match(text, /Employment type Full-Time/)
    assert.match(text, /Designation Senior Teacher/)
    assert.match(text, /Grade L3/)
    assert.match(text, /CTC on the offer ₹6,00,000 per year, from 5 Jan 2027/)
    assert.match(text, /Pay heads are not set yet\. Set them on Payroll > Salary Structure\./)
    assert.ok(text.indexOf('Joined date') < text.indexOf('Hired on an offer'), 'under the work facts, not above them')
  })

  it('leaves the work form as it was: its fields, its Save button, and nothing in the panel to type into', async () => {
    const s = await open(HR, READ(FULL))
    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)

    for (const label of ['Employee number', 'Joined date', 'Experience (years)', 'Status']) assert.ok(byLabel(s.k, label) !== null, `${label} is still drawn`)
    assert.ok(buttonNamed(s.k, 'Save') !== undefined, 'HR still has the Save button')

    const section = s.k.all('section').find((candidate) => textOf(candidate).startsWith('Hired on an offer'))
    assert.ok(section, 'the panel is a part of its own')
    assert.equal(section.querySelectorAll('input, select, textarea, button').length, 0, 'it is read only: no box and no button')
    assert.ok(section.closest('form') === null, 'and it is not inside the work form')
  })

  it('takes the panel away with the Work part, and reads again when the part is opened again', async () => {
    const s = await open(ADMIN, READ(FULL))
    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)
    assert.match(bodyText(s), /Hired on an offer/)

    await openPart(s.k, 'Address')
    assert.doesNotMatch(bodyText(s), /Hired on an offer/, 'no other part carries it')

    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)
    assert.match(bodyText(s), /CTC on the offer/)
    assert.equal(s.reads().length, 2)
  })
})

describe('the employee drawer: everybody else', () => {
  it('never asks for the panel, and shows the Work part as it was, to a role that is not HR', async () => {
    const s = await open(HEAD, READ(FULL))
    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)

    assert.equal(s.reads().length, 0, 'the server would refuse it, so it is not asked')
    assert.doesNotMatch(bodyText(s), /Hired on an offer|CTC|Employment type|Designation|Pay heads/)
    assert.ok(bodyText(s).includes('Joined date'), 'the work facts are drawn as before')
    assert.equal(buttonNamed(s.k, 'Save'), undefined, 'and a person who may only look still has no Save button')
  })

  it('leaves the Work part as it was for a person who was not hired on an offer', async () => {
    const s = await open(ADMIN, READ(NOTHING))
    await openPart(s.k, 'Work')
    await settle(s.k, 8, 20)

    assert.equal(s.reads().length, 1, 'the read was made')
    assert.doesNotMatch(bodyText(s), /Hired on an offer|Pay heads/, 'and nothing was drawn for it')
    assert.equal(s.k.all('section').filter((candidate) => textOf(candidate).startsWith('Hired on an offer')).length, 0)
    assert.ok(bodyText(s).includes('Joined date'))
  })

  it('leaves the Work part as it was, with no error, when the read is refused or fails', async () => {
    for (const [status, message] of [[403, 'You do not have permission to perform this action.'], [404, 'Employee not found'], [500, 'The server is busy.']] as const) {
      const s = await open(ADMIN, REFUSED(status, message))
      await openPart(s.k, 'Work')
      await settle(s.k, 8, 20)

      assert.equal(s.reads().length, 1, `${status}: the read was made`)
      assert.doesNotMatch(bodyText(s), /Hired on an offer|The server is busy|Employee not found|permission/, `${status}: nothing was said about it`)
      assert.equal(s.k.all('[role="alert"]').length, 0, `${status}: no banner`)
      assert.ok(bodyText(s).includes('Joined date'), `${status}: the form is there`)
      assert.ok(buttonNamed(s.k, 'Save') !== undefined, `${status}: and so is its Save button`)
      s.restore()
      active = null
      await disposeAll()
    }
  })
})
