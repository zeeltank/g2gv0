import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildRows, chunkRows, failedRowsCsv, guessMapping, importScope, IMPORT_CHUNK, MAX_IMPORT_ROWS, mergeAnswers, parseCsv, plainHeader, scopeLines, summaryLine, templateCsv, TEMPLATE_HEADERS } from './outreach-import-model'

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

  it("reads a school directory's headers: the school's NAME is the company, a code or number is nothing, the principal is the person", () => {
    assert.deepEqual(
      guessMapping(['Affiliation No', 'School Code', 'School Name', 'State', 'District', 'Address', 'Pin Code', 'Phone', 'Email', 'Principal Name']),
      [null, null, 'company', 'state', 'city', 'address', null, 'phone', 'email', 'name'],
    )
    assert.deepEqual(guessMapping(['Organisation Name', 'Contact Number', 'Website URL']), ['company', 'phone', 'website'])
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

describe('what the file is filed under', () => {
  it('takes the chosen filters, leaves out the ones not set or set to Not recorded, and trims', () => {
    assert.deepEqual(importScope({ country: ' India ', state: 'Gujarat', city: '', product: '7', subProduct: 'none', icp: 'all' }), { country: 'India', state: 'Gujarat', product: '7' })
    assert.deepEqual(importScope({}), {})
  })

  it('says it in words: the place from the smallest part up, the product by its name without the count', () => {
    const options = { product: [{ value: '7', label: 'Scholar K-12 (12)' }], sub_product: [{ value: '9', label: 'Scholar Admissions (3)' }], icp: [{ value: 'b2b', label: 'B2B: Private organisations (40)' }] }
    assert.deepEqual(
      scopeLines({ country: 'India', state: 'Gujarat', city: 'Surat', product: '7', sub_product: '9', icp: 'b2b' }, options),
      ['Place: Surat, Gujarat, India', 'Product: Scholar K-12', 'Sub-product: Scholar Admissions', 'ICP: B2B: Private organisations'],
    )
    assert.deepEqual(scopeLines({ state: 'Gujarat', product: '99' }, options), ['Place: Gujarat', 'Product: 99'])
    assert.deepEqual(scopeLines({}, options), [])
  })
})

describe('sending a big file in parts', () => {
  it('allows 20,000 rows and sends 500 at a time, each part knowing where it starts', () => {
    assert.equal(MAX_IMPORT_ROWS, 20000)
    assert.equal(IMPORT_CHUNK, 500)
    const parts = chunkRows(Array.from({ length: 1200 }, (_, i) => i))
    assert.deepEqual(parts.map((part) => [part.offset, part.rows.length]), [[0, 500], [500, 500], [1000, 200]])
    assert.deepEqual(chunkRows([]), [])
  })

  it('adds the counts of the parts up and numbers every row by its place in the whole file', () => {
    const summary = (n: number, failed = 0) => ({ rows: n, companies_created: n - failed, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed })
    const merged = mergeAnswers([
      { offset: 0, answer: { summary: summary(2, 1), rows: [{ row: 1, status: 'added' }, { row: 2, status: 'failed', reason: 'x' }] } },
      { offset: 500, answer: { summary: summary(1), rows: [{ row: 1, status: 'added' }] } },
    ])
    assert.equal(merged.summary.rows, 3)
    assert.equal(merged.summary.companies_created, 2)
    assert.equal(merged.summary.failed, 1)
    assert.deepEqual(merged.rows.map((row) => row.row), [1, 2, 501])
  })
})
