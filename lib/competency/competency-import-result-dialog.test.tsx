import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { normalizeImportResult, type ImportOutcome } from './competency-import'

/**
 * The import result dialog, rendered for real and clicked (QF26). The inputs are the shapes that crashed it: the server's `{created, skipped, skipped_rows, errors}` run
 * through `normalizeImportResult`, an older counts-only answer, and a result with nothing to say.
 */

afterEach(disposeAll)

async function mount(outcome: ImportOutcome | null) {
  const k = await kit()
  const { CompetencyImportResultDialog } = await import('../../components/domain/competency/competency-import-result-dialog')
  const flags = { closed: 0 }
  await k.render(k.h(CompetencyImportResultDialog, { outcome, onClose: () => { flags.closed++ } }))
  const text = () => k.bodyText().replace(/\s+/g, ' ').trim()
  return { k, flags, text }
}

const MIXED = normalizeImportResult({
  created: 197, skipped: 2,
  skipped_rows: [{ row: 2, name: 'Negotiation', reason: 'Already in the library.' }, { row: 9, name: 'Coaching', reason: 'Already in the library.' }],
  errors: [{ row: 5, reason: 'Name is required.' }],
}, ['Sub Category', 'Proficiency Scale'])

describe('import result dialog', () => {
  it('names the sentence, every skipped and rejected row with its reason, and the columns that were not imported', async () => {
    const { k, text } = await mount(MIXED)
    assert.match(text(), /Import finished/)
    assert.match(text(), /197 imported, 2 already in the library, 1 rejected\./)
    assert.match(text(), /Rows already in the library were left untouched/)
    const rows = k.all('[data-testid="import-detail-row"]').map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
    assert.deepEqual(rows, [
      '2NegotiationSkipped · Already in the library.',
      '5—Rejected · Name is required.',
      '9CoachingSkipped · Already in the library.',
    ])
    assert.match((k.one('[data-testid="import-ignored-columns"]')?.textContent ?? ''), /Columns not imported: Sub Category, Proficiency Scale\./)
    assert.match(text(), /stores a competency's name, code, description and category/)
    assert.match(text(), /Row 1 is the first competency under the header row/)
  })

  it('THE CRASH: an older server that sends only counts opens the dialog with the numbers and no list - it does not throw', async () => {
    const { k, text } = await mount(normalizeImportResult({ created: 3, skipped: 2, errors: [] }))
    assert.match(text(), /3 imported, 2 already in the library\./)
    assert.equal(k.all('[data-testid="import-detail-row"]').length, 0)
  })

  it('"imported" is the server\'s `created`, not a field it never sent (it used to read 0)', async () => {
    const { text } = await mount(normalizeImportResult({ created: 42, skipped: 1, skipped_rows: [{ row: 1, name: 'A' }] }))
    assert.match(text(), /42 imported/)
  })

  it('a clean import with nothing ignored shows no dialog', async () => {
    const { k } = await mount(normalizeImportResult({ created: 10, skipped: 0, skipped_rows: [], errors: [] }))
    assert.equal(k.all('[role="dialog"]').length, 0)
  })

  it('a clean import that ignored columns still says which', async () => {
    const { k, text } = await mount(normalizeImportResult({ created: 10, skipped: 0, errors: [] }, ['Owner team']))
    assert.ok(k.all('[role="dialog"]').length > 0)
    assert.match(text(), /10 imported\./)
    assert.match((k.one('[data-testid="import-ignored-columns"]')?.textContent ?? ''), /Owner team/)
  })

  it('no result yet: nothing', async () => {
    const { k } = await mount(null)
    assert.equal(k.all('[role="dialog"]').length, 0)
  })

  it('450 listed rows: the first 200 are shown and the rest are counted', async () => {
    const skipped_rows = Array.from({ length: 450 }, (_, i) => ({ row: i + 1, name: `Name ${i + 1}`, reason: 'Already in the library.' }))
    const { k } = await mount(normalizeImportResult({ created: 0, skipped: 450, skipped_rows, errors: [] }))
    assert.equal(k.all('[data-testid="import-detail-row"]').length, 200)
    assert.equal((k.one('[data-testid="import-hidden"]')?.textContent ?? '').replace(/\s+/g, ' ').trim(), 'Showing the first 200 of 450 rows.')
  })

  it('Done closes it', async () => {
    const { k, flags } = await mount(MIXED)
    await k.click(k.withText('Done')!)
    assert.equal(flags.closed, 1)
  })
})
