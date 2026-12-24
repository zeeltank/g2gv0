import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changeLine, GROUPS, groupLabel, recordedSince, rowsOf, sinceLine } from '../../components/domain/organization/edit-employee/profile/history-model'
import type { HistoryItem } from '../../services/organization/employee-record'

/** How the History is said: one line for each change, the quiet "recorded since" line, and which rows start a new day. */

const item = (id: string, occurred_at: string, over: Partial<HistoryItem> = {}): HistoryItem => ({
  id, group: 'job', occurred_at, title: 'Department changed', changes: [], note: null, actor: { id: 2, name: 'Asha Patel' }, ...over,
})

describe('History: one change as a line', () => {
  it('writes "Label: from → to", and "not set" for a value that was empty', () => {
    assert.equal(changeLine({ label: 'Department', from: 'Sales', to: 'Finance', hidden: false }), 'Department: Sales → Finance')
    assert.equal(changeLine({ label: 'Department', from: null, to: 'Finance', hidden: false }), 'Department: not set → Finance')
    assert.equal(changeLine({ label: 'Department', from: 'Sales', to: '', hidden: false }), 'Department: Sales → not set')
  })

  it('says only that a hidden detail changed, with none of its values', () => {
    const line = changeLine({ label: 'Address line 1', from: '12 Example Street', to: '14 Example Street', hidden: true })
    assert.equal(line, 'Address line 1: changed')
    assert.doesNotMatch(line, /Example Street|→/)
  })
})

describe('History: groups and the line about when recording began', () => {
  it('names the nine groups in the order the server lists them', () => {
    assert.deepEqual(GROUPS.map((group) => group.id), ['profile', 'address', 'job', 'reporting', 'status', 'schedule', 'transfer', 'emergency', 'responsibility'])
    assert.equal(groupLabel(null), 'All')
    assert.equal(groupLabel('transfer'), 'Transfers')
    assert.equal(groupLabel('emergency'), 'Emergency contacts')
  })

  it('takes the earliest date recording began for the groups shown', () => {
    const since = { profile: '2026-03-12 10:00:00', job: '2026-05-01', address: null }
    assert.equal(recordedSince(since, null), '2026-03-12 10:00:00', 'every group: the earliest')
    assert.equal(recordedSince(since, 'job'), '2026-05-01')
    assert.equal(recordedSince(since, 'address'), null, 'recording has not begun for it')
    assert.equal(recordedSince(since, 'status'), null, 'and not for a group the server did not mention')
    assert.equal(recordedSince({}, null), null)
    assert.equal(recordedSince(null, null), null)
    assert.equal(recordedSince({ profile: 'nonsense' }, null), null, 'a value that is not a date is not a date')
  })

  it('says it quietly, as "Recorded since 12 Mar 2026", or not at all', () => {
    assert.equal(sinceLine({ profile: '2026-03-12 10:00:00' }, null), 'Recorded since 12 Mar 2026')
    assert.equal(sinceLine({ profile: null }, null), '')
    assert.equal(sinceLine(undefined, 'job'), '')
  })
})

describe('History: the register', () => {
  it('gives the date once for each day and the time for every row', () => {
    const rows = rowsOf([
      item('a', '2026-12-23 14:05:00'),
      item('b', '2026-12-23 09:30:00'),
      item('c', '2026-12-22 17:45:00'),
    ])
    assert.deepEqual(rows.map((row) => [row.day, row.time, row.startsDay]), [
      ['23 Dec 2026', '14:05', true],
      ['23 Dec 2026', '09:30', false],
      ['22 Dec 2026', '17:45', true],
    ])
  })

  it('has no rows for no items', () => {
    assert.deepEqual(rowsOf([]), [])
  })
})
