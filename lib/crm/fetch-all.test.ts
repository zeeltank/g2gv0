import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fetchAllPages } from './fetch-all'

const pages = (total: number) => async (page: number, perPage: number) => ({
  data: {
    items: Array.from({ length: Math.max(0, Math.min(perPage, total - (page - 1) * perPage)) }, (_, i) => (page - 1) * perPage + i + 1),
    pagination: { last_page: Math.max(1, Math.ceil(total / perPage)) },
  },
})

describe('fetchAllPages', () => {
  it('reads past the first 100 rows', async () => {
    const rows = await fetchAllPages(pages(250))
    assert.equal(rows.length, 250)
    assert.equal(rows[249], 250)
  })
  it('asks once for a short or empty list, and when the server says nothing about pages', async () => {
    assert.equal((await fetchAllPages(pages(0))).length, 0)
    let calls = 0
    await fetchAllPages(async () => { calls++; return { data: { items: [1] } } })
    assert.equal(calls, 1)
  })
})
