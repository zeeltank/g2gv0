import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { frameworkRights } from './framework-rights'
import { deleteFrameworkQuestion, rejectMappingChangeQuestion, removeRoleRequirementQuestion } from './framework-ask-first-copy'
import { ROLES } from '../../types/role'

/**
 * WHO IS DRAWN THE WRITE CONTROLS OF THE COMPETENCY FRAMEWORK SCREEN, AND WHAT EACH QUESTION SAYS (UI-3, 7 Dec 2026; owner decisions 3 and 6). Pure.
 * The rule is the one every neighbouring screen asks (`isHrAdmin`): administrator, HR Manager and HR Executive write; everybody else reads.
 */

describe('frameworkRights', () => {
  const writers = ['administrator', 'hr_manager', 'hr_executive']

  for (const { id } of ROLES) {
    const expected = writers.includes(id)
    it(`${id}: ${expected ? 'writes' : 'only reads'}`, () => {
      assert.equal(frameworkRights(id).write, expected)
    })
  }

  it('a person with no role, or an unknown one, only reads', () => {
    assert.equal(frameworkRights(null).write, false)
    assert.equal(frameworkRights(undefined).write, false)
    assert.equal(frameworkRights('intern').write, false)
  })
})

describe('the questions', () => {
  it('delete a framework names it and says what stays', () => {
    const q = deleteFrameworkQuestion('Analytics model')
    assert.equal(q.title, 'Delete the framework “Analytics model”?')
    assert.match(q.description, /cannot be brought back from this screen/)
    assert.match(q.description, /competencies filed under it are not deleted/)
    assert.equal(q.confirmLabel, 'Delete')
  })

  it('reject a mapping change names the role and says where it goes', () => {
    const q = rejectMappingChangeQuestion('Analyst')
    assert.equal(q.title, 'Reject the mapping change for “Analyst”?')
    assert.match(q.description, /Rejected list/)
    assert.equal(q.confirmLabel, 'Reject')
  })

  it('remove a requirement says when it is deleted: on save, or straight away for the last one', () => {
    const several = removeRoleRequirementQuestion('Data literacy', false)
    const last = removeRoleRequirementQuestion('Data literacy', true)
    assert.match(several.description, /deleted from the role when you save/)
    assert.match(last.description, /only requirement on this role, so it is deleted straight away/)
    assert.equal(several.confirmLabel, 'Remove')
  })
})
