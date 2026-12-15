import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { automationRun } from './fixtures'
import { mergeRunSources, type RunSource } from './merge-runs'

const runs = (...ids: number[]) => ids.map((id) => automationRun({ id }))
const ids = (rows: Array<{ id: number }>) => rows.map((r) => r.id)

describe('merging the pages of several statuses into one newest-first list', () => {
  it('is just the one list, in order, when there is one source', () => {
    const merged = mergeRunSources([{ rows: runs(5, 4, 3), hasMore: false }])
    assert.deepEqual(ids(merged.rows), [5, 4, 3])
    assert.equal(merged.hasMore, false)
    assert.equal(merged.held, 0)
  })

  it('interleaves sources by id when nobody has more', () => {
    const merged = mergeRunSources([{ rows: runs(100, 90, 80), hasMore: false }, { rows: runs(95, 50), hasMore: false }])
    assert.deepEqual(ids(merged.rows), [100, 95, 90, 80, 50])
    assert.equal(merged.hasMore, false)
  })

  it('HOLDS BACK a run that an unloaded page might belong above: failed 100..80 has more, so missed 50 is not shown yet', () => {
    const merged = mergeRunSources([{ rows: runs(100, 90, 80), hasMore: true }, { rows: runs(95, 50), hasMore: false }])
    assert.deepEqual(ids(merged.rows), [100, 95, 90, 80], 'run 50 waits: failed runs 79..51 have not been read')
    assert.equal(merged.held, 1)
    assert.equal(merged.hasMore, true)
  })

  it('shows the held run, in its right place, once the other source has been read further', () => {
    const first: RunSource[] = [{ rows: runs(100, 90, 80), hasMore: true }, { rows: runs(95, 50), hasMore: false }]
    const second: RunSource[] = [{ rows: runs(100, 90, 80, 70, 60), hasMore: false }, first[1]]
    assert.deepEqual(ids(mergeRunSources(second).rows), [100, 95, 90, 80, 70, 60, 50])
    // What was shown before is a prefix of what is shown after: the list grows downwards and nothing jumps.
    const before = ids(mergeRunSources(first).rows)
    assert.deepEqual(ids(mergeRunSources(second).rows).slice(0, before.length), before)
  })

  it('uses the source whose loaded part ends highest as the horizon, with three sources', () => {
    const merged = mergeRunSources([
      { rows: runs(300, 290, 280), hasMore: true },
      { rows: runs(250, 240, 230), hasMore: true },
      { rows: runs(285, 100), hasMore: false },
    ])
    assert.deepEqual(ids(merged.rows), [300, 290, 285, 280], 'nothing below 280: the first source may still hold 279..251')
    assert.equal(merged.held, 4)
  })

  it('counts a source that has more but has loaded nothing as having no horizon (it cannot be known)', () => {
    const merged = mergeRunSources([{ rows: [], hasMore: true }, { rows: runs(10, 9), hasMore: false }])
    assert.deepEqual(ids(merged.rows), [10, 9])
    assert.equal(merged.hasMore, true)
  })

  it('shows a run once even when two sources both hold it, which happens when a run changes status between two pages', () => {
    const merged = mergeRunSources([{ rows: runs(100, 90), hasMore: false }, { rows: runs(90, 80), hasMore: false }])
    assert.deepEqual(ids(merged.rows), [100, 90, 80])
  })

  it('shows the copy that was read LAST when two sources both hold a run: it moved from waiting to running between the two reads', () => {
    const waiting = automationRun({ id: 90, status: 'queued', status_label: 'Waiting to start' })
    const running = automationRun({ id: 90, status: 'running', status_label: 'Running' })
    const readFirst = mergeRunSources([{ rows: [waiting], hasMore: false, readAt: [1000] }, { rows: [running], hasMore: false, readAt: [2000] }])
    assert.equal(readFirst.rows.length, 1)
    assert.equal(readFirst.rows[0].status, 'running', 'the later read is the true one, though it comes second')
    const readLast = mergeRunSources([{ rows: [running], hasMore: false, readAt: [2000] }, { rows: [waiting], hasMore: false, readAt: [1000] }])
    assert.equal(readLast.rows[0].status, 'running', 'and the same when it comes first')
  })

  it('judges each run by when IT was read, not by when its source was last read: a page read later in one source does not make an old copy fresh', () => {
    const oldCopy = automationRun({ id: 90, status: 'failed', status_label: 'Failed' })
    const newCopy = automationRun({ id: 90, status: 'queued', status_label: 'Waiting to start' })
    // The first source has read a later page (run 80 at 3000), but its copy of run 90 is from 1000; the second source read run 90 at 2000 (it was tried again in between).
    const merged = mergeRunSources([{ rows: [oldCopy, automationRun({ id: 80 })], hasMore: false, readAt: [1000, 3000] }, { rows: [newCopy], hasMore: false, readAt: [2000] }])
    assert.deepEqual(merged.rows.map((run) => [run.id, run.status]), [[90, 'queued'], [80, 'succeeded']])
  })

  it('keeps the first copy when both were read at the same moment, and when nothing says when they were read', () => {
    const one = automationRun({ id: 90, status: 'queued', status_label: 'Waiting to start' })
    const two = automationRun({ id: 90, status: 'running', status_label: 'Running' })
    assert.equal(mergeRunSources([{ rows: [one], hasMore: false, readAt: [5] }, { rows: [two], hasMore: false, readAt: [5] }]).rows[0].status, 'queued')
    assert.equal(mergeRunSources([{ rows: [one], hasMore: false }, { rows: [two], hasMore: false }]).rows[0].status, 'queued')
  })

  it('says there is nothing, and nothing more, for nothing', () => {
    assert.deepEqual(mergeRunSources([]), { rows: [], hasMore: false, held: 0 })
    assert.deepEqual(mergeRunSources([{ rows: [], hasMore: false }]), { rows: [], hasMore: false, held: 0 })
  })
})
