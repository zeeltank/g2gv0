import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { zipSync, strToU8 } from 'fflate'
import { cellText, readCustomerFile, sheetToTable } from './outreach-import-file'

/** Reading a customer-list file: a CSV, or an Excel workbook (.xlsx) made here from its XML parts, so no binary fixture is kept. */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** A one-sheet workbook. A cell is text, or a number (stored as a number, the way Excel stores a phone number typed without quotes). */
function xlsx(rows: Array<Array<string | number | null>>, sheetName = 'Customers'): File {
  const col = (i: number) => String.fromCharCode(65 + i)
  const sheet = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => (v === null ? '' : typeof v === 'number'
    ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>`
    : `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('')
  const files = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`),
  }
  return new File([zipSync(files) as BlobPart], 'customers.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

describe('a spreadsheet cell as text', () => {
  it('keeps a phone number whole, writes a date as a date, and tidies text', () => {
    assert.equal(cellText(9876543210), '9876543210')
    assert.equal(cellText(919876543210), '919876543210')
    assert.equal(cellText(12.5), '12.5')
    assert.equal(cellText(new Date('2026-12-08T00:00:00Z')), '2026-12-08')
    assert.equal(cellText(null), '')
    assert.equal(cellText(true), 'true')
    assert.equal(cellText('  Meera\nPatel '), 'Meera Patel')
  })

  it('drops empty rows and makes every row as wide as the widest', () => {
    assert.deepEqual(sheetToTable([['Company', 'Email'], [null, null], ['A'], ['B', 'b@b.org', 'extra']]), [['Company', 'Email', ''], ['A', '', ''], ['B', 'b@b.org', 'extra']])
  })
})

describe('reading the file a person picked', () => {
  it('reads a CSV', async () => {
    const table = await readCustomerFile(new File(['Company,Email\nA,a@a.org\n'], 'list.csv', { type: 'text/csv' }))
    assert.deepEqual(table, [['Company', 'Email'], ['A', 'a@a.org']])
  })

  it('reads the first sheet of an Excel workbook, with a phone number typed as a number', async () => {
    const table = await readCustomerFile(xlsx([['Company', 'Person name', 'Mobile'], ['Riverdale School', 'Meera Patel', 9876543210], ['Lakeside Academy', null, null], [null, null, null]]))
    assert.deepEqual(table, [['Company', 'Person name', 'Mobile'], ['Riverdale School', 'Meera Patel', '9876543210'], ['Lakeside Academy', '', '']])
  })

  it('says in words what to do with an old .xls, a file that is not a spreadsheet, and a broken workbook', async () => {
    await assert.rejects(readCustomerFile(new File(['x'], 'old.xls')), /Old Excel files \(\.xls\) cannot be read.*Save As/)
    await assert.rejects(readCustomerFile(new File(['x'], 'photo.png')), /Choose a CSV or an Excel \(\.xlsx\) file/)
    await assert.rejects(readCustomerFile(new File(['not a zip'], 'broken.xlsx')), /could not be read.*save it again as \.xlsx/)
  })
})
