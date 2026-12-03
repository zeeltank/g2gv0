import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  INGESTION_FILE_ACCEPT,
  INGESTION_FILE_EXTENSIONS,
  INGESTION_MAX_FILE_BYTES,
  validateIngestionFile,
} from './ingestion-files'

describe('Ingestion file format rules', () => {
  it('accepts csv, xls and all expanded document, spreadsheet, presentation, web, data and email formats', () => {
    for (const ext of INGESTION_FILE_EXTENSIONS) {
      assert.equal(
        validateIngestionFile({ name: `sample.${ext.toUpperCase()}`, size: 1024 }),
        null,
        `expected .${ext} to be accepted`,
      )
      assert.ok(INGESTION_FILE_ACCEPT.includes(`.${ext}`), `accept string should include .${ext}`)
    }
    assert.ok(INGESTION_FILE_EXTENSIONS.includes('csv'))
    assert.ok(INGESTION_FILE_EXTENSIONS.includes('xls'))
    assert.ok(INGESTION_FILE_EXTENSIONS.includes('pptx'))
    assert.ok(INGESTION_FILE_EXTENSIONS.includes('json'))
    assert.ok(INGESTION_FILE_EXTENSIONS.includes('eml'))
  })

  it('rejects unsupported extensions and oversized files with clear messages', () => {
    const exeMsg = validateIngestionFile({ name: 'app.exe', size: 100 })
    assert.ok(exeMsg && exeMsg.includes('Unsupported file type'))

    const bigMsg = validateIngestionFile({ name: 'leads.csv', size: INGESTION_MAX_FILE_BYTES + 1 })
    assert.ok(bigMsg && bigMsg.includes('larger than 20MB'))
  })
})
