import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay } from '../gantt/dates'
import { departmentsWord, everyoneFrom, initialForm, isDirty, parentNote, problems, toPayload } from '../../components/domain/support-projects/form-model'
import { options } from './fixtures'

/** The "New Support Project" form as data: what it needs, what it sends, the note about the main project's dates, and "Add everyone from ...". */

const filled = () => ({ ...initialForm({ managerId: '28' }), name: '  Roll-out for Organisation A ', organisationId: '14', organisationName: 'Acme Public School' })

describe('what the form needs', () => {
  it('needs a name, the customer organisation and a manager, and says each in words for the person', () => {
    assert.deepEqual(problems(initialForm()), {
      name: 'Give the project a name.',
      organisation: 'Choose the customer organisation this is for.',
      manager: 'Choose who is responsible for it.',
    })
    assert.deepEqual(problems(filled()), {})
  })

  it('does not take a name of spaces', () => {
    assert.equal(problems({ ...filled(), name: '    ' }).name, 'Give the project a name.')
  })

  it('refuses an end date before the start date, and a date that is not one, but accepts the same day and either end alone', () => {
    assert.equal(problems({ ...filled(), start: '2026-12-10', due: '2026-12-01' }).dates, 'The end date cannot be before the start date.')
    assert.equal(problems({ ...filled(), start: '2026-12-10', due: '2026-12-10' }).dates, undefined, 'a one-day project')
    assert.equal(problems({ ...filled(), start: '2026-12-10', due: '' }).dates, undefined)
    assert.equal(problems({ ...filled(), start: '', due: '2026-12-01' }).dates, undefined)
    assert.equal(problems({ ...filled(), start: '31/12/2026', due: '' }).dates, 'Enter a date as day, month and year.')
    assert.equal(problems({ ...filled(), start: '', due: '2026-02-30' }).dates, 'Enter a date as day, month and year.')
  })
})

describe('what the form sends', () => {
  it('sends only what the three required fields hold when nothing else was filled in: no empty strings, no empty lists', () => {
    assert.deepEqual(toPayload(filled()), { name: 'Roll-out for Organisation A', crm_organization_id: '14', manager_id: '28' })
  })

  it('sends everything that was filled in, the first department as the primary one, and the dates as they were typed', () => {
    const payload = toPayload({ ...filled(), parentId: '7', departmentIds: ['7', '8'], memberIds: ['31', '33'], start: '2026-12-01', due: '2027-03-31' })
    assert.deepEqual(payload, {
      name: 'Roll-out for Organisation A', crm_organization_id: '14', manager_id: '28', parent_project_id: '7',
      department_ids: ['7', '8'], primary_department_id: '7', member_ids: ['31', '33'], start_date: '2026-12-01', due_date: '2027-03-31',
    })
  })

  it('sends no department for a company that has none', () => {
    const payload = toPayload(filled())
    assert.ok(!('department_ids' in payload) && !('primary_department_id' in payload))
  })

  it('never sends the organisation\'s name: only the id', () => {
    assert.ok(!JSON.stringify(toPayload(filled())).includes('Acme Public School'))
  })
})

describe('the note under "Main project"', () => {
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

describe('"Add everyone from <department>"', () => {
  const users = options().users

  it('picks the people of the chosen department who are not on the team yet, in the server\'s order', () => {
    assert.deepEqual(everyoneFrom(['7'], users, []), ['28', '31', '33', '35'])
    assert.deepEqual(everyoneFrom(['7'], users, ['31']), ['28', '33', '35'], 'a person already on the team is not added twice')
    assert.deepEqual(everyoneFrom(['8'], users, []), ['40'])
  })

  it('takes the people of every chosen department, and none of a person who has no department', () => {
    assert.deepEqual(everyoneFrom(['7', '8'], users, []), ['28', '31', '33', '35', '40'])
    assert.ok(!everyoneFrom(['7', '8'], users, []).includes('44'), 'Meera Nair has no department and is never picked up by accident')
  })

  it('picks nobody when no department is chosen or everyone of it is already in', () => {
    assert.deepEqual(everyoneFrom([], users, []), [])
    assert.deepEqual(everyoneFrom(['7'], users, ['28', '31', '33', '35']), [])
    assert.deepEqual(everyoneFrom(['99'], users, []), [])
  })

  it('names the department in the link, or counts them when there are several', () => {
    const { departments } = options()
    assert.equal(departmentsWord(['7'], departments), 'Customer Support')
    assert.equal(departmentsWord(['7', '8'], departments), '2 departments')
    assert.equal(departmentsWord(['8'], departments), 'Customer Success')
  })
})

describe('when closing asks first', () => {
  it('is not dirty as it opened, even with the manager the screen offered', () => {
    const start = initialForm({ managerId: '28' })
    assert.equal(isDirty(start, start), false)
    assert.equal(isDirty({ ...start }, initialForm({ managerId: '28' })), false)
  })

  it('is dirty once anything was typed or chosen', () => {
    const start = initialForm({ managerId: '28' })
    assert.equal(isDirty({ ...start, name: 'a' }, start), true)
    assert.equal(isDirty({ ...start, organisationId: '14' }, start), true)
    assert.equal(isDirty({ ...start, managerId: '31' }, start), true)
    assert.equal(isDirty({ ...start, parentId: '7' }, start), true)
    assert.equal(isDirty({ ...start, departmentIds: ['7'] }, start), true)
    assert.equal(isDirty({ ...start, memberIds: ['31'] }, start), true)
    assert.equal(isDirty({ ...start, start: '2026-12-01' }, start), true)
    assert.equal(isDirty({ ...start, due: '2026-12-31' }, start), true)
    assert.equal(isDirty({ ...start, name: '   ' }, start), false, 'spaces are not a change')
  })

  it('does not count a main project the form was opened with as a change', () => {
    const start = initialForm({ managerId: '28', parentId: '7' })
    assert.equal(isDirty({ ...start }, start), false)
  })
})
