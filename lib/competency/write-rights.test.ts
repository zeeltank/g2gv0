import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ALL_ROLES, type Role } from '../../types/role'
import { certificationRights, planWorkspaceRights } from './write-rights'

/**
 * WHO IS SHOWN A WRITE BUTTON on Plans and Paths and on the certification register (UI-1, 7 Dec 2026; owner decision 3: hide what the server would refuse).
 *
 * The server is the authority and stays so; these lists are its own gates, written out role by role (routes/api.php and App\Support\SubjectAuthority, read 7 Dec 2026):
 *   plans, plan actions, learning assignments   subject:people_managers   administrator, hr_manager, hr_executive, reporting_manager, department_head
 *   credentials and their documents             subject:record_owners     administrator, hr_manager, hr_executive
 *   career paths, certification requirements    the matrix lock (capgate); the front end can only tell the HR-and-administrator roles, as every other screen does (isHrAdmin)
 * An unknown role gets nothing: the safe default is no button.
 */
const PEOPLE_MANAGERS: Role[] = ['administrator', 'hr_manager', 'hr_executive', 'reporting_manager', 'department_head']
const RECORD_OWNERS: Role[] = ['administrator', 'hr_manager', 'hr_executive']

describe('the plan workspace', () => {
  it('lets the people managers write plans, actions and learning, and nobody else', () => {
    for (const role of ALL_ROLES) {
      const rights = planWorkspaceRights(role)
      const expected = PEOPLE_MANAGERS.includes(role)
      assert.equal(rights.managePlans, expected, `${role}: plans`)
      assert.equal(rights.assignLearning, expected, `${role}: learning`)
    }
  })

  it('lets only the HR and administrator roles write career paths', () => {
    for (const role of ALL_ROLES) {
      assert.equal(planWorkspaceRights(role).manageCareerPaths, RECORD_OWNERS.includes(role), role)
    }
  })

  it('gives a missing or unknown role nothing', () => {
    for (const role of [null, undefined, 'visitor' as Role]) {
      assert.deepEqual(planWorkspaceRights(role), { managePlans: false, assignLearning: false, manageCareerPaths: false })
    }
  })
})

describe('the certification register', () => {
  it('lets only the record owners write: an executive, an auditor and a manager read it and change nothing', () => {
    for (const role of ALL_ROLES) {
      assert.equal(certificationRights(role).write, RECORD_OWNERS.includes(role), role)
    }
  })

  it('gives a missing or unknown role nothing', () => {
    for (const role of [null, undefined, 'visitor' as Role]) assert.deepEqual(certificationRights(role), { write: false })
  })
})
