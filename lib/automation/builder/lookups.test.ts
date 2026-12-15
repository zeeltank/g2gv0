import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { coursesAsChoices, filterChoices, filterPeople, lookupsFromReference, nameOf, personLabel } from './lookups'

/** Hand-written expectations: the lists the pickers draw, in the shapes the existing services answer with. */

const REFERENCE = {
  departments: [{ id: 3, name: 'Finance' }, { id: 1, name: 'Admissions' }, { id: 2, name: '  ' }, { id: 4, name: null }],
  user_profiles: [{ id: 9, name: 'HR Manager' }, { id: 8, name: 'Employee' }],
  managers: [
    { id: 12, first_name: 'Meera', last_name: 'Shah', employee_no: 'E-102' },
    { id: 11, first_name: 'Asha', last_name: 'Rao', employee_no: null },
    { id: 13, first_name: null, last_name: null, employee_no: 'E-300' },
    { id: 14, first_name: '  Dev', last_name: 'Patel  ', employee_no: '  ' },
  ],
}

describe('lookupsFromReference', () => {
  it('lists departments and roles by name and leaves out rows with no name', () => {
    const lookups = lookupsFromReference(REFERENCE)
    assert.deepEqual(lookups.departments, [{ id: 1, name: 'Admissions' }, { id: 3, name: 'Finance' }])
    assert.deepEqual(lookups.profiles, [{ id: 8, name: 'Employee' }, { id: 9, name: 'HR Manager' }])
  })

  it('lists people by name, joins the two names tidily, and leaves out someone with no name at all', () => {
    assert.deepEqual(lookupsFromReference(REFERENCE).people, [
      { id: 11, name: 'Asha Rao', no: null },
      { id: 14, name: 'Dev Patel', no: null },
      { id: 12, name: 'Meera Shah', no: 'E-102' },
    ])
  })

  it('gives empty lists for an answer with nothing in it', () => {
    assert.deepEqual(lookupsFromReference(null), { people: [], departments: [], profiles: [] })
    assert.deepEqual(lookupsFromReference({}), { people: [], departments: [], profiles: [] })
  })
})

describe('names', () => {
  it('writes a person with their number when there is one', () => {
    assert.equal(personLabel({ id: 1, name: 'Meera Shah', no: 'E-102' }), 'Meera Shah (E-102)')
    assert.equal(personLabel({ id: 2, name: 'Asha Rao', no: null }), 'Asha Rao')
  })

  it('finds the name for a number, or says there is none', () => {
    const list = [{ id: 1, name: 'Finance' }]
    assert.equal(nameOf(list, 1), 'Finance')
    assert.equal(nameOf(list, 2), null)
    assert.equal(nameOf(list, null), null)
  })
})

describe('filterPeople', () => {
  const people = lookupsFromReference(REFERENCE).people

  it('matches part of a name or of the number, whatever the case', () => {
    assert.deepEqual(filterPeople(people, 'RAO').items.map((p) => p.id), [11])
    assert.deepEqual(filterPeople(people, 'e-10').items.map((p) => p.id), [12])
    assert.deepEqual(filterPeople(people, ' a ').items.map((p) => p.id), [11, 14, 12])
  })

  it('returns the first few and the whole count, so the picker can say there are more', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, name: `Person ${String(i).padStart(3, '0')}`, no: null }))
    const result = filterPeople(many, '', 50)
    assert.equal(result.items.length, 50)
    assert.equal(result.total, 120)
    assert.equal(filterPeople(many, '07', 50).total, 12)
  })

  it('returns nothing for a word nobody matches', () => {
    assert.deepEqual(filterPeople(people, 'zzz'), { items: [], total: 0 })
  })
})

describe('filterChoices and courses', () => {
  it('filters a list of departments by a word of the name', () => {
    assert.deepEqual(filterChoices([{ id: 1, name: 'Admissions' }, { id: 3, name: 'Finance' }], 'fin').items, [{ id: 3, name: 'Finance' }])
  })

  it('reads a page of the catalogue as choices, naming a course with no name by its number', () => {
    assert.deepEqual(coursesAsChoices([{ id: 5, display_name: ' Safety basics ' }, { id: 6, display_name: null }, { id: 7, display_name: '  ' }]), [
      { id: 5, name: 'Safety basics' }, { id: 6, name: 'Course 6' }, { id: 7, name: 'Course 7' },
    ])
    assert.deepEqual(coursesAsChoices(null), [])
  })
})
