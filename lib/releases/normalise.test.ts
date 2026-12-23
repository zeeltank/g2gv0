import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normaliseDetail, normaliseDetailWithDocs, normaliseDoc, normalisePage, normaliseRelease, normaliseSearch, normaliseSummary } from './normalise'
import { counts } from './fixtures'

describe('reading what the server sends', () => {
  it('keeps a complete release exactly as the contract shapes it', () => {
    const sent = {
      id: 7, version: '1.2.0', title: 'Leave and tasks', summary: 'Two things.', status: 'published', release_date: '2026-12-23', published_at: '2026-12-23T06:00:00Z', revised_at: null,
      is_current: true, counts: { new: 2, improved: 1, fixed: 0, security: 0, deprecated: 0, removed: 0 }, admin_actions: 1, docs: 3,
    }

    assert.deepEqual(normaliseRelease(sent), { ...sent, counts: counts({ new: 2, improved: 1 }) })
  })

  it('fills what is missing with a quiet value and never with a value that says something: a release with no status is not published', () => {
    const release = normaliseRelease({ id: 1, version: '1.0.0' })

    assert.equal(release.status, 'draft')
    assert.deepEqual(release.counts, counts())
    assert.equal(release.docs, 0)
    assert.equal(release.is_current, false)
    assert.equal(release.summary, null)
    assert.equal(normaliseRelease({ status: 'archived' }).status, 'draft', 'an unknown status is read as the one nobody sees')
    assert.equal(normaliseRelease({ summary: '   ' }).summary, null, 'blank text is no text')
    assert.deepEqual(normaliseRelease(null).counts, counts(), 'and nothing at all does not throw')
  })

  it('reads the docs of a detail as a list, and as a number on a row of the list', () => {
    const detail = normaliseDetail({ version: '1.0.0', status: 'published', items: [], docs: [{ id: 1, slug: 'a', title: 'A' }, { id: 2, slug: 'b', title: 'B', module_link: '/module/crm', module_label: 'Sales' }] })

    assert.deepEqual(detail.docs.map((doc) => doc.slug), ['a', 'b'])
    assert.equal(detail.docs[1].module_label, 'Sales')
    assert.equal(detail.rev, null, 'a reader has no revision')
    assert.equal(normaliseRelease({ docs: [{}, {}] }).docs, 2)
    assert.equal(normaliseDetail({ docs: 4 }).docs.length, 0, 'a number where a list was meant is no docs, not a crash')
  })

  it('leaves out a change whose kind the screen has no word for, rather than drawing it under the wrong heading', () => {
    const detail = normaliseDetail({ items: [{ id: 1, kind: 'new', title: 'a' }, { id: 2, kind: 'shiny', title: 'b' }, { id: 3, kind: 'fixed', title: 'c', admin_action: ' ' }] })

    assert.deepEqual(detail.items.map((item) => item.title), ['a', 'c'])
    assert.equal(detail.items[1].admin_action, null)
  })

  it('keeps the body of every doc for the editor, and the revision', () => {
    const detail = normaliseDetailWithDocs({ rev: 5, status: 'draft', docs: [{ id: 1, slug: 'a', title: 'A', body: '# A' }] })

    assert.equal(detail.rev, 5)
    assert.equal(detail.docs[0].body, '# A')
  })

  it('reads the summary, a page of releases, one doc and a search', () => {
    const read = normaliseSummary({ viewer: { can_manage: true }, current: { version: '1.0.0', status: 'published' }, upcoming: [{ version: '1.1.0', status: 'upcoming' }], total_published: 4, modules: [{ link: '/module/crm', label: 'Sales' }, { label: 'no link' }] })

    assert.equal(read.viewer.can_manage, true)
    assert.equal(read.current?.version, '1.0.0')
    assert.equal(read.upcoming.length, 1)
    assert.deepEqual(read.modules, [{ link: '/module/crm', label: 'Sales' }])
    assert.equal(normaliseSummary({}).viewer.can_manage, false)
    assert.equal(normaliseSummary({}).current, null)

    const page = normalisePage({ rows: [{ version: '1.0.0' }], total: 9, page: 2, per_page: 1, has_more: true })

    assert.deepEqual([page.rows.length, page.total, page.page, page.has_more], [1, 9, 2, true])
    assert.deepEqual(normalisePage(null).rows, [])

    const doc = normaliseDoc({ id: 1, slug: 'a', title: 'A', body: 'text', version: '1.0.0', prev: null, next: { slug: 'b', title: 'B' } })

    assert.deepEqual([doc.prev, doc.next], [null, { slug: 'b', title: 'B' }])

    const search = normaliseSearch({ query: 'leave', results: [{ type: 'line', version: '1.0.0', title: 't', excerpt: 'e', kind: 'new' }, { type: 'doc', version: '1.0.0', title: 'd', excerpt: '', slug: 'a' }, { type: 'other' }], truncated: true })

    assert.equal(search.results.length, 2)
    assert.equal(search.results[0].kind, 'new')
    assert.equal(search.results[1].slug, 'a')
    assert.equal(search.truncated, true)
  })
})
