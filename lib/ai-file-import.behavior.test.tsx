import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'
import type { AiFileImportApi, FilePreview, PreviewRow } from '@/services/signals/ai-signals'
import type { ReceivedPage, ReceivedSignal, SignalsReceivedApi } from '@/services/signals/signals-received'

const row = (n: number, status: PreviewRow['status'], over: Partial<PreviewRow> = {}): PreviewRow => ({
  index: n - 2, row: n, company: `School ${n}`, title: `Signal ${n}`, summary: `Summary ${n}`, location: 'Pune', published: '2026-11-25', provider: 'claude',
  source_url: `https://x.test/${n}`, status, reason_code: null, reason: status === 'rejected' ? 'The date is not a calendar day.' : null, hint: null, notes: [], formula_cells: [], duplicate_of: null, ...over,
})

const preview = (rows: PreviewRow[]): FilePreview => {
  const count = (s: PreviewRow['status']) => rows.filter((r) => r.status === s).length
  return {
    delivery_id: 7, status: 'preview', filename: 'run.csv', provider: 'claude', received_at: null, expires_at: null, rows,
    summary: { total: rows.length, valid: count('valid'), duplicate: count('duplicate'), rejected: count('rejected'), review: count('review'), importable: count('valid') + count('review') },
  }
}

function fakeFiles(p: FilePreview, failPreview?: string) {
  const calls: string[] = []
  const api: AiFileImportApi = {
    preview: async (provider, file) => { calls.push(`preview:${provider}:${file.name}`); if (failPreview) throw new Error(failPreview); return { status: 1, message: 'ok', data: p } },
    getPreview: async () => ({ status: 1, data: p }),
    confirm: async (provider, id) => { calls.push(`confirm:${provider}:${id}`); return { status: 1, message: 'Import finished: 1 new, 0 updated, 0 duplicate, 1 rejected.', data: { id, status: 'partial' } as never } },
    cancel: async (provider, id) => { calls.push(`cancel:${provider}:${id}`); return { status: 1, message: 'cancelled' } },
    deliveries: async () => ({ status: 1, data: [] }),
    delivery: async () => { throw new Error('unused') },
  }
  return { api, calls }
}

async function mountFile(api: AiFileImportApi) {
  const k = await kit()
  const { AiFileImport } = await import('@/components/domain/signals/ai-file-import')
  await k.render(k.h(AiFileImport, { provider: 'claude', label: 'Claude', files: api }))
  return k
}

async function pick(k: Awaited<ReturnType<typeof kit>>, name: string, size = 100) {
  const input = k.one('[data-testid="file-input-claude"]') as HTMLInputElement
  const file = new k.w.File([new Uint8Array(size)], name)
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await k.act(async () => { input.dispatchEvent(new k.w.Event('change', { bubbles: true })) })
  await k.tick(5)
}

describe('uploading a signal file on a provider card', () => {
  afterEach(disposeAll)

  it('checks the file type and size before sending anything', async () => {
    const { validateAiFile } = await import('@/components/domain/signals/ai-file-import')
    assert.equal(validateAiFile({ name: 'a.json', size: 10 }), null)
    assert.equal(validateAiFile({ name: 'a.XLSX', size: 10 }), null)
    assert.match(validateAiFile({ name: 'a.pdf', size: 10 }) ?? '', /Unsupported/)
    assert.match(validateAiFile({ name: 'a.csv', size: 0 }) ?? '', /empty/)
    assert.match(validateAiFile({ name: 'a.csv', size: 6 * 1024 * 1024 }) ?? '', /larger/)
  })

  it('an unsupported file shows an error and is never uploaded', async () => {
    const { api, calls } = fakeFiles(preview([row(2, 'valid')]))
    const k = await mountFile(api)
    await pick(k, 'notes.pdf')
    assert.match(k.one('[data-testid="file-error-claude"]')?.textContent ?? '', /Unsupported file type/)
    assert.deepEqual(calls, [])
  })

  it('shows the chosen file, then a preview with counts and reasons, and imports nothing by itself', async () => {
    const { api, calls } = fakeFiles(preview([row(2, 'valid'), row(3, 'duplicate', { reason: 'Already in G2G.' }), row(4, 'rejected'), row(5, 'review', { notes: ['Evidence was downgraded.'] })]))
    const k = await mountFile(api)
    await pick(k, 'run.csv', 2048)
    assert.deepEqual(calls, ['preview:claude:run.csv'], 'only the preview was requested')
    const summary = k.one('[data-testid="preview-summary"]')!.textContent!
    assert.match(summary, /Total rows4/)
    assert.match(summary, /Valid signals1/)
    assert.match(summary, /Duplicates1/)
    assert.match(summary, /Rejected1/)
    assert.match(summary, /Needs review1/)
    assert.equal(k.one('[data-testid="preview-status-4"]')?.textContent, 'Rejected')
    assert.match(k.one('[data-testid="preview-row-4"]')!.textContent!, /The date is not a calendar day/)
    await k.click(k.one('[aria-label="Details of row 5"]')!)
    assert.match(k.one('[data-testid="preview-detail-5"]')!.textContent!, /Evidence was downgraded/)
    assert.equal(k.one('[data-testid="preview-import"]')?.textContent, 'Import 2 signals')
    assert.ok(!calls.some((c) => c.startsWith('confirm')))
  })

  it('Cancel discards the preview and imports nothing', async () => {
    const { api, calls } = fakeFiles(preview([row(2, 'valid')]))
    const k = await mountFile(api)
    await pick(k, 'run.csv')
    await k.click(k.one('[data-testid="preview-cancel"]')!)
    await k.tick(5)
    assert.deepEqual(calls, ['preview:claude:run.csv', 'cancel:claude:7'])
    assert.equal(k.one('[data-testid="preview-dialog"]'), null)
  })

  it('Import is disabled when no row can be imported', async () => {
    const { api } = fakeFiles(preview([row(2, 'rejected'), row(3, 'duplicate')]))
    const k = await mountFile(api)
    await pick(k, 'run.csv')
    assert.equal(k.one('[data-testid="preview-import"]')?.hasAttribute('disabled'), true)
  })

  it('Import sends the confirmation once and reports the real result', async () => {
    const { api, calls } = fakeFiles(preview([row(2, 'valid'), row(3, 'rejected')]))
    const k = await mountFile(api)
    await pick(k, 'run.csv')
    await k.click(k.one('[data-testid="preview-import"]')!)
    await k.tick(5)
    assert.deepEqual(calls, ['preview:claude:run.csv', 'confirm:claude:7'])
    assert.match(k.one('[data-testid="file-result-claude"]')!.textContent!, /1 new, 0 updated, 0 duplicate, 1 rejected/)
    assert.equal(k.one('[data-testid="preview-dialog"]'), null)
  })

  it('a refused file shows the server reason', async () => {
    const { api } = fakeFiles(preview([]), 'The first row is missing the source link.')
    const k = await mountFile(api)
    await pick(k, 'bad.csv')
    assert.match(k.one('[data-testid="file-error-claude"]')!.textContent!, /missing the source link/)
    assert.equal(k.one('[data-testid="preview-dialog"]'), null)
  })
})

const signal = (over: Partial<ReceivedSignal> = {}): ReceivedSignal => ({
  key: 'd1-0', workspace: 'llm', status: 'imported', status_label: 'Imported', company: 'Sunrise School', title: 'Comparing ERP vendors', summary: 'The school is comparing ERP vendors.',
  provider: 'claude', badge: 'LLM · Claude', published_at: '2026-11-25', received_at: '2026-11-27T04:30:00Z', imported_at: null, location: null, score: null,
  context_status: 'unassigned', evidence: { available: true, level: 'search_snippet', claim: 'inference', url: 'https://x.test/a' }, source_url: 'https://x.test/a', reason: null,
  opportunity_id: 9, delivery_id: 1, delivery_ref: 'run.csv', via: 'file', ...over,
})

const page = (items: ReceivedSignal[]): ReceivedPage => ({ items, page: 1, per_page: 10, total: items.length, counts: { imported: items.length, duplicate: 0, rejected: 0, needs_review: 0 }, truncated: false, note: null })

describe('Signals Received', () => {
  afterEach(disposeAll)

  async function mountReceived(items: ReceivedSignal[], workspace: 'llm' | 'social' = 'llm') {
    const queries: unknown[] = []
    const api: SignalsReceivedApi = { list: async (w, q) => { queries.push([w, q]); return { status: 1, data: page(items) } } }
    const k = await kit()
    const { SignalsReceived } = await import('@/components/domain/signals/signals-received')
    await k.render(k.h(SignalsReceived, { workspace, service: api, loadDetail: async () => { throw new Error('offline') } }))
    await k.tick(5)
    return { k, queries }
  }

  it('shows each signal with its provider badge, both dates, and nothing invented', async () => {
    const { k } = await mountReceived([signal(), signal({ key: 'd1-1', status: 'rejected', status_label: 'Rejected', company: null, published_at: null, opportunity_id: null, reason: { code: 'invalid_date', text: 'The date is not a calendar day.', hint: 'Write dates as YYYY-MM-DD.' } })])
    const cards = k.all('[data-testid^="received-d1"]')
    assert.equal(cards.length, 2)
    assert.match(cards[0].textContent!, /LLM · Claude/)
    assert.match(cards[0].textContent!, /Published25 Nov 2026/)
    assert.match(cards[1].textContent!, /Organisation not named/)
    assert.match(cards[1].textContent!, /Published.*Not available/)
    assert.match(cards[1].textContent!, /Write dates as YYYY-MM-DD/)
  })

  it('every filter goes to the server together, and the list is not filtered in the browser', async () => {
    const { k, queries } = await mountReceived([signal()])
    const set = async (testid: string, value: string) => {
      const el = k.one(`[data-testid="${testid}"]`) as HTMLSelectElement | HTMLInputElement
      const proto = el instanceof k.w.HTMLSelectElement ? k.w.HTMLSelectElement.prototype : k.w.HTMLInputElement.prototype
      await k.act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new k.w.Event(el instanceof k.w.HTMLSelectElement ? 'change' : 'input', { bubbles: true })) })
    }
    await set('received-filter-provider', 'gemini')
    await set('received-filter-range', '30')
    await set('received-filter-status', 'rejected')
    await set('received-filter-search', 'sunrise')
    await k.tick(450)
    const last = queries[queries.length - 1] as [string, Record<string, unknown>]
    assert.equal(last[0], 'llm')
    assert.deepEqual({ provider: last[1].provider, range: last[1].range, status: last[1].status, search: last[1].search }, { provider: 'gemini', range: '30', status: 'rejected', search: 'sunrise' })
  })

  it('opens a card to its details, and says so when the full signal cannot be loaded', async () => {
    ;(globalThis as { self?: unknown }).self ??= globalThis   // next/link reads `self` when it mounts
    const { k } = await mountReceived([signal()])
    await k.click(k.one('[data-testid="received-toggle"]')!)
    await k.tick(5)
    const d = k.one('[data-testid="received-details"]')!.textContent!
    assert.match(d, /The school is comparing ERP vendors/)
    assert.match(d, /Unassigned \(needs classification\)/)
    assert.match(d, /Open original/)
    assert.match(d, /could not be loaded/)
  })

  it('has a useful empty state', async () => {
    const { k } = await mountReceived([], 'social')
    assert.match(k.one('[data-testid="received-empty"]')!.textContent!, /Connect a source/)
  })
})
