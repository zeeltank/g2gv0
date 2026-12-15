import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { at, automationRun } from './fixtures'
import { underMachineZone } from './machine-zone'
import { groupByDay, groupRunsByDay, runDayKey } from './grouping'
import { dayKeyInZone } from './time'

/** One instant, 20:00 UTC on 18 December 2026: already the 19th in India (01:30 AM), still the 18th in New York (3:00 PM). */
const LATE = '2026-12-18T20:00:00Z'

describe('the day a run belongs under', () => {
  it('is the organisation\'s own day, read from `local`: the 19th for an office in India', () => {
    assert.equal(runDayKey(automationRun({ created_at: at(LATE, 'Asia/Kolkata') })), '2026-12-19')
  })

  it('is a different day for the same instant in an office in New York: the 18th', () => {
    assert.equal(runDayKey(automationRun({ created_at: at(LATE, 'America/New_York') })), '2026-12-18')
  })

  it('does not depend on the zone of the browser or the machine: it reads the day out of `local`, where a reading of the instant would have said another day', () => {
    // `underMachineZone` fails when the machine's zone did not really change, so this cannot pass for the wrong reason.
    underMachineZone(() => {
      assert.equal(runDayKey(automationRun({ created_at: at(LATE, 'America/New_York') })), '2026-12-18')
      assert.equal(runDayKey(automationRun({ created_at: at(LATE, 'Asia/Kolkata') })), '2026-12-19')
      // 20:00 UTC on the 18th is the 18th (or the 19th) on a machine in another zone; for New York the right answer is the 18th, and the machine's own day is not it.
      assert.notEqual(`${new Date(LATE).getFullYear()}-${String(new Date(LATE).getMonth() + 1).padStart(2, '0')}-${String(new Date(LATE).getDate()).padStart(2, '0')}`, '2026-12-18', 'the machine\'s own day for this instant is not the New York day')
    })
  })

  it('agrees with working the day out from the instant and the zone', () => {
    for (const zone of ['Asia/Kolkata', 'America/New_York', 'Australia/Lord_Howe', 'Asia/Kathmandu', 'UTC']) {
      assert.equal(runDayKey(automationRun({ created_at: at(LATE, zone) })), dayKeyInZone(LATE, zone), zone)
    }
  })

  it('falls back to the nearest time the run does have, and to null when it has none', () => {
    const created = null
    assert.equal(runDayKey(automationRun({ created_at: created, scheduled_for: at('2026-12-14T03:30:00Z') })), '2026-12-14')
    assert.equal(runDayKey(automationRun({ created_at: created, scheduled_for: null, started_at: null, finished_at: at('2026-12-15T03:30:00Z') })), '2026-12-15')
    assert.equal(runDayKey(automationRun({ created_at: created, scheduled_for: null, started_at: null, finished_at: null })), null)
  })
})

describe('runs grouped by day', () => {
  const runs = [
    automationRun({ id: 5, created_at: at('2026-12-19T03:00:00Z') }),
    automationRun({ id: 4, created_at: at('2026-12-18T20:00:00Z') }),
    automationRun({ id: 3, created_at: at('2026-12-18T04:00:00Z') }),
    automationRun({ id: 2, created_at: at('2026-12-17T10:00:00Z') }),
    automationRun({ id: 1, created_at: at('2026-12-10T10:00:00Z') }),
  ]

  it('puts the runs of one organisation day under one heading, in the order they arrived, newest day first', () => {
    const groups = groupRunsByDay(runs, '2026-12-19')
    // For an office in India: run 5 (08:30 on the 19th) and run 4 (01:30 on the 19th) share the 19th.
    assert.deepEqual(groups.map((g) => [g.key, g.heading, g.items.map((r) => r.id)]), [
      ['2026-12-19', 'Today', [5, 4]],
      ['2026-12-18', 'Yesterday', [3]],
      ['2026-12-17', 'Thu 17 Dec', [2]],
      ['2026-12-10', 'Thu 10 Dec', [1]],
    ])
  })

  it('groups the same runs differently for an office in New York, because its days end at different instants', () => {
    const ny = [
      automationRun({ id: 5, created_at: at('2026-12-19T03:00:00Z', 'America/New_York') }),
      automationRun({ id: 4, created_at: at('2026-12-18T20:00:00Z', 'America/New_York') }),
      automationRun({ id: 3, created_at: at('2026-12-18T04:00:00Z', 'America/New_York') }),
    ]
    const groups = groupRunsByDay(ny, '2026-12-18')
    assert.deepEqual(groups.map((g) => [g.heading, g.items.map((r) => r.id)]), [['Today', [5, 4]], ['Yesterday', [3]]])
  })

  it('writes plain dates, never "Today", when today is not known yet', () => {
    const groups = groupRunsByDay(runs, null)
    assert.deepEqual(groups.map((g) => g.heading), ['Sat 19 Dec 2026', 'Fri 18 Dec 2026', 'Thu 17 Dec 2026', 'Thu 10 Dec 2026'])
  })

  it('does not split one day in two when the rows do not arrive in strict day order', () => {
    const mixed = [
      automationRun({ id: 9, created_at: at('2026-12-18T04:00:00Z') }),
      automationRun({ id: 8, created_at: at('2026-12-17T04:00:00Z') }),
      automationRun({ id: 7, created_at: at('2026-12-18T06:00:00Z') }),
    ]
    const groups = groupRunsByDay(mixed, null)
    assert.equal(groups.length, 2)
    assert.deepEqual(groups[0].items.map((r) => r.id), [9, 7])
  })

  it('keeps a run with no time at all, last, under "Unknown day"', () => {
    const odd = [automationRun({ id: 3, created_at: null, scheduled_for: null, started_at: null, finished_at: null }), ...runs]
    const groups = groupRunsByDay(odd, '2026-12-19')
    assert.equal(groups[groups.length - 1].heading, 'Unknown day')
    assert.deepEqual(groups[groups.length - 1].items.map((r) => r.id), [3])
  })

  it('gives nothing for nothing', () => {
    assert.deepEqual(groupRunsByDay([], '2026-12-19'), [])
    assert.deepEqual(groupByDay([], () => null, null), [])
  })
})
