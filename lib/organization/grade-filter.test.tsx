import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { GradeStep } from '../../services/organization/employee-directory'
import type { LaravelContext } from '../laravel-context'
import { employeeDirectoryCsv } from '../fields/directory-csv'
import type { Employee } from '../../types/employee'
import { NO_GRADE, gradeCellText, gradeFilterOptions, showsGrade } from './grade-filter'

/**
 * The Grade in the Employee Directory list (S1, 30 Dec 2026): what the filter offers, what it asks the server for (checked through the real service with a fake fetch, so the address is the one
 * the server reads), what the column says, and that the download gets the column only when the screen has it.
 */

const LADDER: GradeStep[] = [
  { code: 'g1', grade: 'G1', designation: 'Trainee' },
  { code: 'g2', grade: 'G2', designation: 'Executive' },
  { code: 'g3', grade: 'G3', designation: null },
]

const CONTEXT: LaravelContext = { token: 'test-token', subInstituteId: '6', syear: '2026', userId: '7', organizationId: '6', orgType: 'corporate', profileId: '4' }

const original = globalThis.fetch
afterEach(() => {
  globalThis.fetch = original
})

async function askedAddress(filters: Parameters<(typeof import('../../services/organization/employee-directory'))['employeeDirectoryService']['list']>[1]) {
  const { employeeDirectoryService } = await import('../../services/organization/employee-directory')
  let address = ''
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    address = String(input)
    return new Response(JSON.stringify({ status: 1, data: [], meta: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  await employeeDirectoryService.list(CONTEXT, filters)
  return address
}

describe('the options of the Grade filter', () => {
  it('offers "No grade" first and then each step in the order of the ladder, said the way the grade box says it', () => {
    assert.deepEqual(gradeFilterOptions(LADDER), [
      { id: 'none', label: 'No grade', value: NO_GRADE },
      { id: 'g1', label: 'G1 · Trainee', value: 'g1' },
      { id: 'g2', label: 'G2 · Executive', value: 'g2' },
      { id: 'g3', label: 'G3', value: 'g3' },
    ])
  })

  it('offers nothing when there is no ladder, so no filter is drawn (an empty ladder, none, or a viewer who is not handed it)', () => {
    assert.deepEqual(gradeFilterOptions([]), [])
    assert.deepEqual(gradeFilterOptions(undefined), [])
    assert.equal(showsGrade([]), false)
    assert.equal(showsGrade(undefined), false)
    assert.equal(showsGrade(LADDER), true)
  })

  it('"No grade" can never be a code of the ladder: the server never makes one that starts with an underscore', () => {
    assert.ok(NO_GRADE.startsWith('_'))
    assert.ok(!LADDER.some((step) => step.code === NO_GRADE))
  })
})

describe('the Grade column', () => {
  it('says the words of the step, or a dash for nobody and for words on no step', () => {
    assert.equal(gradeCellText({ grade_words: 'G2' }), 'G2')
    assert.equal(gradeCellText({ grade_words: null }), '—')
    assert.equal(gradeCellText({ grade_words: '  ' }), '—')
    assert.equal(gradeCellText({}), '—')
  })
})

describe('what the list is asked for', () => {
  it('sends grade=<code> when a grade is chosen, and grade=_none for "No grade"', async () => {
    assert.match(await askedAddress({ grade: 'g2' }), /[?&]grade=g2(&|$)/)
    assert.match(await askedAddress({ grade: NO_GRADE }), /[?&]grade=_none(&|$)/)
  })

  it('sends nothing about a grade when none is chosen, so the list is asked for exactly as it always was', async () => {
    assert.doesNotMatch(await askedAddress({}), /grade/)
    assert.doesNotMatch(await askedAddress({ grade: '' }), /grade/)
  })

  it('goes with the other filters', async () => {
    const address = await askedAddress({ grade: 'g1', departmentId: '4', q: 'ravi' })

    assert.match(address, /grade=g1/)
    assert.match(address, /department_id=4/)
    assert.match(address, /q=ravi/)
  })
})

describe('the download', () => {
  const person = (over: Partial<Employee> = {}): Employee => ({
    id: 7, full_name: 'Ravi Patel', email: 'ravi@example.test', mobile: '9876543210', department_name: 'Science', jobRole: 'Teacher', designation: '', address: '', image: '',
    occupation: '', status: 'Active', lastActivity: '', join_Date: '2026-04-01', profile_name: '', skills: [], status_code: 1, department_id: 1, jobrole_id: 1,
    user_profile_id: 1, employee_no: 'E-7', location_name: 'Surat', ...over,
  })
  const lines = (csv: string) => csv.split('\r\n')

  it('has no Grade column by default: the file is what it always was', () => {
    assert.ok(!lines(employeeDirectoryCsv([person({ grade_words: 'G2' })], [], null))[0].includes('Grade'))
  })

  it('has a Grade column right after Job Role when the screen shows grades, a blank for a person with none', () => {
    const csv = lines(employeeDirectoryCsv([person({ grade_words: 'G2' }), person({ id: 8, full_name: 'Mina', grade_words: null })], [], null, { grade: true }))

    assert.equal(csv[0], '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Grade","Status","Joined"')
    assert.ok(csv[1].includes('"Teacher","G2","Active"'))
    assert.ok(csv[2].includes('"Teacher","","Active"'))
  })
})
