import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { neutraliseFormula, toCsv, toQuotedCsv } from './export-csv'

/**
 * The shared CSV file builder. What matters here is what a person is protected from: a spreadsheet that runs a cell's text as a formula. A custom field's answer is
 * free text written by whoever filled the form in, so a file that holds it has to be safe to open in Excel.
 */

const STARTS = ['=', '+', '-', '@', '\t', '\r']

describe('neutraliseFormula', () => {
  it('puts an apostrophe in front of text that starts with a character a spreadsheet reads as a formula', () => {
    for (const start of STARTS) {
      assert.equal(neutraliseFormula(`${start}1+1`), `'${start}1+1`, JSON.stringify(start))
    }
    assert.equal(neutraliseFormula('=HYPERLINK("http://example.test","click")'), '\'=HYPERLINK("http://example.test","click")')
  })

  it('leaves everything else exactly as it is, including those characters further in', () => {
    for (const text of ['', 'Ravi Patel', 'a=b', '1+1', 'Ravi - Patel', 'name@example.test', ' =1+1', "'=already", '0987654321']) {
      assert.equal(neutraliseFormula(text), text, JSON.stringify(text))
    }
  })
})

describe('toQuotedCsv', () => {
  it('quotes every cell, doubles a quote inside it, and ends lines with CRLF', () => {
    const csv = toQuotedCsv(['Name', 'Note'], [['Ravi', 'said "hi"'], ['Mina', 'one, two']])
    assert.equal(csv, '"Name","Note"\r\n"Ravi","said ""hi"""\r\n"Mina","one, two"')
  })

  it('makes a cell that starts like a formula safe, in the header line and in the body, before it is quoted', () => {
    const csv = toQuotedCsv(['=Header'], [['=HYPERLINK("http://example.test","x")'], ['+91 98765 43210'], ['-5'], ['@SUM(A1)']])
    assert.equal(csv.split('\r\n')[0], '"\'=Header"')
    assert.equal(csv.split('\r\n')[1], '"\'=HYPERLINK(""http://example.test"",""x"")"')
    assert.equal(csv.split('\r\n')[2], '"\'+91 98765 43210"')
    assert.equal(csv.split('\r\n')[3], '"\'-5"')
    assert.equal(csv.split('\r\n')[4], '"\'@SUM(A1)"')
  })

  it('writes a missing value as an empty cell, and a number as its text', () => {
    assert.equal(toQuotedCsv(['A', 'B', 'C'], [[null, undefined, 42]]), '"A","B","C"\r\n"","","42"')
  })

  it('writes a header only when there are no rows', () => {
    assert.equal(toQuotedCsv(['A', 'B'], []), '"A","B"')
  })
})

describe('toCsv (the shared builder that quotes only when it has to)', () => {
  it('is safe in the same way', () => {
    const csv = toCsv([{ name: '=1+1', note: 'plain' }], [
      { label: 'Name', value: (row) => row.name },
      { label: 'Note', value: (row) => row.note },
    ])
    assert.equal(csv, "Name,Note\n'=1+1,plain")
  })

  it('quotes a cell with a comma, a quote or a line break, and one that became unsafe is not quoted for that', () => {
    const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'line\nbreak', d: '@x' }], [
      { label: 'A', value: (row) => row.a },
      { label: 'B', value: (row) => row.b },
      { label: 'C', value: (row) => row.c },
      { label: 'D', value: (row) => row.d },
    ])
    assert.equal(csv, 'A,B,C,D\n"x,y","say ""hi""","line\nbreak",\'@x')
  })
})
