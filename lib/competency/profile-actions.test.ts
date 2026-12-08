import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { ROLES, type Role } from '@/types/role'
import { profileActionRights } from './profile-actions'

/**
 * QF10 - which write buttons the Employee Profile screen shows a viewer. Each row below is a role and the four buttons the SERVER lets that role use (read in routes/api.php,
 * App\Support\SubjectAuthority and App\Support\RoleKey::ALIASES on 5 Dec 2026). A button the server refuses is a button that must not be there: an Employee used to see an
 * "Actions" menu whose four items all answered "no permission".
 */
//                           assignPlan   addCredential   addEvidence   editNotes
const SERVER_ALLOWS: Record<Role, [boolean, boolean, boolean, boolean]> = {
  administrator:     [true,  true,  true,  true],
  hr_manager:        [true,  true,  true,  true],
  hr_executive:      [true,  true,  true,  true],
  reporting_manager: [true,  false, true,  true],
  department_head:   [true,  false, false, false],   // subject:people_managers yes; profile:admin,hr,manager no (RoleKey 'manager' = hr_manager + reporting_manager)
  employee:          [false, false, false, false],
  executive:         [false, false, false, false],
  auditor:           [false, false, false, false],
  recruiter:         [false, false, false, false],
}

describe('profileActionRights - one row per role', () => {
  for (const [role, [assignPlan, addCredential, addEvidence, editNotes]] of Object.entries(SERVER_ALLOWS) as Array<[Role, [boolean, boolean, boolean, boolean]]>) {
    it(`${role}`, () => {
      const r = profileActionRights(role)
      assert.deepEqual([r.assignPlan, r.addCredential, r.addEvidence, r.editNotes], [assignPlan, addCredential, addEvidence, editNotes])
    })
  }

  it('every role the platform defines has a decision here (a new role cannot slip in unnoticed)', () => {
    assert.deepEqual(Object.keys(SERVER_ALLOWS).sort(), ROLES.map((r) => r.id).sort())
  })

  it('nobody signed in (no role) gets nothing', () => {
    for (const none of [null, undefined]) {
      const r = profileActionRights(none)
      assert.deepEqual([r.assignPlan, r.addCredential, r.addEvidence, r.editNotes, r.anyQuickAction], [false, false, false, false, false])
    }
  })
})

describe('profileActionRights - the sidebar card', () => {
  it('is for anyone who can do at least one of its two actions (assign a plan, add a credential)', () => {
    assert.equal(profileActionRights('administrator').anyQuickAction, true)
    assert.equal(profileActionRights('reporting_manager').anyQuickAction, true, 'a manager can assign a plan')
    assert.equal(profileActionRights('department_head').anyQuickAction, true, 'a department head can assign a plan')
  })

  it('is not drawn at all for an employee, an executive, an auditor or a recruiter', () => {
    for (const role of ['employee', 'executive', 'auditor', 'recruiter'] as Role[]) assert.equal(profileActionRights(role).anyQuickAction, false, role)
  })
})

describe('the Employee Profile screen no longer offers the two actions that never worked', () => {
  const screen = readFileSync(new URL('../../components/domain/competency/cm-employee-profiles.tsx', import.meta.url), 'utf8')

  it('"Request Assessment" is gone: it made a row nothing can finish, and the person\'s own home page then showed it as open for ever', () => {
    assert.ok(!/requestReassessment|Request Re-assessment|Request Assessment/.test(screen))
  })

  it('"Add Competency" is gone: it wrote the old skill matrix, which no gap, dashboard or My Capability reads', () => {
    assert.ok(!/addSkill|loadAvailableSkills|Add Competency/.test(screen))
  })

  it('the header "Actions" menu is gone (its four items were copies of buttons on the same screen)', () => {
    assert.ok(!/Actions\s*<ChevronDown/.test(screen))
  })
})
