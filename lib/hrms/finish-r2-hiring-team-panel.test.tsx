/**
 * THE "HIRING TEAM" PANEL OF THE EMPLOYEE DRAWER (Talent round 2, 25 Dec 2026, track H-B2).
 *
 * What HR reads about a person in the Employee Directory's drawer: whether they are on the hiring team, the role they hold there, whether they are switched on, the department, the day they were
 * added, their system role, and one sentence when that system role cannot open Recruitment. The real panel, the real service and the real API client run in the fake browser; only the network is
 * replaced (the screen-access harness's `fetch`), so every request is on record: its path, its query and its headers.
 *
 * Pinned: each line is printed from a member's answer; a person who is not on the team is one quiet line; the links go to the Hiring team tab of Talent > Administration and only when the person's
 * menu holds that screen; the sentence about Recruitment is said only when the server says the role cannot open it; NOTHING is drawn (no heading, no box, no alert) for a refusal, a 404 and an
 * answer that is not an answer (the stand-in server of the other drawer tests answers an unclaimed request with `{ status: 1, data: [] }`: that is "nothing", not a member); a server error or a
 * dropped connection draws one visible "Try again" that really reads again; every role but HR makes no request; the credential rides in the Authorization header and never in the URL; a new person
 * is never shown the last person's team; and a first name that arrives after the read never makes a second read. Everything invented: no real person.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the panel comes in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ComponentType } from 'react'
import { menuRow, type FakeScreenAccessServer, type MenuRow } from '../screen-access/fake-server'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, codeOf, designBreaches, ME, ok, pageText, refused, textOf, type Answerer } from '../talent/my-test-kit'

afterEach(cleanup)

type PanelProps = { employeeId: number | string; firstName?: string | null; fullName?: string | null }

const MODULE = '../../components/domain/organization/edit-employee/profile/employee-hiring-team'
const PANEL_FILES = [
  'components/domain/organization/edit-employee/profile/employee-hiring-team.tsx',
  'components/domain/organization/edit-employee/profile/employee-hiring-team-model.ts',
]

/** The real panel with these props, chosen after the fake browser exists (it must share one copy of the auth context and React with the harness). */
const panel = (props: PanelProps) => (): ComponentType => {
  const { EmployeeHiringTeam } = require(MODULE) as typeof import('../../components/domain/organization/edit-employee/profile/employee-hiring-team')
  const { createElement } = require('react') as typeof import('react')
  return function Panel() { return createElement(EmployeeHiringTeam, props) }
}

/**
 * `mountScreen` of the Talent test kit, with the query client the sidebar hook needs (the panel asks the menu whether the person may open Talent > Administration, as the drawer does): the real
 * harness, a signed-in person with this role, and the answers of the test for everything the fake server does not know.
 */
async function mountPanel(pick: () => ComponentType, options: { role?: string; answer: Answerer; configure?: (server: FakeScreenAccessServer) => void }) {
  const t = await harness({
    pathname: '/module/organizational-management/user-management/employee-directory',
    session: { token: 'test-token', sub_institute_id: 6, user_id: ME, user_profile_id: 5 },
    delegate: options.answer,
    configure: options.configure,
  })
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const Screen = pick()
  const user = { id: String(ME), email: 'person@example.test', name: 'Test Person', role: options.role ?? 'employee' }
  await t.k.render(t.router.wrap(t.k.h(QueryClientProvider, { client: t.client }, t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(Screen, null)))))
  return t
}

const ADMINISTRATION = '/module/talent-management/administration'
const HIRING_TEAM_ADDRESS = `${ADMINISTRATION}?tab=hiring-team`

/** The menu of a person who may open Talent > Administration. */
const TALENT_MENU: MenuRow[] = [menuRow(3, 'Talent Management', '/module/talent-management', [menuRow(178, 'Administration', ADMINISTRATION)])]

const MEMBER = {
  id: 31,
  role_id: 4,
  role: 'Interviewer',
  role_key: 'interviewer',
  role_active: true,
  can_recruit: false,
  can_interview: true,
  active: true,
  department_id: 1,
  department: 'Science',
  added_on: '2026-03-12',
  system_role: { id: 3, name: 'Department Head', key: 'department_head' },
  can_open_recruitment: true,
}

const MEMBER_ANSWER = { employee_id: 7, member: MEMBER }
const NOT_A_MEMBER = { employee_id: 7, member: null }

const HR_ROLES = ['administrator', 'hr_manager', 'hr_executive']
const OTHER_ROLES = ['employee', 'reporting_manager', 'department_head', 'executive', 'auditor', 'recruiter']

const PATH = '/employees-management/7/hiring-team'

/** The server as it answers this one read: the way the Laravel controller writes a 200. */
const answering = (data: unknown): Answerer => (call) => (call.method === 'GET' && call.path.endsWith(PATH) ? ok({ status: 1, message: 'Success', data }) : null)

async function open(role: string, answer: Answerer, props: Partial<PanelProps> = {}, menu: MenuRow[] | null = TALENT_MENU) {
  const t = await mountPanel(panel({ employeeId: 7, firstName: 'Meera', ...props }), {
    role,
    answer,
    configure: (fake) => { if (menu) fake.state.menu = menu },
  })
  await t.k.tick(60)
  return t
}

type Opened = Awaited<ReturnType<typeof open>>

const reads = (t: Opened) => callsTo(t, 'GET', PATH)
const links = (t: Opened) => t.k.all('a').map((anchor) => ({ text: textOf(anchor), href: anchor.getAttribute('href') }))

describe('what HR reads about a member', () => {
  it('prints the heading and each line, under the labels the owner asked for, for every HR role', async () => {
    for (const role of HR_ROLES) {
      const t = await open(role, answering(MEMBER_ANSWER))
      const text = pageText(t)

      assert.equal(reads(t).length, 1, `${role}: one read`)
      assert.match(text, /^Hiring team /, `${role}: the heading comes first`)
      assert.match(text, /Role in hiring Interviewer/)
      assert.match(text, /Status Active/)
      assert.match(text, /Department \(on the team\) Science/)
      assert.match(text, /Added on 12 Mar 2026/)
      assert.match(text, /System role Department Head/)
      assert.doesNotMatch(text, /cannot open Recruitment/, `${role}: the role can open it, so there is nothing to say`)
      assert.ok(t.k.one('section h3'), `${role}: a part of the drawer, with its heading`)
      assert.equal(t.k.all('dt').map((term) => textOf(term)).join('|'), 'Role in hiring|Status|Department (on the team)|Added on|System role')
      await cleanup()
    }
  })

  it('never writes a bare "Role" label', async () => {
    const t = await open('administrator', answering({ employee_id: 7, member: { ...MEMBER, role: 'HR Manager', system_role: { id: 20, name: 'HR Manager', key: 'hr_manager' } } }))

    assert.ok(!t.k.all('dt').some((term) => textOf(term) === 'Role'))
    assert.match(pageText(t), /Role in hiring HR Manager/)
    assert.match(pageText(t), /System role HR Manager/)
  })

  it('says Inactive for a row that is switched off, and "(inactive role)" for a hiring role that is switched off', async () => {
    const t = await open('hr_manager', answering({ employee_id: 7, member: { ...MEMBER, active: false, role_active: false, can_recruit: false, can_interview: false } }))

    assert.match(pageText(t), /Role in hiring Interviewer \(inactive role\)/)
    assert.match(pageText(t), /Status Inactive/)
  })

  it('writes a dash where there is no department or day, and "None" for a person with no system role', async () => {
    const t = await open('hr_executive', answering({ employee_id: 7, member: { ...MEMBER, department: null, department_id: null, added_on: null, system_role: null, can_open_recruitment: null } }))

    assert.match(pageText(t), /Department \(on the team\) — Added on — System role None/)
    assert.doesNotMatch(pageText(t), /cannot open Recruitment/)
  })

  it('says one sentence when the server says the system role cannot open Recruitment, naming the person by first name', async () => {
    const cannot = { ...MEMBER, system_role: { id: 21, name: 'HR Executive', key: 'hr_executive' }, can_open_recruitment: false }
    const t = await open('administrator', answering({ employee_id: 7, member: cannot }))

    assert.match(pageText(t), /Meera's system role is HR Executive, which cannot open Recruitment\./)
    assert.equal(t.k.all('p').filter((line) => /cannot open Recruitment/.test(textOf(line))).length, 1, 'one sentence, not two')
  })

  it('takes the first name from the full name when the drawer holds no separate first name, and is general when it holds none', async () => {
    const cannot = answering({ employee_id: 7, member: { ...MEMBER, system_role: { id: 21, name: 'HR Executive', key: 'hr_executive' }, can_open_recruitment: false } })

    const fromFull = await open('administrator', cannot, { firstName: null, fullName: 'Asha Menon' })
    assert.match(pageText(fromFull), /Asha's system role is HR Executive/)
    await cleanup()

    const none = await open('administrator', cannot, { firstName: undefined, fullName: undefined })
    assert.match(pageText(none), /This person's system role is HR Executive/)
  })

  it('says nothing about Recruitment when it cannot be known (null) and never turns that into a "no"', async () => {
    for (const unknown of [null, undefined]) {
      const t = await open('administrator', answering({ employee_id: 7, member: { ...MEMBER, can_open_recruitment: unknown } }))
      assert.doesNotMatch(pageText(t), /Recruitment|cannot|not able|no access/i, JSON.stringify(unknown) ?? 'undefined')
      await cleanup()
    }
  })

  it('is read only: it prints no box to type into and sends no write of any kind', async () => {
    const t = await open('administrator', answering(MEMBER_ANSWER))

    assert.equal(t.k.all('input, select, textarea, form').length, 0)
    assert.equal(t.k.all('button').length, 0, 'nothing to press while the read is fine: the ways on are links')
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [])
  })
})

describe('a person who is not on the hiring team', () => {
  it('is one quiet line, with a way to add them', async () => {
    const t = await open('hr_manager', answering(NOT_A_MEMBER))
    const text = pageText(t)

    assert.match(text, /^Hiring team Not on the hiring team\. Add to the hiring team$/)
    assert.equal(t.k.all('dl, dt, dd').length, 0, 'no lines of a member')
    assert.equal(t.k.all('[role="alert"]').length, 0)
    assert.deepEqual(links(t), [{ text: 'Add to the hiring team', href: HIRING_TEAM_ADDRESS }])
  })
})

describe('the way into Talent > Administration', () => {
  it('goes to the Hiring team tab, for a member and for a person who is not one', async () => {
    const member = await open('administrator', answering(MEMBER_ANSWER))
    assert.deepEqual(links(member), [{ text: 'Open hiring team', href: HIRING_TEAM_ADDRESS }])
    await cleanup()

    const notMember = await open('administrator', answering(NOT_A_MEMBER))
    assert.deepEqual(links(notMember), [{ text: 'Add to the hiring team', href: HIRING_TEAM_ADDRESS }])
  })

  it('is not drawn when the person\'s menu does not hold the screen: the facts are there, and no link that would only lead to the dashboard', async () => {
    const withoutScreen = [menuRow(1, 'Home', '/dashboard'), menuRow(3, 'Talent Management', '/module/talent-management', [menuRow(46, 'Talent Dashboard', '/module/talent-management/talent-dashboard')])]

    const member = await open('hr_executive', answering(MEMBER_ANSWER), {}, withoutScreen)
    assert.match(pageText(member), /Role in hiring Interviewer/)
    assert.deepEqual(links(member), [])
    await cleanup()

    const notMember = await open('hr_executive', answering(NOT_A_MEMBER), {}, withoutScreen)
    assert.match(pageText(notMember), /^Hiring team Not on the hiring team\.$/)
    assert.deepEqual(links(notMember), [])
  })
})

describe('when there is nothing to show, nothing is drawn', () => {
  it('draws nothing, and no error, when the read is refused (403) or the person or route is not found (404)', async () => {
    const failures: Array<[string, Answerer]> = [
      ['403', () => refused(403, 'You do not have permission to perform this action.')],
      ['404', () => refused(404, 'Employee not found')],
      ['401', () => refused(401, 'Token expired')],
      ['422', () => refused(422, 'The given data was invalid.')],
    ]
    for (const [what, answer] of failures) {
      const t = await open('administrator', answer)

      assert.equal(reads(t).length, 1, `${what}: the read was made`)
      assert.equal(pageText(t), '', `${what}: nothing is drawn, not even the server's sentence`)
      assert.equal(t.k.all('[role="alert"], [role="status"], section, h3, button').length, 0, `${what}: no banner, no heading, no button`)
      await cleanup()
    }
  })

  it('draws nothing for an answer that is not an answer, and reads a list as nothing, not as a member', async () => {
    const bodies: unknown[] = [
      { status: 1, message: 'ok', data: [] },                       // what the stand-in server of the drawer tests answers to a request nobody claimed
      { status: 1, message: 'ok' },
      { status: 0, message: 'Employee not found' },
      { status: 1, message: 'Success', data: { employee_id: 7 } },
      { status: 1, message: 'Success', data: { employee_id: 8, member: MEMBER } },    // another person
      { status: 1, message: 'Success', data: { employee_id: 7, member: [] } },
    ]
    for (const body of bodies) {
      const t = await open('administrator', () => ok(body))
      assert.equal(pageText(t), '', JSON.stringify(body))
      assert.equal(t.k.all('[role="alert"]').length, 0)
      await cleanup()
    }
  })
})

describe('when the server fails', () => {
  it('draws one visible "Try again" for a server error and for a dropped connection, never the server\'s own words', async () => {
    const failures: Array<[string, Answerer]> = [
      ['500', () => refused(500, 'SQLSTATE[42S02]: Base table or view not found')],
      ['503', () => refused(503, 'The server is busy.')],
      ['dropped connection', () => ({ status: 0, body: null, dropped: true })],
    ]
    for (const [what, answer] of failures) {
      const t = await open('administrator', answer)
      const alert = t.k.one('[role="alert"]')

      assert.ok(alert, `${what}: a visible alert`)
      assert.equal(textOf(alert), 'The hiring team could not be loaded. Try again', what)
      assert.match(pageText(t), /^Hiring team The hiring team could not be loaded\. Try again$/, what)
      assert.ok(buttonNamed(t, 'Try again'), `${what}: and the button that reads again`)
      assert.doesNotMatch(pageText(t), /SQLSTATE|busy/, `${what}: the server's own words stay out`)
      assert.equal(t.k.all('dl').length, 0)
      await cleanup()
    }
  })

  it('really reads again when "Try again" is pressed, and then shows the answer', async () => {
    let failing = true
    const server: Answerer = (call) => {
      if (call.method !== 'GET' || !call.path.endsWith(PATH)) return null
      return failing ? refused(500, 'The server is busy.') : ok({ status: 1, message: 'Success', data: MEMBER_ANSWER })
    }
    const t = await open('administrator', server)
    assert.equal(reads(t).length, 1)
    assert.ok(buttonNamed(t, 'Try again'))

    failing = false
    await t.k.click(buttonNamed(t, 'Try again') as HTMLElement)
    await waitFor(t.k, () => pageText(t).includes('Role in hiring'), 'the member after the second read', 60)

    assert.equal(reads(t).length, 2, 'read again, once')
    assert.equal(t.k.all('[role="alert"]').length, 0, 'the alert is gone')
    assert.match(pageText(t), /Role in hiring Interviewer/)
  })

  it('stays with "Try again" when the second read fails too', async () => {
    const t = await open('administrator', () => refused(500, 'The server is busy.'))
    await t.k.click(buttonNamed(t, 'Try again') as HTMLElement)
    await t.k.tick(60)

    assert.equal(reads(t).length, 2)
    assert.ok(buttonNamed(t, 'Try again'))
    assert.equal(t.k.all('[role="alert"]').length, 1)
  })

  it('goes quiet when the second read says the person is not there (a 404 after a failure)', async () => {
    let first = true
    const t = await open('administrator', () => {
      if (first) { first = false; return refused(500, 'The server is busy.') }
      return refused(404, 'Employee not found')
    })
    await t.k.click(buttonNamed(t, 'Try again') as HTMLElement)
    await t.k.tick(60)

    assert.equal(pageText(t), '')
  })
})

describe('while the read is on its way', () => {
  it('shows one quiet line, and no heading yet, and then the answer', async () => {
    let release = () => {}
    const t = await mountPanel(panel({ employeeId: 7, firstName: 'Meera' }), {
      role: 'administrator',
      answer: answering(MEMBER_ANSWER),
      configure: (fake) => {
        fake.state.menu = TALENT_MENU
        release = fake.hold((call) => call.path.endsWith(PATH))
      },
    })
    await t.k.tick(40)

    assert.equal(pageText(t), 'Loading the hiring team')
    assert.ok(t.k.one('[role="status"]'))
    assert.equal(t.k.all('h3, dl, [role="alert"]').length, 0)

    release()
    await waitFor(t.k, () => pageText(t).includes('Role in hiring'), 'the answer', 60)
    assert.doesNotMatch(pageText(t), /Loading/)
  })
})

describe('who is asked, and how', () => {
  it('makes no request and draws nothing for any role but HR', async () => {
    for (const role of OTHER_ROLES) {
      const t = await open(role, answering(MEMBER_ANSWER))

      assert.equal(reads(t).length, 0, `${role}: the server would refuse, so it is not asked`)
      assert.equal(t.server.log.filter((call) => call.path.includes('hiring-team')).length, 0)
      assert.equal(pageText(t), '', `${role}: nothing is drawn`)
      await cleanup()
    }
  })

  it('asks once, for this person, with the credential in the Authorization header and nothing in the URL', async () => {
    const t = await open('hr_executive', answering(MEMBER_ANSWER))
    const [call] = reads(t)

    assert.equal(reads(t).length, 1)
    assert.equal(call.method, 'GET')
    assert.ok(call.path.endsWith(PATH))
    assert.equal(call.query.toString(), '', 'no token, no organisation and no person in a query string')
    assert.equal(call.headers.Authorization, 'Bearer test-token')
    assert.equal(call.body, undefined)
  })

  it('asks with a person given as text', async () => {
    const t = await open('administrator', answering(MEMBER_ANSWER), { employeeId: '7' })

    assert.equal(reads(t).length, 1)
    assert.match(pageText(t), /Role in hiring Interviewer/)
  })

  it('does not ask for a person that is not a number', async () => {
    for (const employeeId of ['', 'abc', 0, -3, 1.5]) {
      const t = await open('administrator', answering(MEMBER_ANSWER), { employeeId })

      assert.equal(t.server.log.filter((call) => call.path.includes('hiring-team')).length, 0, `employeeId ${JSON.stringify(employeeId)}`)
      assert.equal(pageText(t), '')
      await cleanup()
    }
  })
})

describe('when the person changes', () => {
  /** A panel with a button that moves it from person 7 to person 8. */
  const switcher = (): ComponentType => {
    const { EmployeeHiringTeam } = require(MODULE) as typeof import('../../components/domain/organization/edit-employee/profile/employee-hiring-team')
    const React = require('react') as typeof import('react')
    return function Switcher() {
      const [id, setId] = React.useState(7)
      return React.createElement('div', null,
        React.createElement('button', { type: 'button', onClick: () => setId(8) }, 'Next person'),
        React.createElement(EmployeeHiringTeam, { employeeId: id, firstName: 'Meera' }))
    }
  }

  const SECOND = { employee_id: 8, member: { ...MEMBER, id: 32, role: 'Recruiter', department: 'Commerce' } }

  const server = (second: () => ReturnType<Answerer>): Answerer => (call) => {
    if (call.method !== 'GET') return null
    if (call.path.endsWith('/employees-management/7/hiring-team')) return ok({ status: 1, message: 'Success', data: MEMBER_ANSWER })
    if (call.path.endsWith('/employees-management/8/hiring-team')) return second()
    return null
  }

  it('never shows the last person\'s team while the next person\'s is on its way, and then shows the next person\'s', async () => {
    let release = () => {}
    const t = await mountPanel(switcher, {
      role: 'administrator',
      answer: server(() => ok({ status: 1, message: 'Success', data: SECOND })),
      configure: (fake) => { fake.state.menu = TALENT_MENU; release = fake.hold((call) => call.path.endsWith('/employees-management/8/hiring-team')) },
    })
    await waitFor(t.k, () => pageText(t).includes('Interviewer'), 'the first person\'s team', 60)

    await t.k.click(buttonNamed(t, 'Next person') as HTMLElement)
    await t.k.tick(40)
    assert.equal(callsTo(t, 'GET', '/employees-management/8/hiring-team').length, 1, 'the next person was asked for')
    assert.doesNotMatch(pageText(t), /Interviewer|Science/, 'the last person\'s team is gone at once')
    assert.doesNotMatch(pageText(t), /Recruiter|Commerce/, 'and the next person\'s has not come yet')

    release()
    await waitFor(t.k, () => pageText(t).includes('Recruiter'), 'the next person\'s team', 60)
    assert.match(pageText(t), /Department \(on the team\) Commerce/)
    assert.doesNotMatch(pageText(t), /Interviewer/)
  })

  it('shows nothing for the next person when theirs is refused, and never the last person\'s', async () => {
    const t = await mountPanel(switcher, {
      role: 'administrator',
      answer: server(() => refused(404, 'Employee not found')),
      configure: (fake) => { fake.state.menu = TALENT_MENU },
    })
    await waitFor(t.k, () => pageText(t).includes('Interviewer'), 'the first person\'s team', 60)

    await t.k.click(buttonNamed(t, 'Next person') as HTMLElement)
    await t.k.tick(60)

    assert.equal(callsTo(t, 'GET', '/employees-management/8/hiring-team').length, 1)
    assert.equal(pageText(t), 'Next person', 'only the button of the test is left')
  })

  it('does not read again when only the first name changes (the drawer learns it after the first read), and uses the new name in the sentence', async () => {
    const cannot = { employee_id: 7, member: { ...MEMBER, system_role: { id: 21, name: 'HR Executive', key: 'hr_executive' }, can_open_recruitment: false } }
    const namer = (): ComponentType => {
      const { EmployeeHiringTeam } = require(MODULE) as typeof import('../../components/domain/organization/edit-employee/profile/employee-hiring-team')
      const React = require('react') as typeof import('react')
      return function Namer() {
        const [name, setName] = React.useState<string | null>(null)
        return React.createElement('div', null,
          React.createElement('button', { type: 'button', onClick: () => setName('Meera') }, 'Name arrives'),
          React.createElement(EmployeeHiringTeam, { employeeId: 7, firstName: name }))
      }
    }
    const t = await mountPanel(namer, { role: 'administrator', answer: answering(cannot), configure: (fake) => { fake.state.menu = TALENT_MENU } })
    await waitFor(t.k, () => pageText(t).includes('Role in hiring'), 'the answer', 60)
    assert.match(pageText(t), /This person's system role is HR Executive/)

    await t.k.click(buttonNamed(t, 'Name arrives') as HTMLElement)
    await t.k.tick(40)

    assert.match(pageText(t), /Meera's system role is HR Executive, which cannot open Recruitment\./)
    assert.equal(callsTo(t, 'GET', PATH).length, 1, 'still one read')
  })
})

describe('the code', () => {
  it('has no console call, no credential in the service\'s URL, and the call sits outside the hire terms\' slice of the service', () => {
    for (const file of PANEL_FILES) assert.doesNotMatch(codeOf(file), /\bconsole\./, file)

    const service = codeOf('services/organization/employee-directory.ts')
    const start = service.indexOf('hiringTeam:')
    const call = service.slice(start, service.indexOf('hireTerms:'))
    assert.ok(start > 0 && call.length > 0, 'the call is written before the hire terms\' one')
    assert.match(call, /apiClient\.get<[^>]*>\(`\/employees-management\/\$\{id\}\/hiring-team`\)/, 'a GET of this person\'s hiring team and nothing else')
    assert.doesNotMatch(call, /baseParams|token|params|sub_institute_id/, 'no token and no organisation in the URL')

    // the other panel's test slices the source from `hireTerms:` to `bulkCenter:` and forbids certain words there: this call must not be inside it
    const slice = service.slice(service.indexOf('hireTerms:'), service.indexOf('bulkCenter:'))
    assert.doesNotMatch(slice, /hiring-team|hiringTeam/)
  })

  it('asks for the Talent Administration address through the menu, as the drawer asks for the Document Library', () => {
    const source = codeOf(PANEL_FILES[0])

    assert.match(source, /resolveAccessLink\(TALENT_ADMINISTRATION_ACCESS_LINK\)/)
    assert.doesNotMatch(source, /['"`]\/module\/talent-management\/administration/, 'the address is the one constant, never typed in the panel')
  })

  it('follows the design rules of the product\'s screens', () => {
    assert.deepEqual(designBreaches(PANEL_FILES), [])
  })
})
