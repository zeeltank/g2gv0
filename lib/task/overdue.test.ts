import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { canonicalStatus, daysOverdue, dueDayOf, isFinishedStatus, isPausedStatus, isTaskOverdue, localToday } from './overdue'

/**
 * S1 (30 Dec 2026): the one overdue-task rule, front-end copy. The boundary table is DATA (lib/task/overdue-cases.json, a byte-identical copy of hp_erp tests/Fixtures/overdue_cases.json, worked out
 * independently of the code), so the two languages cannot drift: the back end runs the same rows through PHP and through SQL.
 */

type Row = { name: string; status: string | null; task_date: string | null; overdue: boolean; days: number }
const table = JSON.parse(readFileSync(join(__dirname, 'overdue-cases.json'), 'utf8')) as { today: string; cases: Row[] }

describe('the boundary table, shared with the back end', () => {
  it('is the table of the back end (same bytes)', () => {
    // hp_erp tests/Fixtures/overdue_cases.json at the commit that introduced the rule; if the back end changes its table, this copy and this hash change with it
    const hash = createHash('sha256').update(readFileSync(join(__dirname, 'overdue-cases.json'))).digest('hex')
    assert.equal(hash, 'df02c9a2eac63c46151b058b1032bcab384ae3b4b660dd4be220ea2c6180f4a5')
  })

  for (const row of table.cases) {
    it(row.name, () => {
      assert.equal(isTaskOverdue(row.status, row.task_date, table.today), row.overdue)
      assert.equal(daysOverdue(row.status, row.task_date, table.today), row.days)
    })
  }
})

describe('the words', () => {
  it('folds statuses the way the back end does', () => {
    assert.equal(canonicalStatus(' in progress '), 'IN-PROGRESS')
    assert.equal(canonicalStatus('IN-PROGRES'), 'IN-PROGRESS')
    assert.equal(canonicalStatus(''), 'PENDING')
    assert.equal(canonicalStatus(null), 'PENDING')
    assert.equal(canonicalStatus(undefined), 'PENDING')
  })

  it('knows a finished word and a paused word, and nothing else', () => {
    for (const word of ['COMPLETED', 'complete', ' Done ', 'closed']) assert.equal(isFinishedStatus(word), true, word)
    for (const word of ['ON HOLD', 'on-hold']) assert.equal(isPausedStatus(word), true, word)
    for (const word of ['PENDING', 'IN-PROGRESS', '', null, 'something new']) {
      assert.equal(isFinishedStatus(word), false)
      assert.equal(isPausedStatus(word), false)
    }
  })

  it('reads the due day of a date and of a date-time, and of nothing', () => {
    assert.equal(dueDayOf('2026-12-29'), '2026-12-29')
    assert.equal(dueDayOf('2026-12-29 00:00:00'), '2026-12-29')
    assert.equal(dueDayOf('2026-12-29T18:30:00.000000Z'), '2026-12-29')
    assert.equal(dueDayOf('0000-00-00'), null)
    assert.equal(dueDayOf(''), null)
    assert.equal(dueDayOf(null), null)
    assert.equal(dueDayOf(undefined), null)
  })

  it("writes the browser's day with its own year, month and day (not the UTC one)", () => {
    assert.equal(localToday(new Date(2026, 11, 30, 0, 5)), '2026-12-30')
    assert.equal(localToday(new Date(2026, 0, 3, 23, 59)), '2026-01-03')
  })
})
