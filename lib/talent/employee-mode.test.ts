import assert from 'node:assert/strict'
import test from 'node:test'
import { isTalentEmployeeMode } from './employee-mode'

test('only the ordinary employee role gets the "my own" Talent screens', () => {
  assert.equal(isTalentEmployeeMode('employee'), true)
  for (const role of ['administrator', 'hr_manager', 'hr_executive', 'recruiter', 'reporting_manager', 'department_head', 'executive', 'auditor'] as const) {
    assert.equal(isTalentEmployeeMode(role), false, role)
  }
})

test('a missing role never switches a management screen to the employee view', () => {
  assert.equal(isTalentEmployeeMode(null), false)
  assert.equal(isTalentEmployeeMode(undefined), false)
})
