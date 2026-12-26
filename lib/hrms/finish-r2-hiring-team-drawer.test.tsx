import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { answering, buttonNamed, byLabel, DIRECTORY_PATH, openPart, partsOf, ROW } from '../organization/employee-drawer-kit'

/**
 * MOUNT POINT: THE EMPLOYEE DRAWER OF THE EMPLOYEE DIRECTORY (Talent round 2, 25 Dec 2026, track H-B2).
 *
 * The "Hiring team" panel sits under the work facts of the drawer's Profile (its "Work" part), right after "Hired on an offer": the real shell, the real Profile tab and the real panel in a fake
 * browser, only the network replaced. Pinned: HR sees the panel under the hire terms and the work form is as it was (its fields and its Save button); the panel is read when the Work part is open and
 * not before; anybody else is never asked for it and sees the drawer as it was; there is no new tab and no new part; a refusal (403), a 404 and a request nobody claimed (the stand-in server answers
 * those `{ status: 1, data: [] }` with a 200, which is "nothing", not a member) leave the Work part exactly as it was, with no alert; and a server error draws one visible "Try again" that reads again.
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

const TERMS = {
  employee_id: 7, employment_type: 'Full-Time', designation: 'Senior Teacher', grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 },
  salary_structure: { exists: true, latest_year: 2026 },
}

const MEMBER = {
  id: 31, role_id: 4, role: 'Interviewer', role_key: 'interviewer', role_active: true, can_recruit: false, can_interview: true, active: true, department_id: 1, department: 'Science',
  added_on: '2026-03-12', system_role: { id: 3, name: 'HR Manager', key: 'hr_manager' }, can_open_recruitment: true,
}

const ADDRESS = '/module/talent-management/administration'
const TEAM_ADDRESS = `${ADDRESS}?tab=hiring-team`

/** The menu of a person who may open Talent > Administration, cached in the tab the way the shell leaves it (the hook reads it from there first). */
const TALENT_MENU = [{
  id: 3, label: 'Talent Management', icon: null, access_link: '/module/talent-management', page_type: null, sort_order: 1, parent_id: null,
  children: [{ id: 178, label: 'Administration', icon: null, access_link: ADDRESS, page_type: 'page', sort_order: 9, parent_id: 3, children: [] }],
}]

const READ = (data: unknown) => () => ({ status: 1, message: 'Success', data })
const REFUSED = (status: number, message: string) => () => ({ status: 0, message, __status: status })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

/** `hiringTeam` answers the read of the hiring team; `null` leaves it unclaimed, as the other drawer tests do (the stand-in answers it `{ status: 1, data: [] }`). */
async function open(user: typeof ADMIN | typeof HEAD | typeof HR, hiringTeam: ((call: Call) => unknown) | null, options: { screenInMenu?: boolean } = {}) {
  const screen = await screenKit({
    pathname: DIRECTORY_PATH,
    respond: answering([], false, (call) => {
      if (call.path.endsWith('/employees-management/7/hiring-team')) return hiringTeam?.(call)
      if (call.path.endsWith('/employees-management/7/hire-terms')) return READ(TERMS)()
      if (call.path.endsWith('/user/add_user/7/edit')) return LEGACY
      if (call.path.endsWith('/employees-management/7') && call.method === 'GET') return { status: 1, message: 'ok', data: DIRECTORY }
      if (call.path.endsWith('/employee-record/7/history')) return { status: 1, message: 'ok', data: { items: [], next_cursor: null, recorded_since: {} } }
      return undefined
    }),
  })
  active = screen

  if (options.screenInMenu !== false) {
    const session = JSON.parse(screen.k.w.localStorage.getItem('userData') ?? '{}') as { sub_institute_id?: number; user_profile_id?: number }
    screen.k.w.sessionStorage.setItem(
      `gtg-sidebar-cache-v3:${session.sub_institute_id}:${session.user_profile_id}`,
      JSON.stringify({ status_code: 200, message: 'ok', data: TALENT_MENU }),
    )
  }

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
  return { ...screen, reads: () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management/7/hiring-team')) }
}

type Drawer = Awaited<ReturnType<typeof open>>

/** The page as a person reads it (a space where one block ends and the next begins). */
const bodyText = (s: Drawer) => textOf(s.k.w.document.body)

/** The panel as a part of the page: the section that has the heading "Hiring team". */
const panelOf = (s: Drawer) => s.k.all('section').find((candidate) => textOf(candidate).startsWith('Hiring team'))

/** Opens the Work part and lets what it reads finish. */
async function openWork(s: Drawer) {
  await openPart(s.k, 'Work')
  await settle(s.k, 8, 20)
}

describe('the employee drawer: what HR sees under the work facts', () => {
  it('draws the panel under the hire terms, once the Work part is open, and not before', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: MEMBER }))

    assert.equal(s.reads().length, 0, 'the Personal part is open: nothing about the hiring team is read yet')
    assert.doesNotMatch(bodyText(s), /Hiring team/)

    await openWork(s)

    const text = bodyText(s)
    assert.equal(s.reads().length, 1, 'read once, when the Work part was opened')
    assert.match(text, /Hiring team/)
    assert.match(text, /Role in hiring Interviewer/)
    assert.match(text, /Status Active/)
    assert.match(text, /Department \(on the team\) Science/)
    assert.match(text, /Added on 12 Mar 2026/)
    assert.match(text, /System role HR Manager/)
    assert.doesNotMatch(text, /cannot open Recruitment/, 'HR Manager can open it: nothing to say')
    assert.ok(text.indexOf('Joined date') < text.indexOf('Hired on an offer'), 'the hire terms are under the work facts')
    assert.ok(text.indexOf('Hired on an offer') < text.indexOf('Role in hiring'), 'and the hiring team is under the hire terms, not above them')
  })

  it('links to the Hiring team tab of Talent > Administration, when the person\'s menu holds that screen', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: MEMBER }))
    await openWork(s)

    const anchors = panelOf(s)?.querySelectorAll('a') ?? []
    assert.deepEqual(Array.from(anchors).map((anchor) => [textOf(anchor), anchor.getAttribute('href')]), [['Open hiring team', TEAM_ADDRESS]])
  })

  it('draws no link, and still the facts, when the menu does not hold the screen', async () => {
    const s = await open(HR, READ({ employee_id: 7, member: MEMBER }), { screenInMenu: false })
    await openWork(s)

    assert.match(bodyText(s), /Role in hiring Interviewer/)
    assert.equal(panelOf(s)?.querySelectorAll('a').length, 0)
  })

  it('says the sentence about Recruitment, with the first name, when the system role cannot open it', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: { ...MEMBER, system_role: { id: 21, name: 'HR Executive', key: 'hr_executive' }, can_open_recruitment: false } }))
    await openWork(s)

    assert.match(bodyText(s), /Meera's system role is HR Executive, which cannot open Recruitment\./)
  })

  it('says nothing about Recruitment when it cannot be known', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: { ...MEMBER, can_open_recruitment: null } }))
    await openWork(s)

    assert.doesNotMatch(bodyText(s), /Recruitment/)
  })

  it('says one quiet line, with a way to add the person, when they are not on the hiring team', async () => {
    const s = await open(HR, READ({ employee_id: 7, member: null }))
    await openWork(s)

    const panel = panelOf(s)
    assert.ok(panel, 'the panel is drawn')
    assert.match(textOf(panel), /^Hiring team Not on the hiring team\. Add to the hiring team$/)
    assert.deepEqual(Array.from(panel.querySelectorAll('a')).map((anchor) => anchor.getAttribute('href')), [TEAM_ADDRESS])
    assert.equal(panel.querySelectorAll('dl').length, 0)
  })

  it('leaves the work form as it was: its fields, its Save button, and nothing in the panel to type into', async () => {
    const s = await open(HR, READ({ employee_id: 7, member: MEMBER }))
    await openWork(s)

    for (const label of ['Employee number', 'Joined date', 'Experience (years)', 'Status']) assert.ok(byLabel(s.k, label) !== null, `${label} is still drawn`)
    assert.ok(buttonNamed(s.k, 'Save') !== undefined, 'HR still has the Save button')

    const panel = panelOf(s)
    assert.ok(panel, 'the panel is a part of its own')
    assert.equal(panel.querySelectorAll('input, select, textarea, button').length, 0, 'it is read only: no box and no button')
    assert.ok(panel.closest('form') === null, 'and it is not inside the work form')
  })

  it('takes the panel away with the Work part, and reads again when the part is opened again', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: MEMBER }))
    await openWork(s)
    assert.match(bodyText(s), /Role in hiring/)

    await openPart(s.k, 'Address')
    assert.doesNotMatch(bodyText(s), /Hiring team|Role in hiring/, 'no other part carries it')

    await openWork(s)
    assert.match(bodyText(s), /Role in hiring Interviewer/)
    assert.equal(s.reads().length, 2)
  })

  it('adds no tab and no part to the drawer', async () => {
    const s = await open(ADMIN, READ({ employee_id: 7, member: MEMBER }))
    await openWork(s)

    assert.deepEqual(s.k.all('[role="tab"]').map((tab) => textOf(tab)), ['Profile', 'Attendance', 'Documents', 'Job role', 'Capability', 'Certificates', 'History'])
    assert.deepEqual(partsOf(s.k), ['Personal', 'Work', 'Address', 'Emergency contacts', 'Reporting', 'More details'])
  })
})

describe('the employee drawer: everybody else', () => {
  it('never asks for the panel, and shows the Work part as it was, to a role that is not HR', async () => {
    const s = await open(HEAD, READ({ employee_id: 7, member: MEMBER }))
    await openWork(s)

    assert.equal(s.reads().length, 0, 'the server would refuse it, so it is not asked')
    assert.equal(s.calls.filter((call) => call.path.includes('hiring-team')).length, 0)
    assert.doesNotMatch(bodyText(s), /Hiring team|Role in hiring|Interviewer|System role/)
    assert.ok(bodyText(s).includes('Joined date'), 'the work facts are drawn as before')
    assert.equal(buttonNamed(s.k, 'Save'), undefined, 'and a person who may only look still has no Save button')
  })
})

describe('the employee drawer: when the read does not give a member', () => {
  it('leaves the Work part as it was, with no alert, when the read is refused or the person is not found', async () => {
    for (const [status, message] of [[403, 'You do not have permission to perform this action.'], [404, 'Employee not found']] as const) {
      const s = await open(ADMIN, REFUSED(status, message))
      await openWork(s)

      assert.equal(s.reads().length, 1, `${status}: the read was made`)
      assert.doesNotMatch(bodyText(s), /Hiring team|Employee not found|permission/, `${status}: nothing was said about it`)
      assert.equal(panelOf(s), undefined, `${status}: no panel`)
      assert.equal(s.k.all('[role="alert"]').length, 0, `${status}: no banner`)
      assert.ok(bodyText(s).includes('Joined date'), `${status}: the form is there`)
      assert.ok(buttonNamed(s.k, 'Save') !== undefined, `${status}: and so is its Save button`)
      assert.match(bodyText(s), /Hired on an offer/, `${status}: the hire terms next to it are untouched`)
      s.restore()
      active = null
      await disposeAll()
    }
  })

  it('reads a request nobody claimed ({ status: 1, data: [] } with a 200) as nothing, not as a member', async () => {
    const s = await open(ADMIN, null)
    await openWork(s)

    assert.equal(s.reads().length, 1)
    assert.doesNotMatch(bodyText(s), /Hiring team|Not on the hiring team|Role in hiring/)
    assert.equal(s.k.all('[role="alert"]').length, 0)
    assert.ok(bodyText(s).includes('Joined date'))
    assert.ok(buttonNamed(s.k, 'Save') !== undefined)
  })
})

describe('the employee drawer: when the server fails', () => {
  it('draws one visible "Try again" for a server error, and leaves the rest of the Work part alone', async () => {
    const s = await open(ADMIN, REFUSED(500, 'SQLSTATE[HY000]: General error'))
    await openWork(s)

    const alerts = s.k.all('[role="alert"]')
    assert.equal(alerts.length, 1, 'one visible alert')
    assert.equal(textOf(alerts[0]), 'The hiring team could not be loaded. Try again')
    assert.ok(buttonNamed(s.k, 'Try again') !== undefined)
    assert.doesNotMatch(bodyText(s), /SQLSTATE|General error/, 'the server\'s own words stay out')
    assert.ok(bodyText(s).includes('Joined date'), 'the form is there')
    assert.ok(buttonNamed(s.k, 'Save') !== undefined, 'and so is its Save button')
    assert.match(bodyText(s), /Hired on an offer/, 'and so are the hire terms')
  })

  it('reads again when "Try again" is pressed, and then draws the member', async () => {
    let failing = true
    const s = await open(ADMIN, () => (failing ? REFUSED(500, 'The server is busy.')() : READ({ employee_id: 7, member: MEMBER })()))
    await openWork(s)
    assert.equal(s.k.all('[role="alert"]').length, 1)

    failing = false
    const retry = buttonNamed(s.k, 'Try again')
    assert.ok(retry, 'the button is there')
    await s.k.click(retry)
    await settle(s.k, 8, 20)

    assert.equal(s.reads().length, 2, 'read again, once')
    assert.equal(s.k.all('[role="alert"]').length, 0, 'the alert is gone')
    assert.match(bodyText(s), /Role in hiring Interviewer/)
  })
})
