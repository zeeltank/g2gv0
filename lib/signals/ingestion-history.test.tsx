import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { groupByAddedDay } from '../../components/domain/signals/ingestion-history'
import type { IngestionSourceInfo } from '../../services/signals/opportunities'

const src = (id: number, created_at: string | null, over: Partial<IngestionSourceInfo> = {}): IngestionSourceInfo => ({
  id, type: 'file', name: `file-${id}.pdf`, url: null, page_title: null, mime: null, size_bytes: null, status: 'ready', error_message: null, char_count: 10, truncated: false,
  retrieved_at: null, created_at, last_analyzed_at: null, processing_status: 'completed', processing_label: 'Completed', processing_message: null, can_retry: false,
  findings_count: 0, latest_analysis: null, ...over,
} as IngestionSourceInfo)

const DATA = [
  src(1, '2026-12-05T04:00:00Z', { findings_count: 8 }),
  src(2, '2026-12-05T06:00:00Z', { findings_count: 6 }),
  src(3, '2026-12-04T06:00:00Z', { type: 'url', page_title: 'Education article', findings_count: 0 }),
  src(4, null, { findings_count: 2 }),
]

describe('grouping the ingestion history by the day it was added', () => {
  it('puts same-day records in one group, newest day first, newest record first, and totals the signals', () => {
    const g = groupByAddedDay(DATA)
    assert.deepEqual(g.map((x) => x.label), ['05 December 2026', '04 December 2026', 'Date unavailable'])
    assert.deepEqual(g[0].items.map((s) => s.id), [2, 1])
    assert.equal(g[0].signals, 14)
    assert.equal(g[1].signals, 0)
  })

  it('keeps every record, including one with no date', () => {
    assert.equal(groupByAddedDay(DATA).flatMap((x) => x.items).length, DATA.length)
  })
})

describe('Ingestion History', () => {
  afterEach(disposeAll)

  it('shows a day with its counts, opens to its files only, and a file opens to its own detail; a zero-signal file stays visible', async () => {
    const k = await kit()
    const { IngestionHistory } = await import('../../components/domain/signals/ingestion-history')
    let picked: number | null = null
    await k.render(k.h(IngestionHistory, { sources: DATA, activeId: 3, onSelect: (id: number) => { picked = id }, detail: k.h('p', { 'data-testid': 'detail' }, 'detail of 3') }))
    const days = k.all('[data-testid="history-day"]')
    assert.equal(days.length, 3)
    assert.match(days[0].textContent ?? '', /05 December 2026.*2 files or links · 14 signals/)
    // The active record's day (04 December) is open; the others are closed, so their files are not in the page.
    assert.equal(k.all('[data-testid="history-file"]').length, 1)
    assert.match(k.one('[data-testid="history-file"]')?.textContent ?? '', /Education article.*No signals found/)
    assert.equal(k.one('[data-testid="detail"]')?.textContent, 'detail of 3')

    await k.click(days[0].querySelector('button')!)
    assert.equal(k.all('[data-testid="history-file"]').length, 3, 'opening a day adds its two files')
    const first = k.all('[data-testid="history-file"]')[0].querySelector('button')!
    await k.click(first)
    assert.equal(picked, 2, 'opening a file asks for that record only')
  })

  it('has no horizontal chip list: no overflow-x-auto strip', async () => {
    const k = await kit()
    const { IngestionHistory } = await import('../../components/domain/signals/ingestion-history')
    await k.render(k.h(IngestionHistory, { sources: DATA, activeId: null, onSelect: () => {}, detail: null }))
    assert.equal(k.one('.overflow-x-auto'), null)
  })
})
