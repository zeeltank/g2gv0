import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildRows, failedRowsCsv, guessMapping, parseCsv, plainHeader, summaryLine, templateCsv, TEMPLATE_HEADERS } from './outreach-import-model'

describe('reading a customer-list file', () => {
  it('reads quotes, commas and line breaks inside quotes, a BOM, CRLF, and drops blank lines', () => {
    const table = parseCsv('\uFEFFName,Note\r\n"Patel, Meera","said ""hi""\nthere"\r\n\r\n,\r\nArjun,ok')
    assert.deepEqual(table, [['\uFEFFName', 'Note'], ['Patel, Meera', 'said "hi"\nthere'], ['Arjun', 'ok']])
  })

  it('turns a header into plain words', () => {
    assert.equal(plainHeader('\uFEFFE-mail ID'), 'e mail id')
    assert.equal(plainHeader('  Mobile No. '), 'mobile no')
  })
})

describe('guessing which column is which', () => {
  it('maps common headers, in any order and case, and leaves unknown columns out', () => {
    assert.deepEqual(
      guessMapping(['S.No', 'Organisation', 'Contact Person', 'E-mail', 'Mobile No.', 'Title', 'City', 'Remarks']),
      [null, 'company', 'name', 'email', 'phone', 'designation', 'city', null],
    )
  })

  it('gives each field to one column only, so a company website is not read as the company', () => {
    const mapping = guessMapping(['Company', 'Company Website', 'Email'])
    assert.deepEqual(mapping, ['company', 'website', 'email'])
  })

  it('guesses nothing for a file of unrelated headers', () => {
    assert.deepEqual(guessMapping(['a', 'b']), [null, null])
  })

  it('maps the downloadable template onto every one of its own columns', () => {
    const mapping = guessMapping(TEMPLATE_HEADERS)
    assert.equal(mapping.every((field) => field !== null), true)
    assert.equal(new Set(mapping).size, TEMPLATE_HEADERS.length)
  })
})

describe('shaping the rows', () => {
  it('keeps only mapped, filled cells, trimmed, and keeps an empty row in place', () => {
    const table = [['Company', 'Name', 'Ignored'], ['  Riverdale  ', 'Meera', 'x'], ['', '', ''], ['Lakeside', '', 'y']]
    assert.deepEqual(buildRows(table, ['company', 'name', null]), [{ company: 'Riverdale', name: 'Meera' }, {}, { company: 'Lakeside' }])
  })

  it('uses the first filled column when two columns are mapped to one field', () => {
    assert.deepEqual(buildRows([['a', 'b'], ['', 'second'], ['first', 'second']], ['email', 'email']), [{ email: 'second' }, { email: 'first' }])
  })
})

describe('the template, the failed-rows file and the summary sentence', () => {
  it('has the header line and an example line that read back as a person at a company', () => {
    const table = parseCsv(templateCsv())
    assert.deepEqual(table[0], ['\uFEFFCompany', ...TEMPLATE_HEADERS.slice(1)])
    assert.equal(table[1][0], 'Riverdale School')
  })

  it('writes each failed row again with the reason, matched to the right file row', () => {
    const table = [['Company', 'Email'], ['A', 'bad'], ['B', 'b@b.org'], ['C', 'worse']]
    const csv = failedRowsCsv(table, [{ row: 1, status: 'failed', reason: 'Not an email' }, { row: 2, status: 'added' }, { row: 3, status: 'failed', reason: 'Not an email, either' }])
    assert.deepEqual(parseCsv(csv), [['\uFEFFCompany', 'Email', 'Why it was not imported'], ['A', 'bad', 'Not an email'], ['C', 'worse', 'Not an email, either']])
  })

  it('says what will be or was added, and what was left, in one sentence', () => {
    const s = { rows: 6, companies_created: 3, companies_existing: 1, people_created: 2, people_duplicate: 2, skipped: 1, failed: 2 }
    assert.equal(summaryLine(s, false), 'Ready to add 3 new companies and 2 new people. 1 company already here, 2 people already listed, 2 rows need fixing, 1 empty row.')
    assert.equal(summaryLine({ ...s, companies_existing: 0, people_duplicate: 0, skipped: 0, failed: 0, companies_created: 1, people_created: 1 }, true), 'Added 1 new company and 1 new person.')
  })
})
