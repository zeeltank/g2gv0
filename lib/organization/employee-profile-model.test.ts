import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildEmployee, statusCode, type DirectoryRecord } from '../../components/domain/organization/edit-employee/profile/employee-model'
import { listsOf, roleLinks } from '../../components/domain/organization/edit-employee/profile/lists-model'
import {
  changedKeys, effectiveCountry, FIELD_KEYS, firstSectionWith, formOf, genderCode, payloadOf, pinProblem, problemsOf, sectionOfPlace, SECTION_OF_FIELD, SECTIONS,
  type ProfileForm,
} from '../../components/domain/organization/edit-employee/profile/profile-model'
import { LISTS, PERSON, ROLE_LINKS, ROW } from './employee-drawer-kit'
import { EXPERIENCE_MESSAGE } from './employee-record-fields'

/**
 * The Profile form as plain data: what it holds when the record is loaded, which fields a person changed, what a save sends, and what is wrong with what they changed.
 * Also the two builders under it: the employee the drawer works with, and the lists its pickers are drawn from.
 */

const TODAY = '2026-12-23'
const loaded = (): ProfileForm => formOf(PERSON)
const edited = (over: Partial<ProfileForm>): ProfileForm => ({ ...loaded(), ...over })

describe('what the form holds when the record is loaded', () => {
  it('reads each field from the record, and invents none', () => {
    const form = loaded()
    assert.equal(form.first_name, 'Meera')
    assert.equal(form.last_name, 'Shah')
    assert.equal(form.mobile, '9876543210')
    assert.equal(form.gender, 'F')
    assert.equal(form.birthdate, '1990-04-12')
    assert.equal(form.joined_date, '2024-06-03')
    assert.equal(form.total_experience, '6.5')
    assert.equal(form.country_code, 'IN')
    assert.equal(form.status, '1')
    assert.equal(form.allocated_standards, '', 'no job role is recorded, so none is chosen for them')
    assert.equal(form.reporting_manager_id, '')
  })

  it('leaves a gender and a country empty when none is recorded, instead of choosing one', () => {
    const form = formOf({ ...PERSON, gender: null, country_code: null })
    assert.equal(form.gender, '')
    assert.equal(form.country_code, '')
  })

  it('takes the name from the full name when the parts were not read', () => {
    const form = formOf({ ...ROW, full_name: 'Meera Anne Shah' })
    assert.equal(form.first_name, 'Meera')
    assert.equal(form.last_name, 'Anne Shah')
  })

  it('reads M, F and O from the words a record may hold', () => {
    assert.equal(genderCode('Male'), 'M')
    assert.equal(genderCode('f'), 'F')
    assert.equal(genderCode(' other '), 'O')
    assert.equal(genderCode('x'), '')
    assert.equal(genderCode(null), '')
  })

  it('turns the word the directory shows for a status into the code the server stores', () => {
    assert.equal(statusCode('Active'), '1')
    assert.equal(statusCode('Inactive'), '0')
    assert.equal(statusCode(0), '0')
    assert.equal(statusCode(1), '1')
    assert.equal(statusCode(undefined), '1')
  })

  it('takes the first job role of a comma list', () => {
    assert.equal(formOf({ ...PERSON, allocated_standards: '5,6' }).allocated_standards, '5')
    assert.equal(formOf({ ...PERSON, allocated_standards: '0' }).allocated_standards, '')
  })
})

describe('what a save sends', () => {
  it('sends nothing when nothing was changed', () => {
    assert.deepEqual(changedKeys(loaded(), loaded()), [])
    assert.deepEqual(payloadOf(loaded(), loaded()), {})
  })

  it('sends only the mobile number when only the mobile number was changed', () => {
    const form = edited({ mobile: '9123456789' })
    assert.deepEqual(changedKeys(loaded(), form), ['mobile'])
    assert.deepEqual(payloadOf(loaded(), form), { mobile: '9123456789' })
  })

  it('does not count a space at either end as a change, and sends the words without them', () => {
    assert.deepEqual(changedKeys(loaded(), edited({ first_name: ' Meera ' })), [])
    assert.deepEqual(payloadOf(loaded(), edited({ city: '  Surat City ' })), { city: 'Surat City' })
  })

  it('sends a country as two capital letters', () => {
    assert.deepEqual(payloadOf(edited({ country_code: '' }), edited({ country_code: 'gb' })), { country_code: 'GB' })
  })

  it('sends a field that was emptied as empty, which is a change somebody made on purpose, and nothing for one that was empty already', () => {
    assert.deepEqual(payloadOf(loaded(), edited({ middle_name: '', address_2: '' })), {})
    assert.deepEqual(payloadOf(loaded(), edited({ address: '' })), { address: '' })
  })

  it('has a field for each of the 24 things the Profile saves, and a part of the rail for each', () => {
    assert.equal(FIELD_KEYS.length, 25)
    for (const key of FIELD_KEYS) assert.ok(SECTION_OF_FIELD[key], `${key} has a part`)
  })
})

describe('what is wrong with what was changed', () => {
  const problems = (over: Partial<ProfileForm>, roles = ROLE_LINKS) => problemsOf(loaded(), edited(over), roles, TODAY)

  it('says nothing about a field nobody touched, however odd the stored value is', () => {
    const base = formOf({ ...PERSON, mobile: 'call after nine', email: 'not an address', pincode: '12' })
    assert.deepEqual(problemsOf(base, { ...base, middle_name: 'Anne' }, ROLE_LINKS, TODAY), {})
  })

  it('asks for the names and an email address that is one', () => {
    assert.equal(problems({ first_name: ' ' }).first_name, 'Enter a first name.')
    assert.equal(problems({ last_name: '' }).last_name, 'Enter a last name.')
    assert.equal(problems({ email: '' }).email, 'Enter an email address.')
    assert.equal(problems({ email: 'meera' }).email, 'Enter a valid email address.')
    assert.equal(problems({ first_name: 'A'.repeat(101) }).first_name, 'Names can be up to 100 characters.')
    assert.equal(problems({ name_suffix: 'x'.repeat(21) }).name_suffix, 'A suffix can be up to 20 characters.')
    assert.deepEqual(problems({ first_name: 'Meena', email: 'meena@example.test', name_suffix: 'Jr.' }), {})
  })

  it('wants a date of birth before today', () => {
    assert.equal(problems({ birthdate: '2026-12-23' }).birthdate, 'Date of birth must be before today.')
    assert.equal(problems({ birthdate: '2030-01-01' }).birthdate, 'Date of birth must be before today.')
    assert.equal(problems({ birthdate: '2026-12-22' }).birthdate, undefined)
    assert.equal(problems({ birthdate: '' }).birthdate, undefined, 'clearing it is allowed')
  })

  it('wants experience as a number of years', () => {
    assert.equal(problems({ total_experience: '5 years' }).total_experience, EXPERIENCE_MESSAGE)
    assert.equal(problems({ total_experience: '2.5' }).total_experience, undefined)
    assert.equal(problems({ total_experience: '' }).total_experience, undefined)
  })

  it('checks a PIN code against the country: six digits in India, up to 12 characters elsewhere', () => {
    assert.equal(effectiveCountry({ country_code: '' }), 'IN', 'a country that is not recorded is checked as India, the way the lists start')
    assert.equal(pinProblem('IN', '395007'), null)
    assert.notEqual(pinProblem('IN', '39500'), null)
    assert.equal(pinProblem('IN', ''), null)
    assert.equal(pinProblem('GB', 'SW1A 1AA'), null)
    assert.equal(pinProblem('GB', 'x'.repeat(13)), 'PIN code can be up to 12 characters.')
    assert.notEqual(problems({ pincode: '123' }).pincode, undefined, 'India is the default')
    assert.equal(problems({ country_code: 'GB', pincode: 'SW1A 1AA' }).pincode, undefined)
  })

  it('refuses a department with a job role of another department, and not when the department has no roles', () => {
    const pair = 'Choose a job role from the selected department, or change the department.'
    const held = formOf({ ...PERSON, allocated_standards: '5' })
    // Teacher (5) belongs to Science (1); Commerce (2) has the Accountant (6).
    assert.equal(problemsOf(held, { ...held, department_id: '2' }, ROLE_LINKS, TODAY).allocated_standards, pair)
    assert.deepEqual(problemsOf(held, { ...held, department_id: '2', allocated_standards: '6' }, ROLE_LINKS, TODAY), {})
    assert.deepEqual(problemsOf(held, { ...held, department_id: '3' }, ROLE_LINKS, TODAY), {}, 'a department with no roles leaves nothing to choose')
    assert.deepEqual(problemsOf(held, held, ROLE_LINKS, TODAY), {}, 'and a pair nobody changed is not checked')
  })

  it('opens the first part of the rail that holds a problem', () => {
    assert.equal(firstSectionWith({}), null)
    assert.equal(firstSectionWith({ pincode: 'x' }), 'address')
    assert.equal(firstSectionWith({ pincode: 'x', email: 'y' }), 'personal')
    assert.equal(firstSectionWith({ reporting_method: 'x', employee_no: 'y' }), 'work', 'work comes before reporting down the rail')
  })
})

describe('the parts of the rail', () => {
  it('lists six parts in the order a person meets them', () => {
    assert.deepEqual(SECTIONS.map((section) => section.label), ['Personal', 'Work', 'Address', 'Emergency contacts', 'Reporting', 'More details'])
  })

  it('puts each of the organisation’s own questions in the part its place maps to', () => {
    assert.equal(sectionOfPlace('personal'), 'personal')
    assert.equal(sectionOfPlace('employment'), 'work')
    assert.equal(sectionOfPlace('address'), 'address')
    assert.equal(sectionOfPlace('reporting_bank'), 'reporting')
    assert.equal(sectionOfPlace('attendance'), 'work')
    assert.equal(sectionOfPlace('additional'), 'more')
    assert.equal(sectionOfPlace(null), 'more', 'placed nowhere in particular')
    assert.equal(sectionOfPlace('somewhere new'), 'more')
  })
})

describe('the employee the drawer works with', () => {
  const directory = {
    id: 7, first_name: 'Meera', last_name: 'Shah', email: 'meera@example.test', mobile: '9876543210', status: 1, jobrole: 'Senior teacher', department_name: 'Science',
    location_id: 1, location_name: 'Surat', total_experience: '6.5', country_code: null, address: '12 Example Street', image_url: 'https://files.example.test/other.png',
  } as unknown as DirectoryRecord

  it('is the list row, and claims nothing it does not know, until a detail has been read', () => {
    const built = buildEmployee(ROW, null, null)
    assert.equal(built.id, 7)
    assert.equal(built.full_name, 'Meera Shah')
    assert.equal(built.status, 'Active')
    assert.equal('total_experience' in built, false, 'experience that was never read is not “empty”')
    assert.equal('country_code' in built, false)
    assert.equal('schedule_summary' in built, false)
  })

  it('adds what the directory’s own record knows, and a country that is recorded as none stays none', () => {
    const built = buildEmployee(ROW, directory, null)
    assert.equal(built.total_experience, '6.5')
    assert.equal(built.country_code, null, 'the key came back, and it was empty')
    assert.equal(built.jobRole, 'Senior teacher')
    assert.equal(built.location_name, 'Surat')
    assert.equal(built.address, '12 Example Street', 'the street, never the list row’s “City, State” text')
  })

  it('keeps the photo the list row can serve and the id the list row has', () => {
    const built = buildEmployee({ ...ROW, image: 'https://files.example.test/meera.png' }, directory, { id: 99 })
    assert.equal(built.image, 'https://files.example.test/meera.png')
    assert.equal(built.id, 7)
  })

  it('reads an inactive person as inactive from either word or code', () => {
    assert.equal(buildEmployee(ROW, { ...directory, status: 0 } as unknown as DirectoryRecord, null).status, 'Inactive')
    assert.equal(buildEmployee(ROW, { ...directory, status: 0 } as unknown as DirectoryRecord, null).status_code, 0)
  })
})

describe('the lists the pickers are drawn from', () => {
  it('is empty when nothing was read', () => {
    assert.deepEqual(listsOf(null, null), { locations: [], departments: [], roles: [], userProfiles: [], managers: [], grades: [] })
  })

  it('prefers the directory’s own reference data, which carries each role’s department', () => {
    const reference = {
      locations: [{ id: 1, name: 'Surat' }],
      departments: [{ id: 1, name: 'Science', location_id: 1 }],
      job_roles: [{ id: 5, name: 'Teacher', department_id: 1 }, { id: 8, name: 'Visiting lecturer', department_id: null }],
      user_profiles: [{ id: 3, name: 'HR Manager' }],
      managers: [{ id: 9, first_name: 'Ravi', last_name: 'Shah', employee_no: 'E-9' }],
    } as never
    const lists = listsOf(reference, null)
    assert.deepEqual(lists.roles, [{ id: '5', name: 'Teacher', department_id: '1' }, { id: '8', name: 'Visiting lecturer', department_id: '' }])
    assert.deepEqual(lists.userProfiles, [{ id: '3', name: 'HR Manager' }])
    assert.deepEqual(lists.managers, [{ id: '9', name: 'Ravi Shah', employee_no: 'E-9' }])
    assert.deepEqual(roleLinks(lists), [{ id: '5', department_id: '1' }, { id: '8', department_id: '' }])
  })

  it('falls back on the older edit payload, in its own words, when the reference data did not come', () => {
    const legacy = {
      departments: [{ id: 2, department: 'Commerce' }],
      jobroleList: [{ id: 6, jobrole: 'Accountant', department_id: 2 }],
      user_profiles: [{ id: 4, name: 'Teacher' }],
      employees: [{ id: 11, first_name: 'Asha', last_name: 'Patel', employee_no: 'E-11' }],
    } as never
    const lists = listsOf(null, legacy)
    assert.deepEqual(lists.departments, [{ id: 2, name: 'Commerce', location_id: null }])
    assert.deepEqual(lists.roles, [{ id: '6', name: 'Accountant', department_id: '2' }])
    assert.deepEqual(lists.userProfiles, [{ id: '4', name: 'Teacher' }])
    assert.deepEqual(lists.managers, [{ id: '11', name: 'Asha Patel', employee_no: 'E-11' }])
  })

  it('has its fixture’s roles linked to their departments', () => {
    assert.deepEqual(roleLinks(LISTS), ROLE_LINKS)
  })
})
