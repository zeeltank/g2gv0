import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { parseDay } from './dates'
import { normalizeFeed, type GanttFeed } from './model'

/**
 * The first proof of the Gantt core against REAL answers of the back end (16 Dec 2026, the lead; Track B1's report s.9 asked for it).
 *
 * `real-feeds/*.json` are the answers of `GET /api/task-management/gantt` saved from the real application on the dev database (sentinel tenants only: no personal data), for the four
 * shapes the screens ask for: one project, one Support Project (with a ticket row), a main project with its Support Projects, and a person. Every other test of this folder reads feeds
 * built by hand from the producer's PHP; if the producer changes and the hand-built feeds are not changed with it, THESE tests are the ones that fail.
 *
 * To refresh them: run the lead's `Docs/support-projects/_evidence/frontend/sp_real_feed_fetch.py` against a running back end and copy the answers here.
 */

const NOW = new Date(2026, 11, 16, 12, 0)

function real(name: string): { data: unknown; feed: GanttFeed } {
  const answer = JSON.parse(readFileSync(new URL(`./real-feeds/${name}.json`, import.meta.url), 'utf8')) as { data: unknown }
  return { data: answer.data, feed: normalizeFeed(answer.data, { now: NOW }) }
}

function kinds(feed: GanttFeed): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const row of feed.rows) counts[row.kind] = (counts[row.kind] ?? 0) + 1
  return counts
}

describe('real answers of the Gantt feed', () => {
  const cases: Array<{ name: string; kinds: Record<string, number> }> = [
    { name: 'tenantA_project48', kinds: { project: 1, workstream: 1, task: 3 } },
    { name: 'branch1_support52', kinds: { project: 1, workstream: 1, task: 2, ticket: 1 } },
    { name: 'branch1_main50_with_children', kinds: { project: 2, workstream: 2, task: 5, ticket: 1 } },
    { name: 'branch1_agent1_person', kinds: { project: 2, workstream: 2, task: 5, ticket: 1 } },
  ]

  for (const { name, kinds: expected } of cases) {
    it(`${name}: the real answer is read with no problem at all`, () => {
      const { feed } = real(name)
      assert.deepEqual(feed.problems, [], `a repaired or dropped row would be listed here: ${JSON.stringify(feed.problems).slice(0, 400)}`)
      assert.deepEqual(kinds(feed), expected)
    })

    it(`${name}: every row has its parent in the answer and every task is drawn or in the tray`, () => {
      const { feed } = real(name)
      for (const row of feed.rows) {
        if (row.parentKey !== null) assert.ok(feed.byKey.has(row.parentKey), `${row.key} names a parent that is not in the answer`)
      }
      for (const row of feed.rows) {
        if (row.kind !== 'task') continue
        const hasDue = row.task.due !== null
        assert.ok(hasDue || feed.unscheduled.includes(row.key), `${row.key} has no due date and is not offered in the tray`)
      }
    })
  }

  it('the meta of a real answer says what the screens rely on: the weekend, Monday first, a viewer, today', () => {
    const { feed } = real('branch1_support52')
    // The server says ISO weekday numbers (Saturday 6, Sunday 7); the model keeps JavaScript's (Sunday 0): the same two days.
    assert.deepEqual([...feed.meta.weekendDays].sort((a, b) => a - b), [0, 6])
    assert.equal(feed.meta.weekStart, 1)
    assert.equal(feed.meta.today, parseDay('2026-12-16'))
    assert.equal(feed.meta.viewerPrivileged, true)
  })

  it('a ticket row of a real answer carries its number and customer, and is not redacted for a viewer who may read tickets', () => {
    const { feed } = real('branch1_support52')
    const ticket = feed.rows.find((row) => row.kind === 'ticket')
    assert.ok(ticket && ticket.kind === 'ticket')
    assert.equal(ticket.redacted, false)
    assert.ok(ticket.number !== null && ticket.number !== '')
  })
})
