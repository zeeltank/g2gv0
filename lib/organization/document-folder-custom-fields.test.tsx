import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'

function read(path: string): string {
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
}

describe('Document folder custom fields', () => {
  it('wires the shared field section and validation into both existing folder-create forms', () => {
    for (const path of [
      'components/domain/documents/my-department-documents.tsx',
      'components/domain/documents/department-documents-tab.tsx',
    ]) {
      const source = read(path)
      assert.match(source, /useCustomFields/)
      assert.match(source, /CustomFieldsSection/)
      assert.match(source, /entity: ['"]document_folders['"]/)
      assert.match(source, /custom\.validate\(\)/)
      assert.match(source, /custom\.payload/)
      assert.match(source, /SearchableSelect/)
    }

    const service = read('services/account/index.ts')
    assert.match(service, /createFolder:[\s\S]*customFields/)
    assert.match(service, /createFolderForDepartment:[\s\S]*customFields/)
    assert.match(service, /custom_fields: customFields/)
  })
})
