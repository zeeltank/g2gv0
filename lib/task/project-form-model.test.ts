import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay } from '../gantt/dates'
import {
  basicsProblem, customerOf, datesProblem, implementationFields, implementationFor, isImplementation, isPrimaryDepartment, NO_IMPLEMENTATION, parentNote, parentOf, submitProblem,
  type ImplementationState,
} from '../../components/domain/task/project-form-model'
import { projectRecord } from './project-links-fixtures'

/**
 * The "Customer implementation" part of the project form as data: what the switch starts with, what a customer implementation needs (a name, a customer and a manager) against what an ordinary
 * project needs (a name, a summary, a manager and both dates), what the request carries, and the note about the main project's dates.
 */

const on = (over: Partial<ImplementationState> = {}): ImplementationState => ({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '', parentName: '', ...over })
const off = (): ImplementationState => ({ ...NO_IMPLEMENTATION })
const form = (over: Partial<{ name: string; description: string; manager_id: string; start_date: string; due_date: string }> = {}) =>
  ({ name: 'Roll-out for Organisation A', description: 'Set-up work', manager_id: '28', start_date: '2026-12-01', due_date: '2027-03-31', ...over })

describe('what the form starts with', () => {
  it('is off for a new project, and on with the main project already chosen when it was started from that project\'s page', () => {
    assert.deepEqual(implementationFor(null), { on: false, customerId: '', customerName: '', parentId: '', parentName: '' })
    assert.deepEqual(implementationFor(null, { parentId: '7', parentName: 'G2G' }), { on: true, customerId: '', customerName: '', parentId: '7', parentName: 'G2G' })
  })

  it('is on, with its customer and main project chosen, for a customer implementation being edited', () => {
    assert.deepEqual(implementationFor(projectRecord()), { on: true, customerId: '14', customerName: 'Organisation A', parentId: '7', parentName: 'G2G' })
  })

  it('is off for an ordinary project being edited, even when it has a customer: its kind never changes', () => {
    assert.deepEqual(implementationFor(projectRecord({ project_kind: 'STANDARD' })), off())
    assert.deepEqual(implementationFor(projectRecord({ project_kind: undefined })), off(), 'a back end that does not send the kind')
  })

  it('names a main project from its id alone, as a back end that sends only the id would', () => {
    const state = implementationFor(projectRecord({ parent: null, parent_project_id: '7' }))
    assert.equal(state.parentId, '7')
    assert.equal(state.parentName, '')
  })
})

describe('what a project has', () => {
  it('has the customer the merged API sends, or the CRM link every project has had since October, or none', () => {
    assert.deepEqual(customerOf(projectRecord()), { id: '14', name: 'Organisation A' })
    assert.deepEqual(customerOf(projectRecord({ customer: undefined, crm_organization_id: '15', crm_organization_name: 'Organisation B' })), { id: '15', name: 'Organisation B' })
    assert.deepEqual(customerOf(projectRecord({ customer: undefined, crm_organization_id: '15', crm_organization_name: null, client_name: 'Acme' })), { id: '15', name: 'Acme' })
    assert.equal(customerOf(projectRecord({ customer: null, crm_organization_id: null })), null)
  })

  it('has the main project it is part of, when it has one', () => {
    assert.deepEqual(parentOf(projectRecord()), { id: '7', name: 'G2G' })
    assert.equal(parentOf(projectRecord({ parent: null, parent_project_id: null })), null)
    assert.equal(parentOf(projectRecord({ parent: undefined, parent_project_id: undefined })), null)
  })

  it('is a customer implementation when the stored kind says so, and an ordinary project otherwise', () => {
    assert.equal(isImplementation(projectRecord()), true)
    assert.equal(isImplementation(projectRecord({ project_kind: 'STANDARD' })), false)
    assert.equal(isImplementation(projectRecord({ project_kind: undefined })), false)
  })

  it('reads the primary department under either spelling', () => {
    assert.equal(isPrimaryDepartment({ is_primary: true }), true)
    assert.equal(isPrimaryDepartment({ primary: true }), true)
    assert.equal(isPrimaryDepartment({ is_primary: false, primary: false }), false)
    assert.equal(isPrimaryDepartment({}), false)
  })
})

describe('what the form needs', () => {
  it('needs, for an ordinary project, a name, a summary, a manager and both dates, in the words the form has always used', () => {
    assert.equal(basicsProblem(form({ name: '  ' }), off()), 'Project name and executive summary are required.')
    assert.equal(basicsProblem(form({ description: ' ' }), off()), 'Project name and executive summary are required.')
    assert.equal(basicsProblem(form(), off()), null)
    assert.equal(datesProblem(form({ start_date: '' }), off()), 'Start date and target end date are required.')
    assert.equal(datesProblem(form({ due_date: '' }), off()), 'Start date and target end date are required.')
    assert.equal(submitProblem(form({ manager_id: '' }), off()), 'Name, description, project manager, start date, and due date are required.')
    assert.equal(submitProblem(form(), off()), null)
  })

  it('needs, for a customer implementation, a name, a customer and a manager, and nothing else', () => {
    const bare = form({ description: '', start_date: '', due_date: '' })
    assert.equal(basicsProblem(bare, on()), null, 'no summary needed')
    assert.equal(datesProblem(bare, on()), null, 'no dates needed')
    assert.equal(submitProblem(bare, on()), null)
    assert.equal(basicsProblem(bare, on({ customerId: '', customerName: '' })), 'Choose the customer organisation this is for.')
    assert.equal(basicsProblem({ ...bare, name: '   ' }, on()), 'Give the project a name.')
    assert.equal(submitProblem({ ...bare, manager_id: '' }, on()), 'Name, customer and project manager are required.')
    assert.equal(submitProblem(bare, on({ customerId: '' })), 'Name, customer and project manager are required.')
  })

  it('refuses an end date before the start date, in both kinds, but accepts the same day and either end alone for a customer implementation', () => {
    assert.equal(datesProblem(form({ start_date: '2026-12-10', due_date: '2026-12-01' }), off()), 'Target end date cannot be earlier than the start date.')
    assert.equal(datesProblem(form({ start_date: '2026-12-10', due_date: '2026-12-01' }), on()), 'Target end date cannot be earlier than the start date.')
    assert.equal(datesProblem(form({ start_date: '2026-12-10', due_date: '2026-12-10' }), on()), null, 'a one-day project')
    assert.equal(datesProblem(form({ start_date: '2026-12-10', due_date: '' }), on()), null)
    assert.equal(datesProblem(form({ start_date: '', due_date: '2026-12-01' }), on()), null)
    assert.equal(submitProblem(form({ start_date: '2026-12-10', due_date: '2026-12-01' }), on()), 'Target end date cannot be earlier than the start date.')
  })
})

describe('what the switch adds to the request', () => {
  it('adds nothing for an ordinary project, so saving it can never clear the customer or the main project it already has', () => {
    assert.deepEqual(implementationFields(off(), false), {})
    assert.deepEqual(implementationFields(off(), true), {})
    assert.ok(!('crm_organization_id' in implementationFields({ ...off(), customerId: '14' }, true)))
  })

  it('says what a NEW customer implementation is, names its customer, and names its main project only when one is chosen', () => {
    assert.deepEqual(implementationFields(on(), false), { project_kind: 'SUPPORT', crm_organization_id: '14' })
    assert.deepEqual(implementationFields(on({ parentId: '7', parentName: 'G2G' }), false), { project_kind: 'SUPPORT', crm_organization_id: '14', parent_project_id: '7' })
  })

  it('never sends the kind on an edit (the stored kind never changes), sends the customer, and sends null for a main project that was taken off', () => {
    assert.deepEqual(implementationFields(on({ parentId: '7' }), true), { crm_organization_id: '14', parent_project_id: '7' })
    assert.deepEqual(implementationFields(on({ parentId: '' }), true), { crm_organization_id: '14', parent_project_id: null })
    assert.ok(!('project_kind' in implementationFields(on(), true)))
  })

  it('never sends a name: only ids', () => {
    assert.ok(!JSON.stringify(implementationFields(on({ parentId: '7', parentName: 'G2G' }), false)).includes('Organisation A'))
    assert.ok(!JSON.stringify(implementationFields(on({ parentId: '7', parentName: 'G2G' }), false)).includes('G2G'))
  })
})

describe('the note under "Part of"', () => {
  const today = parseDay('2026-12-16')!
  const g2g = { name: 'G2G', due: '2026-09-05' }

  it('says the main project ended, when its window is already over (the real G2G window ended on 5 Sep 2026)', () => {
    assert.equal(parentNote(g2g, '2026-12-01', '2027-03-31', today), 'G2G ended on 5 Sep 2026. This project may run past it.')
  })

  it('says the main project ends, when it has not ended yet but this project runs past it', () => {
    assert.equal(parentNote({ name: 'K-12', due: '2027-01-31' }, '', '2027-06-30', today), 'K-12 ends on 31 Jan 2027. This project may run past it.')
  })

  it('says nothing when this project ends on or before the main project, or when there is nothing to compare', () => {
    assert.equal(parentNote({ name: 'K-12', due: '2027-06-30' }, '', '2027-06-30', today), null, 'the same day is inside it')
    assert.equal(parentNote({ name: 'K-12', due: '2027-06-30' }, '', '2027-01-15', today), null)
    assert.equal(parentNote({ name: 'K-12', due: null }, '', '2027-01-15', today), null, 'a main project with no end date')
    assert.equal(parentNote(null, '', '2027-01-15', today), null, 'no main project chosen')
    assert.equal(parentNote(undefined, '', '', today), null)
  })

  it('compares with the start date when there is no end date, and with today when there are no dates at all', () => {
    assert.equal(parentNote(g2g, '2026-12-01', '', today), 'G2G ended on 5 Sep 2026. This project may run past it.')
    assert.equal(parentNote(g2g, '', '', today), 'G2G ended on 5 Sep 2026. This project may run past it.', 'a project that starts now is past a window that ended in September')
    assert.equal(parentNote({ name: 'K-12', due: '2027-06-30' }, '', '', today), null)
  })

  it('never says a note for a main project\'s end that is not a date', () => {
    assert.equal(parentNote({ name: 'G2G', due: '0000-00-00' }, '', '2027-03-31', today), null)
  })
})
