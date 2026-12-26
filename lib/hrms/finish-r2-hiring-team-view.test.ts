import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ADD_LINK, COULD_NOT_LOAD, DASH, failureOf, firstNameOf, HEADING, hiringTeamHref, hiringTeamView, LOADING, NOT_ON_THE_TEAM, OPEN_LINK, TRY_AGAIN,
} from '../../components/domain/organization/edit-employee/profile/employee-hiring-team-model'

/**
 * THE WORDS OF THE "HIRING TEAM" PANEL OF THE EMPLOYEE DRAWER (Talent round 2, 25 Dec 2026, track H-B2).
 *
 * `hiringTeamView` turns the answer of `GET /employees-management/{id}/hiring-team` into the lines the panel prints. Pinned here: each line is the server's own value (nothing is calculated); the
 * role is never a bare "Role" and says "(inactive role)" only when the server says the role is switched off; "None" is said only when the server says the person has no system role; the sentence
 * about Recruitment is said ONLY when the server says plainly that the system role cannot open it (null is "cannot be known": no sentence, never a "no"); a person who is not on the team is one
 * answer, and an answer that is not an answer (a list, no `member`, another person) gives null so the panel draws nothing. Everything invented: no real person.
 */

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

const answer = (member: unknown, id = 7) => ({ employee_id: id, member })

const linesOf = (member: Record<string, unknown>, first = 'Meera') => {
  const view = hiringTeamView(answer({ ...MEMBER, ...member }), 7, first)
  assert.ok(view && view.kind === 'member', 'a member')
  return view
}

const valueOf = (member: Record<string, unknown>, key: string) => linesOf(member).lines.find((line) => line.key === key)?.value

describe('the lines of the panel', () => {
  it('prints every line of a member, in the order a person reads them, under the labels the owner asked for', () => {
    const view = linesOf({})

    assert.deepEqual(view.lines.map((line) => [line.label, line.value]), [
      ['Role in hiring', 'Interviewer'],
      ['Status', 'Active'],
      ['Department (on the team)', 'Science'],
      ['Added on', '12 Mar 2026'],
      ['System role', 'Department Head'],
    ])
    assert.equal(view.recruitmentSentence, null, 'the system role can open Recruitment: nothing to say')
  })

  it('never has a bare "Role" label: "HR Manager" is also the name of a system role', () => {
    const labels = linesOf({ role: 'HR Manager', system_role: { id: 20, name: 'HR Manager', key: 'hr_manager' } }).lines.map((line) => line.label)

    assert.ok(!labels.includes('Role'))
    assert.deepEqual(labels.filter((label) => /role/i.test(label)), ['Role in hiring', 'System role'])
  })

  it('writes the date as the product writes a day, never through the time zone, and a time of day does not change it', () => {
    assert.equal(valueOf({ added_on: '2026-03-12' }, 'added_on'), '12 Mar 2026')
    assert.equal(valueOf({ added_on: '2026-12-01 23:59:59' }, 'added_on'), '1 Dec 2026')
    assert.equal(valueOf({ added_on: '2027-01-05T00:00:00Z' }, 'added_on'), '5 Jan 2027')
  })

  it('writes a dash where the department or the day is not there, and never prints an unreadable day', () => {
    for (const nothing of [null, undefined, '', '   ']) assert.equal(valueOf({ department: nothing }, 'department'), DASH, JSON.stringify(nothing))
    for (const nothing of [null, undefined, '', 'soon', '2026-13-40']) assert.equal(valueOf({ added_on: nothing }, 'added_on'), DASH, JSON.stringify(nothing))
  })

  it('says Active or Inactive as the row says, and a dash when it says neither', () => {
    assert.equal(valueOf({ active: true }, 'status'), 'Active')
    assert.equal(valueOf({ active: false }, 'status'), 'Inactive')
    for (const unknown of [null, undefined, 1, 0, 'true']) assert.equal(valueOf({ active: unknown }, 'status'), DASH, JSON.stringify(unknown))
  })
})

describe('the role', () => {
  it('says "(inactive role)" after the name only when the server says the role is switched off', () => {
    assert.equal(valueOf({ role_active: false }, 'role'), 'Interviewer (inactive role)')
    assert.equal(valueOf({ role_active: true }, 'role'), 'Interviewer')
    assert.equal(valueOf({ role_active: null }, 'role'), 'Interviewer', 'no stored role matches: unknown is not "inactive"')
    assert.equal(valueOf({ role_active: undefined }, 'role'), 'Interviewer')
  })

  it('prints the name the server gave, trimmed, and a dash when it gave none', () => {
    assert.equal(valueOf({ role: '  Recruiter ' }, 'role'), 'Recruiter')
    for (const nothing of [null, undefined, '', '  ', 5]) assert.equal(valueOf({ role: nothing }, 'role'), DASH, JSON.stringify(nothing))
    assert.equal(valueOf({ role: '', role_active: false }, 'role'), DASH, 'a dash is not given a suffix')
  })
})

describe('the system role', () => {
  it('prints the name of the role the person holds', () => {
    assert.equal(valueOf({ system_role: { id: 20, name: 'HR Manager', key: 'hr_manager' } }, 'system_role'), 'HR Manager')
    assert.equal(valueOf({ system_role: { id: 30, name: 'Campus Coordinator', key: null } }, 'system_role'), 'Campus Coordinator', 'a role made on the Roles & Permissions screen is a role too')
  })

  it('says None only when the server says the person has no system role, and a dash when it says nothing at all', () => {
    assert.equal(valueOf({ system_role: null }, 'system_role'), 'None')
    assert.equal(valueOf({ system_role: undefined }, 'system_role'), DASH, 'a missing key is not "None"')
    assert.equal(valueOf({ system_role: {} }, 'system_role'), DASH)
    assert.equal(valueOf({ system_role: { id: 3, name: '  ', key: null } }, 'system_role'), DASH)
  })
})

describe('the sentence about Recruitment', () => {
  const FALSE = { system_role: { id: 21, name: 'HR Executive', key: 'hr_executive' }, can_open_recruitment: false }

  it('is said, with the first name and the role, when the server says the role cannot open Recruitment', () => {
    assert.equal(linesOf(FALSE).recruitmentSentence, 'Meera\'s system role is HR Executive, which cannot open Recruitment.')

    const asha = hiringTeamView(answer({ ...MEMBER, ...FALSE }), 7, 'Asha')
    assert.ok(asha && asha.kind === 'member')
    assert.equal(asha.recruitmentSentence, 'Asha\'s system role is HR Executive, which cannot open Recruitment.')
  })

  it('speaks of "This person" when no first name is known', () => {
    const view = hiringTeamView(answer({ ...MEMBER, ...FALSE }), 7)
    assert.ok(view && view.kind === 'member')
    assert.equal(view.recruitmentSentence, 'This person\'s system role is HR Executive, which cannot open Recruitment.')
  })

  it('is never said for true, for null (cannot be known) or for a missing value', () => {
    for (const value of [true, null, undefined, 'false', 0, 'no']) {
      assert.equal(linesOf({ ...FALSE, can_open_recruitment: value }).recruitmentSentence, null, JSON.stringify(value) ?? 'undefined')
    }
  })

  it('has nothing to name when the person has no system role, so it says nothing', () => {
    assert.equal(linesOf({ system_role: null, can_open_recruitment: false }).recruitmentSentence, null)
    assert.equal(linesOf({ system_role: { id: 3, name: '', key: null }, can_open_recruitment: false }).recruitmentSentence, null)
  })
})

describe('a person who is not on the team, and answers that are not answers', () => {
  it('is one answer: not a member', () => {
    assert.deepEqual(hiringTeamView(answer(null), 7), { kind: 'none' })
  })

  it('gives null for anything that is not the answer of this question about this person', () => {
    const bad: unknown[] = [
      null, undefined, [], 'text', 5, true, {},
      { employee_id: 7 },                               // no `member` at all: not the same as "not a member"
      { member: null },                                 // no person named
      { employee_id: 8, member: null },                 // another person
      { employee_id: 8, member: MEMBER },
      { employee_id: 7, member: [] },                   // what an unclaimed request answers ({ status: 1, data: [] }) puts a list here
      { employee_id: 7, member: 'Recruiter' },
      { employee_id: 7, member: 5 },
    ]
    for (const body of bad) assert.equal(hiringTeamView(body, 7, 'Meera'), null, JSON.stringify(body) ?? String(body))
  })

  it('takes the person as a number or as the same number in text', () => {
    assert.deepEqual(hiringTeamView({ employee_id: '7', member: null }, 7), { kind: 'none' })
  })
})

describe('the first name', () => {
  it('is the one the drawer holds, else the first word of the full name, else nothing', () => {
    assert.equal(firstNameOf('Meera', 'Meera Shah'), 'Meera')
    assert.equal(firstNameOf('  Mary Ann ', 'Mary Ann Shah'), 'Mary Ann')
    assert.equal(firstNameOf(null, 'Meera Shah'), 'Meera')
    assert.equal(firstNameOf('', '  Meera   Shah '), 'Meera')
    assert.equal(firstNameOf(undefined, undefined), '')
    assert.equal(firstNameOf(null, ''), '')
  })
})

describe('what a failed read means', () => {
  it('is worth a "Try again" for a server error, a dropped connection and a body that was not an answer', () => {
    for (const status of [500, 502, 503, 504, 599]) assert.equal(failureOf({ status }), 'retry', String(status))
    assert.equal(failureOf({ status: 0 }), 'retry')
    assert.equal(failureOf(new TypeError('Failed to fetch')), 'retry', 'a dropped connection carries no status')
    assert.equal(failureOf(new SyntaxError('Unexpected token < in JSON')), 'retry')
    for (const odd of [null, undefined, 'boom', 42, {}]) assert.equal(failureOf(odd), 'retry', JSON.stringify(odd) ?? 'undefined')
  })

  it('says nothing for a refusal, a person or route not found, and every other 4xx', () => {
    for (const status of [400, 401, 403, 404, 405, 409, 419, 422, 429]) assert.equal(failureOf({ status }), 'hidden', String(status))
  })
})

describe('the way into Talent > Administration', () => {
  const LINK = '/module/talent-management/administration'

  it('is the Hiring team tab of that screen, and only when the menu resolved the screen to itself', () => {
    assert.equal(hiringTeamHref(LINK, LINK), `${LINK}?tab=hiring-team`)
    assert.equal(hiringTeamHref('/dashboard', LINK), null, 'a person who cannot open the screen is sent to the dashboard by the menu: no link')
    assert.equal(hiringTeamHref('', LINK), null)
    assert.equal(hiringTeamHref('/module/talent-management/administration/', LINK), null)
  })
})

describe('the words of the panel', () => {
  it('are plain English with no exclamation mark and no three dots', () => {
    assert.deepEqual([HEADING, NOT_ON_THE_TEAM, ADD_LINK, OPEN_LINK, COULD_NOT_LOAD, TRY_AGAIN, LOADING], [
      'Hiring team', 'Not on the hiring team.', 'Add to the hiring team', 'Open hiring team', 'The hiring team could not be loaded.', 'Try again', 'Loading the hiring team',
    ])
    for (const words of [HEADING, NOT_ON_THE_TEAM, ADD_LINK, OPEN_LINK, COULD_NOT_LOAD, TRY_AGAIN, LOADING]) assert.doesNotMatch(words, /!|\.\.\./)
  })
})
