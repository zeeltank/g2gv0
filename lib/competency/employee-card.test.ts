import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NOT_RECORDED, cardView, type CardFacts } from './employee-card'

/**
 * QF9 - the Employee Profile card's words. The first case is the real shape on tenant 6 (dev = live, 5 Dec): Milan Baldaniya has a city and a Directory manager and nothing else.
 */
const facts = (over: Partial<CardFacts> = {}): CardFacts => ({
  employee_no: null, joined_date: null, joined_source: null, tenure: null, experience: null, reports_to: null, reports_to_id: null, location: null, location_source: null, ...over,
})
const HR = { canEditDirectory: true }
const EMPLOYEE = { canEditDirectory: false }

describe('cardView with the structured facts', () => {
  it('tenant 6\'s real shape: city and manager shown, everything else "not recorded", and HR is told where to add it', () => {
    const v = cardView({ facts: facts({ reports_to: 'Rajesh Rafaliya', reports_to_id: 42, location: 'SURAT', location_source: 'city' }) }, HR)
    assert.deepEqual([v.employeeId, v.joined, v.reportsTo, v.experience, v.location], [null, null, 'Rajesh Rafaliya', null, 'SURAT'])
    assert.deepEqual(v.missing, ['Employee ID', 'Joined date', 'Experience'])
    assert.equal(v.hint, 'Not recorded: Employee ID, Joined date, Experience. Add them in the Employee Directory.')
    assert.equal(v.hintLinksToDirectory, true)
  })

  it('anyone else is told to ask HR, and gets no link they cannot use', () => {
    const v = cardView({ facts: facts() }, EMPLOYEE)
    assert.equal(v.hint, 'Not recorded: Employee ID, Joined date, Reports to, Experience, Location. Ask HR to add them.')
    assert.equal(v.hintLinksToDirectory, false)
  })

  it('a fully recorded person has no hint', () => {
    const v = cardView({ facts: facts({ employee_no: 'EMP014', joined_date: '2025-10-12', joined_source: 'directory', tenure: '1 year 1 month', experience: '5 years', reports_to: 'Rajesh Rafaliya', location: 'Adajan Center' }) }, HR)
    assert.equal(v.hint, null)
    assert.deepEqual(v.missing, [])
    assert.equal(v.hintLinksToDirectory, false)
  })

  it('the joining date is written as a date with the time with the organisation after it', () => {
    assert.equal(cardView({ facts: facts({ joined_date: '2025-10-12', tenure: '1 year 1 month' }) }, HR).joined, '12 Oct 2025 · 1 year 1 month')
    assert.equal(cardView({ facts: facts({ joined_date: '2025-10-12' }) }, HR).joined, '12 Oct 2025')
    assert.equal(cardView({ facts: facts({ joined_date: '2027-01-12', tenure: null }) }, HR).joined, '12 Jan 2027', 'not joined yet: a date and no tenure')
  })

  it('experience, employee id and manager pass through exactly as the server sent them', () => {
    const v = cardView({ facts: facts({ employee_no: 'EMP014', experience: '5+ yrs', reports_to: 'Kalpesh Sheth' }) }, HR)
    assert.deepEqual([v.employeeId, v.experience, v.reportsTo], ['EMP014', '5+ yrs', 'Kalpesh Sheth'])
  })
})

describe('cardView against an older server (legacy strings only)', () => {
  it('"N/A" is read back as not recorded, so the new card never prints an N/A', () => {
    const v = cardView({ emp_id: 'N/A', joined: 'N/A', reports_to: 'N/A', experience: 'N/A', location: 'N/A' }, HR)
    assert.deepEqual([v.employeeId, v.joined, v.reportsTo, v.experience, v.location], [null, null, null, null, null])
    assert.equal(v.missing.length, 5)
  })

  it('real values in the legacy strings are used', () => {
    const v = cardView({ emp_id: '2', joined: '12 Oct 2025', reports_to: 'Kalpesh Sheth', experience: '5 Years', location: 'Surat' }, HR)
    assert.deepEqual([v.employeeId, v.joined, v.reportsTo, v.experience, v.location], ['2', '12 Oct 2025', 'Kalpesh Sheth', '5 Years', 'Surat'])
    assert.equal(v.hint, null)
  })

  it('missing, empty and lower-case n/a are all "not recorded"', () => {
    const v = cardView({ emp_id: '', joined: ' n/a ', reports_to: undefined, experience: null }, EMPLOYEE)
    assert.deepEqual(v.missing, ['Employee ID', 'Joined date', 'Reports to', 'Experience', 'Location'])
  })

  it('the structured facts win over the legacy strings when both are present', () => {
    const v = cardView({ facts: facts({ reports_to: 'Vivek Gajera' }), reports_to: 'Rajesh Rafaliya' }, HR)
    assert.equal(v.reportsTo, 'Vivek Gajera')
  })
})

describe('the words', () => {
  it('the muted placeholder is "Not recorded"', () => {
    assert.equal(NOT_RECORDED, 'Not recorded')
  })
})
