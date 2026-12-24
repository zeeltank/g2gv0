import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll, kit } from '../../../lib/scaffolds/dom-test-kit'
import { typeInto } from '../../../lib/fields/dom-helpers'
import { mountHelp, text, type Mounted } from '../help-guides/help-test-kit'
import type { DocumentSearchHit } from '../../../services/account'

/**
 * The keeping time of documents on the Document Library's own screens: the small mark "Keeping time over" on a card and on a table row, the line "Keep until {date}" and the mark in the
 * detail, and the filter "Keeping time over" next to the other filters. The server puts `retention_due_on` and `retention_over` on a row only when the organisation has set a keeping time;
 * with an older server, or no keeping time, nothing new may appear anywhere. Nothing is deleted and nobody is told: all of this is only a note.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

// The folder icon of the table and the cards imports a stylesheet; the test runner has no loader for one, and nothing here reads it.
;(require.extensions as Record<string, unknown>)['.css'] = () => undefined

const MARK = 'Keeping time over'

const row = (id: number, over: Record<string, unknown> = {}): DocumentSearchHit =>
  ({
    id, title: `Document ${id}`, document_type: 'offer_letter', category: 'personnel', original_file_name: `Document ${id}.pdf`, mime_type: 'application/pdf', size: 90_000, visibility: 'private',
    processing_status: 'done', source_system: null, document_date: null, created_at: '2026-06-01 10:00:00', owner_id: 28, department_id: null, tags: null, snippet: null, starred: false,
    ...over,
  }) as DocumentSearchHit

/** What the server sends for a document that is past its keeping time, one that is not, and one that is never marked. */
const OVER = { retention_due_on: '2027-06-01', retention_over: true }
const FRESH = { retention_due_on: '2029-06-01', retention_over: false }
const NEVER = { retention_due_on: null, retention_over: false }

const noop = () => undefined
const marks = (root: ParentNode) => Array.from(root.querySelectorAll('[data-keeping-time-over]')) as HTMLElement[]

async function mountTable(documents: DocumentSearchHit[]) {
  const k = await kit()
  const { DocumentTableView } = await import('./document-table-view')
  await k.render(k.h('div', { 'data-test-root': true }, k.h(DocumentTableView, { documents, typeLabel: () => null, downloadingId: null, onOpen: noop, onOpenDetails: noop, onDownload: noop, canDelete: () => false })))
  await k.tick(20)

  return k
}

async function mountGrid(documents: DocumentSearchHit[], size: 'xlarge' | 'large' | 'medium' | 'small' = 'large') {
  const k = await kit()
  const { DocumentCardGrid } = await import('./document-card-grid')
  await k.render(k.h('div', { 'data-test-root': true }, k.h(DocumentCardGrid, { documents, size, typeLabel: () => null, downloadingId: null, onOpen: noop, onOpenDetails: noop, onDownload: noop, canDelete: () => false })))
  await k.tick(20)

  return k
}

const rowOf = (k: Awaited<ReturnType<typeof kit>>, id: number) => k.one(`[data-document-id="${id}"]`) as HTMLElement

/** The markup of an element, with the numbers the framework gives to ids left out, so two mounts of the same thing compare equal. */
const same = (element: HTMLElement) => element.innerHTML.replace(/(:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_)/g, 'ID')

describe('the table', () => {
  it('marks a document whose keeping time is over, and no other, with the words "Keeping time over"', async () => {
    const k = await mountTable([row(1, OVER), row(2, FRESH), row(3, NEVER), row(4)])

    assert.equal(marks(k.w.document).length, 1)
    assert.equal(marks(rowOf(k, 1)).length, 1, 'the mark is on the document that is over')
    assert.equal(text(marks(rowOf(k, 1))[0]), MARK)
    for (const id of [2, 3, 4]) assert.equal(marks(rowOf(k, id)).length, 0, `document ${id} has no mark`)
  })

  it('draws the words of the mark in the normal text colour, not in amber: amber on its own tint measured 1.89 : 1 in a real browser (axe-core), and 4.5 : 1 is needed', async () => {
    const k = await mountTable([row(1, OVER)])
    const classes = marks(rowOf(k, 1))[0].className

    assert.match(classes, /(^|\s)text-foreground(\s|$)/, 'the words are in the normal text colour')
    assert.doesNotMatch(classes, /(^|\s)text-warning(\s|$)/, 'and not in the pale amber')
    assert.match(classes, /(^|\s)border-warning\/60(\s|$)/, 'the amber is kept on the border so the mark still looks like a warning')
  })

  it('shows nothing about keeping time when the server sent nothing: the table is as it was', async () => {
    const k = await mountTable([row(1), row(2, { source_system: 'lms' })])

    assert.equal(marks(k.w.document).length, 0)
    assert.doesNotMatch(text(k.w.document.body), /Keeping time|Keep until/)
  })

  it('reads only a plain true as a mark', async () => {
    const k = await mountTable([row(1, { retention_over: 'true' }), row(2, { retention_over: 1 }), row(3, { retention_over: null })])

    assert.equal(marks(k.w.document).length, 0)
  })

  it('keeps the mark beside the other badge of a document that is also being processed', async () => {
    const k = await mountTable([row(1, { ...OVER, processing_status: 'processing' })])

    assert.match(text(rowOf(k, 1)), /Processing/)
    assert.equal(marks(rowOf(k, 1)).length, 1)
  })

  it('leaves the rest of the row alone: with the mark taken out it is the very row it was', async () => {
    const plain = await mountTable([row(1)])
    const before = same(rowOf(plain, 1))
    await disposeAll()

    const marked = await mountTable([row(1, OVER)])
    const clone = rowOf(marked, 1).cloneNode(true) as HTMLElement
    for (const mark of marks(clone)) mark.remove()

    assert.equal(marks(rowOf(marked, 1)).length, 1, 'there was a mark to take out')
    assert.equal(same(clone), before)
  })
})

describe('the cards', () => {
  it('marks a document whose keeping time is over, and no other, on every size of card', async () => {
    for (const size of ['xlarge', 'large', 'medium', 'small'] as const) {
      const k = await mountGrid([row(1, OVER), row(2, FRESH), row(3, NEVER), row(4)], size)

      assert.equal(marks(k.w.document).length, 1, size)
      assert.equal(marks(rowOf(k, 1)).length, 1, `${size}: the mark is on the document that is over`)
      assert.equal(text(marks(rowOf(k, 1))[0]), MARK, size)
      for (const id of [2, 3, 4]) assert.equal(marks(rowOf(k, id)).length, 0, `${size}: document ${id} has no mark`)
      await disposeAll()
    }
  })

  it('shows nothing about keeping time when the server sent nothing: the cards are as they were', async () => {
    const k = await mountGrid([row(1), row(2, { source_system: 'lms' })])

    assert.equal(marks(k.w.document).length, 0)
    assert.doesNotMatch(text(k.w.document.body), /Keeping time|Keep until/)
  })

  it('reads only a plain true as a mark', async () => {
    const k = await mountGrid([row(1, { retention_over: 'true' }), row(2, { retention_over: 1 })])

    assert.equal(marks(k.w.document).length, 0)
  })

  it('leaves the rest of the card alone: with the mark taken out it is the very card it was', async () => {
    const plain = await mountGrid([row(1)])
    const before = same(rowOf(plain, 1))
    await disposeAll()

    const marked = await mountGrid([row(1, OVER)])
    const clone = rowOf(marked, 1).cloneNode(true) as HTMLElement
    for (const mark of marks(clone)) mark.remove()

    assert.equal(marks(rowOf(marked, 1)).length, 1, 'there was a mark to take out')
    assert.equal(same(clone), before)
  })
})

const detail = (over: Record<string, unknown> = {}) => ({
  id: 101, title: 'Old offer letter', original_file_name: 'Old offer letter.docx', mime_type: 'application/msword', owner_id: 999, current_version: 1, category: 'personnel',
  document_type: null, visibility: 'private', processing_status: 'done', source_system: null, document_date: null, created_at: '2026-06-01 09:00:00', size: 9_000,
  department_id: null, subject: null, summary: null, confidence: null, keywords: null, tags: null, warnings: null, processing_step: 'done', processing_error: null, period_label: null,
  ...over,
})

async function mountDetail(doc: Record<string, unknown> = {}): Promise<Mounted> {
  const { accountService } = await import('../../../services/account')
  mock.method(accountService, 'getDocument', (async () => ({ status: 1, data: detail(doc) })) as never)
  mock.method(accountService, 'getDocumentHistory', (async () => ({ status: 1, data: [] })) as never)
  mock.method(accountService, 'getRelatedDocuments', (async () => ({ status: 1, data: [] })) as never)

  return mountHelp({ author: false }, {}, async (k) => {
    const { DocumentDetailDialog } = await import('./document-detail-dialog')

    return k.h(DocumentDetailDialog, { documentId: 101, typeLabel: () => null, types: { personnel: {}, organization: {} }, onOpenChange: noop, onPreview: noop, onDownload: noop, downloading: false })
  })
}

const dialogText = (m: Mounted) => text(m.k.one('[role="dialog"]'))

describe('the detail', () => {
  it('says "Keep until 1 Jan 2028" and shows the mark for a document whose keeping time is over', async () => {
    const m = await mountDetail({ retention_due_on: '2028-01-01', retention_over: true })

    assert.match(dialogText(m), /Keep until 1 Jan 2028/)
    assert.equal(marks(m.k.one('[role="dialog"]')!).length, 1)
    assert.equal(text(marks(m.k.one('[role="dialog"]')!)[0]), MARK)
  })

  it('says "Keep until" and no mark for a document that still has time', async () => {
    const m = await mountDetail({ retention_due_on: '2029-03-05', retention_over: false })

    assert.match(dialogText(m), /Keep until 5 Mar 2029/)
    assert.equal(marks(m.k.one('[role="dialog"]')!).length, 0)
    assert.doesNotMatch(dialogText(m), new RegExp(MARK))
  })

  it('has no line and no mark for a document that is never marked (one another feature indexed)', async () => {
    const m = await mountDetail({ ...NEVER, source_system: 'lms' })

    assert.doesNotMatch(dialogText(m), /Keep until|Keeping time/)
    assert.equal(m.k.all('[data-keeping-time]').length, 0)
  })

  it('has nothing about keeping time when the server sent nothing: the detail is as it was', async () => {
    const m = await mountDetail()

    assert.doesNotMatch(dialogText(m), /Keep until|Keeping time/)
    assert.equal(m.k.all('[data-keeping-time]').length, 0)
    assert.match(dialogText(m), /Old offer letter/, 'the detail is there')
  })

  it('shows the mark even if the server sent no day, because the server said it is over', async () => {
    const m = await mountDetail({ retention_over: true })

    assert.doesNotMatch(dialogText(m), /Keep until/)
    assert.equal(marks(m.k.one('[role="dialog"]')!).length, 1)
  })

  it('shows no line for a day that is not a day', async () => {
    const m = await mountDetail({ retention_due_on: 'soon', retention_over: false })

    assert.doesNotMatch(dialogText(m), /Keep until/)
  })

  it('keeps its tabs: the same four as always', async () => {
    const m = await mountDetail({ retention_due_on: '2028-01-01', retention_over: true })

    assert.deepEqual(m.k.all('[role="dialog"] > div.flex.shrink-0.gap-1 button').map(text), ['Details', 'Versions', 'Activity', 'Related'])
  })
})

// ── the filter in the library ─────────────────────────────────────────────────────────────────────────────────────────────────────

const FOLDERS = [{ id: 5, name: 'Contracts', parent_id: null, owner_id: 28, department_id: null, visibility: 'private', children: [] }]

/** The Document Library's real screen, with a fake list that answers the way the server does: only the documents that are over when the filter is on. */
async function mountLibrary(documents: DocumentSearchHit[], options: { overOf?: (rows: DocumentSearchHit[]) => DocumentSearchHit[] } = {}) {
  const { accountService } = await import('../../../services/account')
  const asked: Array<Record<string, unknown>> = []
  const overOf = options.overOf ?? ((rows: DocumentSearchHit[]) => rows.filter((candidate) => candidate.retention_over === true))

  mock.method(accountService, 'searchDocuments', (async (_context: unknown, filters: Record<string, unknown> = {}) => {
    asked.push({ ...filters })
    const data = filters.retention === 'over' ? overOf(documents) : documents

    return { status: 1, data, meta: { total: data.length, page: 1, per_page: 24 }, document_types: { personnel: { offer_letter: 'Offer letter' }, organization: {} } }
  }) as never)
  mock.method(accountService, 'getFolderTree', (async () => ({ status: 1, data: FOLDERS })) as never)
  mock.method(accountService, 'getRecentDocuments', (async () => ({ status: 1, data: [] })) as never)
  mock.method(accountService, 'getStarredDocuments', (async () => ({ status: 1, data: [] })) as never)

  const { organizationService } = await import('../../../services/organization')
  mock.method(organizationService, 'getDepartmentsManagement', (async () => ({ departments: [] })) as never)

  const m = await mountHelp({ author: false }, {}, async (k) => {
    const { DocumentLibraryView } = await import('./document-library-view')

    return k.h(DocumentLibraryView, {})
  })

  return { m, asked }
}

const filterButton = (m: Mounted) => m.k.all('button').find((button) => text(button) === MARK) ?? null
const toggle = async (m: Mounted) => {
  await m.k.click(filterButton(m)!)
  await m.k.tick(60)
  await m.k.tick(60)
}
const titles = (m: Mounted) => m.k.all('[data-document-id]').map((el) => text(el.querySelector('h3, span.truncate') ?? el))

describe('the filter "Keeping time over"', () => {
  it('is offered next to the other filters when the server sends the keeping time, and is off to begin with', async () => {
    const { m } = await mountLibrary([row(1, OVER), row(2, FRESH)])

    const button = filterButton(m)
    assert.ok(button, 'the filter is there')
    assert.equal(button.getAttribute('aria-pressed'), 'false')
    assert.equal(m.k.all('[data-document-id]').length, 2, 'every document is listed to begin with')
    assert.ok(m.k.one('input[aria-label="Search documents"]'), 'and the other filters are still there')
  })

  it('narrows the list to the documents that are over, in every folder, by asking the server for `retention=over`', async () => {
    const { m, asked } = await mountLibrary([row(1, OVER), row(2, FRESH)])
    assert.equal(asked.at(-1)!.retention, undefined, 'nothing is narrowed to begin with')
    assert.equal(asked.at(-1)!.folder_id, 0, 'and the list is the top folder, as it always was')

    await toggle(m)

    assert.equal(asked.at(-1)!.retention, 'over')
    assert.equal(asked.at(-1)!.folder_id, undefined, 'a document past its keeping time is wanted wherever it sits')
    assert.equal(filterButton(m)!.getAttribute('aria-pressed'), 'true')
    assert.deepEqual(m.k.all('[data-document-id]').map((el) => el.getAttribute('data-document-id')), ['1'])
    assert.equal(marks(m.k.one('[data-document-id="1"]')!).length, 1, 'and the document shows its mark')
  })

  it('puts the list back when it is turned off, and the request is the one it always was', async () => {
    const { m, asked } = await mountLibrary([row(1, OVER), row(2, FRESH)])
    const before = asked.length
    await toggle(m)
    await toggle(m)

    assert.equal(filterButton(m)!.getAttribute('aria-pressed'), 'false')
    assert.equal(m.k.all('[data-document-id]').length, 2)
    assert.ok(asked.length > before)
    assert.equal(asked.at(-1)!.retention, undefined)
    assert.equal(asked.at(-1)!.folder_id, 0)
    assert.deepEqual(Object.keys(asked.at(-1)!).filter((key) => asked.at(-1)![key] !== undefined).sort(), Object.keys(asked[0]!).filter((key) => asked[0]![key] !== undefined).sort(), 'the same filters as the first request')
  })

  it('leaves the folders out while it is on, because it looks across all of them', async () => {
    const { m } = await mountLibrary([row(1, OVER), row(2, FRESH)])
    // The tiles of the grid are the children of one list: a folder first, then each document.
    const tiles = (): number => m.k.one('[data-document-id]')?.parentElement?.children.length ?? 0
    assert.equal(tiles(), 3, 'the folder and the two documents to begin with')

    await toggle(m)
    assert.equal(tiles(), 1, 'only the document that is over: no folder tile is left among the results')
    assert.match(text(m.k.w.document.body), /Contracts/, 'the folder is still in the tree of the left rail, which is not the list')

    await toggle(m)
    assert.equal(tiles(), 3, 'and they come back when the filter is turned off')
  })

  it('leaves a typed word’s own choice of "Everywhere" or "This folder" to the person, and sends the filter along with it', async () => {
    const { m, asked } = await mountLibrary([row(1, OVER), row(2, FRESH)])
    await toggle(m)

    await typeInto(m.k, m.k.one('input[aria-label="Search documents"]')!, 'offer')
    await m.k.tick(450)
    await m.k.tick(60)
    assert.equal(asked.at(-1)!.q, 'offer')
    assert.equal(asked.at(-1)!.retention, 'over', 'the filter goes with the word')
    assert.equal(asked.at(-1)!.folder_id, undefined, 'a word is searched everywhere to begin with')

    await m.k.click(m.k.withText('This folder')!)
    await m.k.tick(60)
    await m.k.tick(60)
    assert.equal(asked.at(-1)!.retention, 'over')
    assert.equal(asked.at(-1)!.folder_id, 0, 'and "This folder" is still the person’s to choose')
  })

  it('is not offered, and nothing is asked differently, when the server sends no keeping time: nothing new on screen', async () => {
    const { m, asked } = await mountLibrary([row(1), row(2, { source_system: 'lms' })])

    assert.ok(filterButton(m) === null)
    assert.doesNotMatch(text(m.k.w.document.body), /Keeping time|Keep until/)
    for (const filters of asked) assert.equal(filters.retention, undefined)
    assert.equal(m.k.all('[data-document-id]').length, 2)
  })

  it('is not offered for a list where nothing carries the keeping time, even though some other request might', async () => {
    const { m } = await mountLibrary([row(1, { retention_due_on: '2028-01-01' })])

    assert.ok(filterButton(m) === null, 'a day alone, with no word on whether it is over, is not a keeping time on the row')
  })

  it('stays when no document is over, says so in plain words, and does not ask a person to upload', async () => {
    const { m } = await mountLibrary([row(1, FRESH), row(2, NEVER)])
    await toggle(m)

    const body = text(m.k.w.document.body)
    assert.match(body, /No document is past its keeping time/)
    assert.match(body, /Turn off “Keeping time over” to see every document again\./)
    assert.doesNotMatch(body, /Upload your first document/)
    assert.ok(m.k.withText('Upload a document') === null, 'no button to upload from an empty filter')
    assert.ok(filterButton(m), 'the filter can be turned off again')

    await toggle(m)
    assert.equal(m.k.all('[data-document-id]').length, 2)
    assert.doesNotMatch(text(m.k.w.document.body), /No document is past its keeping time/)
  })

  it('is not offered in Recent, where the filter would mean nothing', async () => {
    const { m } = await mountLibrary([row(1, OVER)])
    assert.ok(filterButton(m), 'it is offered in the library')

    await m.k.click(m.k.all('button').find((button) => text(button) === 'Recent')!)
    await m.k.tick(80)
    assert.ok(filterButton(m) === null)
  })

  it('has a name a person can read and a height a thumb can reach', async () => {
    const { m } = await mountLibrary([row(1, OVER)])
    const button = filterButton(m)!

    assert.equal(text(button), MARK)
    assert.match(button.className, /(^|\s)min-h-10(\s|$)/)
    assert.equal(button.getAttribute('type'), 'button')
  })
})

describe('the search request', () => {
  const asks = async (filters: Record<string, unknown>) => {
    const { apiClient } = await import('../../../services/core')
    const { accountService } = await import('../../../services/account')
    const calls: Array<{ path: string; params: Record<string, string> }> = []
    mock.method(apiClient, 'get', (async (path: string, params: Record<string, string>) => {
      calls.push({ path, params })

      return { status: 1, data: [], meta: { total: 0, page: 1, per_page: 24 }, document_types: { personnel: {}, organization: {} } }
    }) as never)

    await accountService.searchDocuments({ token: 't' } as never, filters as never)

    return calls[0]
  }

  it('sends `retention=over` when the filter is on', async () => {
    const call = await asks({ retention: 'over', folder_id: 0, page: 1 })

    assert.equal(call.path, '/documents')
    assert.equal(call.params.retention, 'over')
  })

  it('sends nothing at all about it when the filter is off: the request is the one it always was', async () => {
    const call = await asks({ retention: undefined, folder_id: 0, page: 1 })

    assert.equal('retention' in call.params, false)
    assert.equal(call.params.folder_id, '0')
  })
})
