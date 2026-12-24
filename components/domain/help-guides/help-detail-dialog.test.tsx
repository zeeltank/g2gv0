import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll } from '../../../lib/scaffolds/dom-test-kit'
import { entry, mountHelp, text, type Mounted, type World } from './help-test-kit'

/**
 * The Document Library's REAL detail dialog with the Help guide tab: who gets it, on which documents, and who may replace the file of a guide they did not upload. The
 * rest of the dialog is not under test here; it is the existing component, and what these pin first is that the tab is the only addition.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const detail = (over: Record<string, unknown> = {}) => ({
  id: 101, title: 'Create a task', original_file_name: 'Create a task.pdf', mime_type: 'application/pdf', owner_id: 999, current_version: 2, category: 'organization',
  document_type: null, visibility: 'organization', processing_status: 'done', source_system: null, document_date: null, created_at: '2026-12-01 09:00:00', size: 90_000,
  department_id: null, subject: null, summary: null, confidence: null, keywords: null, tags: null, warnings: null, processing_step: 'done', processing_error: null, period_label: null,
  ...over,
})

async function mountDialog(world: World, doc: Record<string, unknown> = {}) {
  const { accountService } = await import('../../../services/account')
  mock.method(accountService, 'getDocument', (async () => ({ status: 1, data: detail(doc) })) as never)
  mock.method(accountService, 'getDocumentHistory', (async () => ({ status: 1, data: [] })) as never)
  mock.method(accountService, 'getRelatedDocuments', (async () => ({ status: 1, data: [] })) as never)

  return mountHelp(world, {}, async (k) => {
    const { DocumentDetailDialog } = await import('../documents/document-detail-dialog')

    return k.h(DocumentDetailDialog, {
      documentId: 101, typeLabel: () => null, types: { personnel: {}, organization: {} }, onOpenChange: () => undefined, onPreview: () => undefined, onDownload: () => undefined, downloading: false,
    })
  })
}

const tabs = (m: Mounted) => m.k.all('[role="dialog"] > div.flex.shrink-0.gap-1 button').map(text)
const tab = (m: Mounted, name: string) => m.k.all('[role="dialog"] button').find((b) => text(b) === name)

describe('the detail dialog with the Help guide tab', () => {
  it('has the four tabs it always had for a person who cannot place guides, and never asks the insights endpoint', async () => {
    const m = await mountDialog({ author: false })

    assert.deepEqual(tabs(m), ['Details', 'Versions', 'Activity', 'Related'])
    assert.equal(m.calls.filter((c) => c.path === '/insights').length, 0)
  })

  it('adds a Help guide tab for a person who can place guides, on a PDF', async () => {
    const m = await mountDialog({ author: true, entries: [] })

    assert.deepEqual(tabs(m), ['Details', 'Versions', 'Activity', 'Related', 'Help guide'])
    await m.k.click(tab(m, 'Help guide')!)
    await m.k.tick(80)
    assert.match(text(m.k.one('[role="dialog"]')), /Not a Help guide yet/)
  })

  it('adds nothing on a document that is not a PDF', async () => {
    const m = await mountDialog({ author: true }, { mime_type: 'application/msword', original_file_name: 'Notes.doc' })

    assert.deepEqual(tabs(m), ['Details', 'Versions', 'Activity', 'Related'])
  })

  it('lets an editor of a guide upload a new version of its file though they did not upload it, and nobody else', async () => {
    const guide = entry(1, { document_id: 101, can_edit: true })
    const editor = await mountDialog({ author: true, entries: [guide] })
    await editor.k.click(tab(editor, 'Versions')!)
    await editor.k.tick(80)
    assert.match(text(editor.k.one('[role="dialog"]')), /Replace this file, keeping every earlier version/)
    await disposeAll()

    const reader = await mountDialog({ author: false, entries: [guide] })
    await reader.k.click(tab(reader, 'Versions')!)
    await reader.k.tick(80)
    assert.doesNotMatch(text(reader.k.one('[role="dialog"]')), /Replace this file/)
    await disposeAll()

    // An author with no Help entry on this document is not an owner of it either: nothing changes for a document that is not a guide.
    const unrelated = await mountDialog({ author: true, entries: [entry(2, { document_id: 555, can_edit: true })] })
    await unrelated.k.click(tab(unrelated, 'Versions')!)
    await unrelated.k.tick(80)
    assert.doesNotMatch(text(unrelated.k.one('[role="dialog"]')), /Replace this file/)
  })
})
