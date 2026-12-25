import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { toCsv } from '../export-csv'
import {
  CREATE_CASE_ACTION,
  EXIT_CASE_CSV_COLUMNS,
  EXIT_VIEW_OPTIONS,
  EXPORT_PAGE_SIZE,
  EXPORT_ROW_CAP,
  VIEW_FETCH_LIMIT,
  collectExitCases,
  currentCaseFilters,
  exportDoneMessage,
  exportFilename,
  showingLine,
  withoutActionParam,
} from './offboarding-export'
import type { ExitCase } from '../../services/talent/offboarding'

/**
 * Offboarding: the CSV of exit cases, the three views of the Exit Cases tab and the `?action=create-case` link (UI rework of 25 Dec 2026, track T1), as pure functions.
 * The old export made a `data:` address with `encodeURI`: a `#` in a name ended the file, a quote broke the row, `=...` ran as a formula in Excel, only the page on screen was exported.
 */

const exitCase = (n: number, over: Partial<ExitCase> = {}): ExitCase => ({
  id: String(n),
  caseId: `EC-2026-${String(n).padStart(5, '0')}`,
  employee: { name: `Person ${n}`, id: `E-${n}`, initials: 'PN', title: 'Teacher', manager: 'N/A', doj: '01 Jan 2020' },
  department: 'Science',
  location: 'Adajan',
  exitReason: 'Relocation',
  exitType: 'voluntary',
  status: 'Notice Period',
  owner: 'HR Specialist',
  updatedOn: '21 Dec 2026',
  noticeDate: '2026-12-01',
  lastWorkingDay: '31 Dec 2026',
  ...over,
})

describe('the CSV of exit cases', () => {
  it('has the columns of the old file in their old order, then the notice date and the location', () => {
    assert.deepEqual(EXIT_CASE_CSV_COLUMNS.map((c) => c.label), [
      'Case ID', 'Employee Name', 'Employee ID', 'Department', 'Last Working Day', 'Exit Reason', 'Exit Type', 'Status', 'Owner', 'Updated On', 'Notice Date', 'Location',
    ])
  })

  it('writes one line per case with each value in its column', () => {
    const [header, line] = toCsv([exitCase(7)], EXIT_CASE_CSV_COLUMNS).split('\n')

    assert.equal(header, 'Case ID,Employee Name,Employee ID,Department,Last Working Day,Exit Reason,Exit Type,Status,Owner,Updated On,Notice Date,Location')
    assert.equal(line, 'EC-2026-00007,Person 7,E-7,Science,31 Dec 2026,Relocation,voluntary,Notice Period,HR Specialist,21 Dec 2026,2026-12-01,Adajan')
  })

  it('keeps a "#" in a name (the old data: address ended the file there)', () => {
    const csv = toCsv([exitCase(1, { employee: { ...exitCase(1).employee, name: 'Asha #2 Patel' } })], EXIT_CASE_CSV_COLUMNS)

    assert.ok(csv.includes('Asha #2 Patel'))
  })

  it('quotes a cell with a comma, a quote or a line break, and doubles the quotes', () => {
    const csv = toCsv([exitCase(1, { exitReason: 'Better offer, "much" higher\npay' })], EXIT_CASE_CSV_COLUMNS)

    assert.ok(csv.includes('"Better offer, ""much"" higher\npay"'), csv)
  })

  it('makes a cell that starts like a formula safe, so a spreadsheet shows it instead of running it', () => {
    const csv = toCsv([exitCase(1, { exitReason: '=HYPERLINK("http://bad.invalid","x")', owner: '+91 99', department: '@SUM(A1)', employee: { ...exitCase(1).employee, name: '-2+3' } })], EXIT_CASE_CSV_COLUMNS)
    const line = csv.split('\n')[1]

    assert.ok(line.includes(`"'=HYPERLINK(""http://bad.invalid"",""x"")"`), line)
    assert.ok(line.includes(`'+91 99`))
    assert.ok(line.includes(`'@SUM(A1)`))
    assert.ok(line.includes(`'-2+3`))
    assert.doesNotMatch(line, /(^|,)=/, 'no cell starts with =')
  })

  it('writes an empty cell for a value the server did not send', () => {
    const csv = toCsv([exitCase(1, { noticeDate: null, location: '' })], EXIT_CASE_CSV_COLUMNS)

    assert.ok(csv.split('\n')[1].endsWith('21 Dec 2026,,'), csv)
  })

  it('names the file by the person\'s own day', () => {
    assert.equal(exportFilename(new Date(2026, 11, 5, 0, 30)), 'exit_cases_2026-12-05.csv')
    assert.equal(exportFilename(new Date(2027, 0, 31, 23, 59)), 'exit_cases_2027-01-31.csv')
  })
})

describe('fetching every page of the current filters', () => {
  /** A server of `total` cases that answers `perPage` at a time, and remembers what it was asked. */
  function server(total: number, perPage = EXPORT_PAGE_SIZE) {
    const asked: number[] = []
    const fetchPage = async (page: number) => {
      asked.push(page)
      const from = (page - 1) * perPage
      const count = Math.max(0, Math.min(perPage, total - from))
      return { rows: Array.from({ length: count }, (_, index) => exitCase(from + index + 1)), total }
    }
    return { asked, fetchPage }
  }

  it('asks for pages of 200, the most the server gives, and for the cap, 2,000 rows', () => {
    assert.equal(EXPORT_PAGE_SIZE, 200)
    assert.equal(EXPORT_ROW_CAP, 2000)
    assert.equal(VIEW_FETCH_LIMIT, 200)
  })

  it('asks once for a list that fits in one page', async () => {
    const s = server(12)
    const got = await collectExitCases(s.fetchPage)

    assert.deepEqual(s.asked, [1])
    assert.equal(got.rows.length, 12)
    assert.equal(got.total, 12)
    assert.equal(got.truncated, false)
  })

  it('keeps asking, page after page, until every case is in', async () => {
    const s = server(450)
    const got = await collectExitCases(s.fetchPage)

    assert.deepEqual(s.asked, [1, 2, 3])
    assert.equal(got.rows.length, 450)
    assert.deepEqual(got.rows.map((r) => r.id).slice(0, 3), ['1', '2', '3'])
    assert.equal(got.rows[449].id, '450', 'in order, with none missing or twice')
    assert.equal(new Set(got.rows.map((r) => r.id)).size, 450)
    assert.equal(got.truncated, false)
  })

  it('does not ask for a page it does not need when the total is an exact number of pages', async () => {
    const s = server(400)
    const got = await collectExitCases(s.fetchPage)

    assert.deepEqual(s.asked, [1, 2])
    assert.equal(got.rows.length, 400)
  })

  it('stops at 2,000 rows, says there were more, and asks for no more pages than that takes', async () => {
    const s = server(5300)
    const got = await collectExitCases(s.fetchPage)

    assert.equal(got.rows.length, 2000)
    assert.equal(got.total, 5300)
    assert.equal(got.truncated, true)
    assert.deepEqual(s.asked, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('is not "truncated" for exactly 2,000', async () => {
    const got = await collectExitCases(server(2000).fetchPage)

    assert.equal(got.rows.length, 2000)
    assert.equal(got.truncated, false)
  })

  it('never keeps asking when a server answers fewer rows than its own total', async () => {
    const asked: number[] = []
    const got = await collectExitCases(async (page) => {
      asked.push(page)
      return page === 1 ? { rows: [exitCase(1), exitCase(2)], total: 900 } : { rows: [], total: 900 }
    })

    assert.deepEqual(asked, [1, 2], 'the empty second page ended it')
    assert.equal(got.rows.length, 2)
  })

  it('exports nothing for no cases', async () => {
    const got = await collectExitCases(server(0).fetchPage)

    assert.deepEqual(got, { rows: [], total: 0, truncated: false })
  })

  it('passes a failure of any page on, so nothing half-made is downloaded', async () => {
    await assert.rejects(
      collectExitCases(async (page) => {
        if (page === 2) throw new Error('The server is down.')
        return { rows: Array.from({ length: 200 }, (_, index) => exitCase(index + 1)), total: 450 }
      }),
      /The server is down\./,
    )
  })
})

describe('what the screen says', () => {
  it('says how many exit cases were exported, in the singular too', () => {
    assert.equal(exportDoneMessage({ rows: new Array(12), total: 12, truncated: false }), 'Exported 12 exit cases')
    assert.equal(exportDoneMessage({ rows: new Array(1), total: 1, truncated: false }), 'Exported 1 exit case')
    assert.equal(exportDoneMessage({ rows: new Array(1234), total: 1234, truncated: false }), 'Exported 1,234 exit cases')
  })

  it('says how many were left out when the cap was reached', () => {
    assert.equal(
      exportDoneMessage({ rows: new Array(2000), total: 5300, truncated: true }),
      'Exported the first 2,000 of 5,300 exit cases. Narrow the filters to export the rest.',
    )
  })

  it('says "Showing N of M" under the Board and History, and what to do when there are more', () => {
    assert.equal(showingLine(12, 12), 'Showing 12 of 12 exit cases')
    assert.equal(showingLine(1, 1), 'Showing 1 of 1 exit case')
    assert.equal(showingLine(200, 340), 'Showing 200 of 340 exit cases. Narrow the filters to see the rest.')
    assert.equal(showingLine(0, 0), 'Showing 0 of 0 exit cases')
  })

  it('has three views with words, List first, and the Board keeps its old name inside', () => {
    assert.deepEqual(EXIT_VIEW_OPTIONS, [
      { value: 'list', label: 'List' },
      { value: 'kanban', label: 'Board' },
      { value: 'history', label: 'History' },
    ])
  })
})

describe('the filters of the list, as the server is asked', () => {
  it('asks for nothing an empty box or the status "All" stands for', () => {
    assert.deepEqual(currentCaseFilters({ search: '', department: '', reason: '', status: 'All', exitType: '' }), {
      search: undefined, department_id: undefined, exit_reason: undefined, status: undefined, exit_type: undefined,
    })
  })

  it('passes each chosen filter on under the server\'s name', () => {
    assert.deepEqual(currentCaseFilters({ search: 'asha', department: '11', reason: 'Relocation', status: 'Clearance', exitType: 'voluntary' }), {
      search: 'asha', department_id: '11', exit_reason: 'Relocation', status: 'Clearance', exit_type: 'voluntary',
    })
  })
})

describe('?action=create-case', () => {
  it('is the key the dashboard\'s "Record an exit" sends', () => {
    assert.equal(CREATE_CASE_ACTION, 'create-case')
  })

  it('takes the key out of the address and keeps the rest of it', () => {
    assert.equal(withoutActionParam('/module/talent-management/offboarding', 'action=create-case'), '/module/talent-management/offboarding')
    assert.equal(withoutActionParam('/module/talent-management/offboarding', 'tab=x&action=create-case&b=2'), '/module/talent-management/offboarding?tab=x&b=2')
    assert.equal(withoutActionParam('/p', new URLSearchParams('action=create-case')), '/p')
    assert.equal(withoutActionParam('/p', ''), '/p')
  })
})
