import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PICKER_MAX_PAGES, loadPickerItems, pickerNote, type PickerPage } from './picker-items'

/**
 * QF26 - the item picker's paging. The server caps a page at 200 rows (jobrole tasks: asked 500, got 200 of 3,573), so a list with more than 200 used to be cut without a
 * word. Tenant 6's real shape is one page (129 skills); tenant 1 has 2,395 skills.
 */
const rowsOf = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: from + i, title: `Item ${from + i}` }))

/** A fake server holding `total` rows, 200 to a page. */
const server = (total: number) => {
  const calls: number[] = []
  const fetchPage = async (page: number): Promise<PickerPage> => {
    calls.push(page)
    const start = (page - 1) * 200
    return { rows: rowsOf(start + 1, Math.max(0, Math.min(200, total - start))), lastPage: Math.max(1, Math.ceil(total / 200)), total }
  }
  return { fetchPage, calls }
}

describe('loadPickerItems', () => {
  it('tenant 6\'s real shape: 129 skills is one request and everything', async () => {
    const s = server(129)
    const r = await loadPickerItems(s.fetchPage)
    assert.equal(r.options.length, 129)
    assert.equal(r.total, 129)
    assert.deepEqual(s.calls, [1])
  })

  it('450 rows: follows the pages to the end and has them all', async () => {
    const s = server(450)
    const r = await loadPickerItems(s.fetchPage)
    assert.equal(r.options.length, 450)
    assert.deepEqual(s.calls, [1, 2, 3])
    assert.equal(r.options[449].title, 'Item 450')
  })

  it('2,395 rows (tenant 1\'s skills): stops at the ceiling, keeps the REAL total so the cut can be said', async () => {
    const s = server(2395)
    const r = await loadPickerItems(s.fetchPage)
    assert.equal(r.options.length, PICKER_MAX_PAGES * 200)
    assert.equal(r.total, 2395)
    assert.deepEqual(s.calls, [1, 2, 3, 4, 5])
  })

  it('an empty library is empty, not an error', async () => {
    const r = await loadPickerItems(server(0).fetchPage)
    assert.deepEqual(r, { options: [], total: 0 })
  })

  it('rows without an id or a title are left out of the options', async () => {
    const r = await loadPickerItems(async () => ({ rows: [{ id: 1, title: 'A' }, { id: 0, title: 'no id' }, { id: 3, title: '' }, { id: 4 }], lastPage: 1, total: 4 }))
    assert.deepEqual(r.options, [{ id: 1, title: 'A' }])
    assert.equal(r.total, 4, 'the server\'s total is kept even when some rows cannot be offered')
  })

  it('a failure on a later page is not swallowed: the caller decides', async () => {
    await assert.rejects(loadPickerItems(async (page) => { if (page === 2) throw new Error('boom'); return { rows: rowsOf(1, 200), lastPage: 3, total: 450 } }), /boom/)
  })
})

describe('pickerNote', () => {
  it('says how much is shown out of how much exists, and what to do', () => {
    assert.equal(
      pickerNote('skill', 1000, 2395),
      'Showing the first 1,000 of 2,395 skills. The rest cannot be chosen here yet - name the item as free text, or ask for search to be added.',
    )
  })

  it('is silent when everything is shown, or the total is not known', () => {
    assert.equal(pickerNote('skill', 129, 129), null)
    assert.equal(pickerNote('knowledge', 17, 17), null)
    assert.equal(pickerNote('skill', 129, undefined), null)
  })

  it('uses a natural noun per kind', () => {
    assert.match(pickerNote('knowledge', 1000, 1200) ?? '', /of 1,200 knowledge items\./)
    assert.match(pickerNote('ability', 1000, 1200) ?? '', /of 1,200 abilities\./)
    assert.match(pickerNote('behaviour', 1000, 1200) ?? '', /of 1,200 behaviours\./)
  })
})
