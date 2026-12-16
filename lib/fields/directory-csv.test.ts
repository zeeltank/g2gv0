import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Employee } from '@/types/employee'
import { DIRECTORY_CSV_HEADERS, employeeDirectoryCsv } from './directory-csv'
import type { ResolvedField } from './types'

/**
 * The Employee Directory's download: the fixed columns, then every custom field, each cell safe to open in a spreadsheet. The names and the free-text answers in it were
 * written by other people.
 */

const person = (over: Partial<Employee> = {}): Employee => ({
  id: 7,
  full_name: 'Ravi Patel',
  email: 'ravi@example.test',
  mobile: '9876543210',
  department_name: 'Science',
  jobRole: 'Teacher',
  designation: '',
  address: '',
  image: '',
  occupation: '',
  status: 'Active',
  lastActivity: '',
  join_Date: '2026-04-01',
  profile_name: '',
  skills: [],
  status_code: 1,
  department_id: 1,
  jobrole_id: 1,
  user_profile_id: 1,
  employee_no: 'E-7',
  location_name: 'Surat',
  ...over,
})

const field = (id: number, label: string): ResolvedField => ({
  id,
  key: `f${id}`,
  label,
  type: 'text',
  required: false,
  editable: true,
  masked: false,
  help_text: null,
  section: null,
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: '',
})

const lines = (csv: string) => csv.split('\r\n')

describe('employeeDirectoryCsv', () => {
  it('has the nine fixed columns, then one per custom field, and one line per person', () => {
    const csv = employeeDirectoryCsv([person(), person({ id: 8, full_name: 'Mina Shah', employee_no: null, location_name: null })], [field(1, 'Emergency contact number')], (id) => (id === 7 ? '9000000001' : null))

    assert.deepEqual(lines(csv), [
      '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Status","Joined","Emergency contact number"',
      '"E-7","Ravi Patel","ravi@example.test","9876543210","Surat","Science","Teacher","Active","2026-04-01","9000000001"',
      '"","Mina Shah","ravi@example.test","9876543210","No center","Science","Teacher","Active","2026-04-01",""',
    ])
    assert.equal(DIRECTORY_CSV_HEADERS.length, 9)
  })

  it('has no custom columns, and the same nine, when the organisation has none', () => {
    assert.deepEqual(lines(employeeDirectoryCsv([person()], [], null)), [
      '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Status","Joined"',
      '"E-7","Ravi Patel","ravi@example.test","9876543210","Surat","Science","Teacher","Active","2026-04-01"',
    ])
  })

  it('writes an empty cell, not the word null, for a custom field nobody answered', () => {
    const csv = employeeDirectoryCsv([person()], [field(1, 'Shoe size')], () => null)
    assert.ok(lines(csv)[1].endsWith(',""'))
  })

  it('asks for the file form of every answer (a date stays sortable)', () => {
    const asked: Array<[number | string, number, string | undefined]> = []
    employeeDirectoryCsv([person()], [field(1, 'A'), field(2, 'B')], (id, f, form) => {
      asked.push([id, f.id, form])
      return null
    })
    assert.deepEqual(asked, [[7, 1, 'file'], [7, 2, 'file']])
  })

  it('makes a custom answer that starts like a formula safe, so Excel shows it instead of running it', () => {
    const csv = employeeDirectoryCsv([person()], [field(1, 'Emergency contact number')], () => '=HYPERLINK("http://example.test/steal","click me")')
    assert.ok(lines(csv)[1].endsWith(',"\'=HYPERLINK(""http://example.test/steal"",""click me"")"'), lines(csv)[1])
  })

  it('makes a name, an e-mail, a department and a centre that start like a formula safe too', () => {
    const csv = employeeDirectoryCsv(
      [person({ full_name: "=cmd|' /C calc'!A0", email: '+evil@example.test', department_name: '@SUM(1+1)', location_name: '-2+3' })],
      [],
      null,
    )
    const cells = lines(csv)[1]
    assert.ok(cells.includes('"\'=cmd|\' /C calc\'!A0"'), cells)
    assert.ok(cells.includes('"\'+evil@example.test"'), cells)
    assert.ok(cells.includes('"\'@SUM(1+1)"'), cells)
    assert.ok(cells.includes('"\'-2+3"'), cells)
  })

  it('leaves a phone number that does not start with a formula character as it is, and marks one that starts with +', () => {
    assert.ok(lines(employeeDirectoryCsv([person({ mobile: '9876543210' })], [], null))[1].includes('"9876543210"'))
    assert.ok(lines(employeeDirectoryCsv([person({ mobile: '+91 98765 43210' })], [], null))[1].includes('"\'+91 98765 43210"'))
  })
})
