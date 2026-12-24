import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { pdfFileName } from './pdf-file-name'

describe('the name a downloaded PDF is saved under', () => {
  it('keeps the random code the system makes without a series exactly as it is', () => {
    assert.equal(pdfFileName('invoice', 'INV-AB12CD34', '7'), 'invoice-INV-AB12CD34.pdf')
    assert.equal(pdfFileName('quote', 'QT-AB12CD34', '7'), 'quote-QT-AB12CD34.pdf')
  })

  it('turns the slashes of a numbered series into dashes, as the server does for its own copy', () => {
    assert.equal(pdfFileName('invoice', 'INV/2026-27/00042', '7'), 'invoice-INV-2026-27-00042.pdf')
    assert.equal(pdfFileName('quote', 'QT/2026-27/00001', '7'), 'quote-QT-2026-27-00001.pdf')
  })

  it('makes one dash of any run of characters a file name cannot hold', () => {
    assert.equal(pdfFileName('invoice', 'INV \\ 2026 : 27 * 1', '7'), 'invoice-INV-2026-27-1.pdf')
    assert.equal(pdfFileName('invoice', 'A//B', '7'), 'invoice-A-B.pdf')
  })

  it('falls back to the id of the record when the document has no number', () => {
    assert.equal(pdfFileName('invoice', null, '15'), 'invoice-15.pdf')
    assert.equal(pdfFileName('quote', undefined, '15'), 'quote-15.pdf')
  })
})
