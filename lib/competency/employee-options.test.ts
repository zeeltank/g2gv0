import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

/**
 * THE PEOPLE PICKER REACHES EVERYBODY IN THE ORGANISATION, NOT THE FIRST 500 (P1, 7 Dec 2026; owner decision 3; GAP27).
 *
 * `GET /competency/employee-options` is now paged (`page`, `per_page` up to 500) and says how many people there are (`pagination.total`, `has_more`). The three pickers that use it (Certifications,
 * Development and Career Paths, Recruitment) used to take the one answer and stop, so person 501 was never offered. `collectAllPages` reads the pages in turn until the server says there are no
 * more, so every picker that goes through `employeeOptionsService.all` lists everybody exactly once - and still works against an older back end that sends no `pagination` (it gets the one answer it
 * always got). A server that never stops saying "more" is cut off at a fixed number of pages rather than looping.
 */

afterEach(() => {
  mock.restoreAll()
})

const person = (id: number) => ({ id, name: `Person ${id}`, initials: 'PP', employee_no: `E${id}`, jobrole: null, jobrole_id: null, department_id: null })
const pageOf = (page: number, perPage: number, total: number) => {
  const from = (page - 1) * perPage
  const rows = Array.from({ length: Math.max(0, Math.min(perPage, total - from)) }, (_, i) => person(from + i + 1))
  return { status: 1, message: 'ok', data: rows, pagination: { page, per_page: perPage, total, last_page: Math.max(1, Math.ceil(total / perPage)), has_more: page * perPage < total } }
}

describe('collectAllPages', () => {
  it('reads every page once and returns everybody in order, the 501st included', async () => {
    const { collectAllPages } = await import('../../services/competency/employee-options')
    const asked: number[] = []

    const all = await collectAllPages(async (page) => {
      asked.push(page)
      return pageOf(page, 500, 1240)
    })

    assert.deepEqual(asked, [1, 2, 3], 'three pages for 1,240 people')
    assert.equal(all.length, 1240)
    assert.equal(all[500].id, 501, 'person 501 is there')
    assert.equal(new Set(all.map((p) => p.id)).size, 1240, 'nobody twice')
  })

  it('asks once when everybody fits on the first page', async () => {
    const { collectAllPages } = await import('../../services/competency/employee-options')
    let calls = 0

    const all = await collectAllPages(async (page) => { calls++; return pageOf(page, 500, 108) })

    assert.equal(calls, 1)
    assert.equal(all.length, 108)
  })

  it('works against an older back end that sends no pagination: the one answer it always gave', async () => {
    const { collectAllPages } = await import('../../services/competency/employee-options')
    let calls = 0

    const all = await collectAllPages(async () => { calls++; return { status: 1, message: 'ok', data: [person(1), person(2)] } })

    assert.equal(calls, 1, 'it does not keep asking for pages that do not exist')
    assert.deepEqual(all.map((p) => p.id), [1, 2])
  })

  it('stops at the page limit when a server keeps saying there is more', async () => {
    const { collectAllPages, MAX_PICKER_PAGES } = await import('../../services/competency/employee-options')
    let calls = 0

    await collectAllPages(async (page) => { calls++; return { status: 1, message: 'ok', data: [person(page)], pagination: { page, per_page: 1, total: 99999, last_page: 99999, has_more: true } } })

    assert.equal(calls, MAX_PICKER_PAGES)
  })

  it('lets a failure on a later page surface instead of returning a short list that looks complete', async () => {
    const { collectAllPages } = await import('../../services/competency/employee-options')

    await assert.rejects(
      collectAllPages(async (page) => {
        if (page === 2) throw new Error('network down')
        return pageOf(page, 500, 1240)
      }),
      /network down/,
    )
  })
})

describe('the service', () => {
  it('asks the picker route for a page, with the search and the paging as text, and gathers every page for `all`', async () => {
    const { apiClient } = await import('../../services/core')
    const { employeeOptionsService } = await import('../../services/competency/employee-options')
    const urls: Array<{ url: string; params: Record<string, string> }> = []
    mock.method(apiClient, 'get', (async (url: string, params?: Record<string, string>) => {
      urls.push({ url, params: params ?? {} })
      return pageOf(Number(params?.page ?? 1), 500, 700)
    }) as never)
    const context = { token: 't', subInstituteId: '6', syear: '2026', userId: '28', organizationId: '6', orgType: 'x', profileId: '1' } as never

    const everybody = await employeeOptionsService.all(context, 'asha')

    assert.equal(everybody.data.length, 700)
    assert.equal(everybody.status, 1)
    assert.deepEqual(urls.map((u) => u.url), ['/competency/employee-options', '/competency/employee-options'])
    assert.equal(urls[0].params.search, 'asha')
    assert.deepEqual(urls.map((u) => u.params.page), ['1', '2'])
    assert.equal(urls[0].params.per_page, '500')
  })
})
