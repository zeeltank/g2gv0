import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ClockTick } from '@/lib/platform/automations'
import { ribbonOf, ribbonOfHealth, RIBBON_MINUTES } from './clock-ribbon'

/**
 * The one-hour picture, from series shaped like the three REAL ones the clock-health contract was written from (the live clock on 16 Dec, a start at :00 and :30; on 29 Dec, a
 * start every minute; on 30 Dec, a start every minute and every one failed). "Now" is 05:36:10 UTC on 30 Dec 2026, a few seconds after a minute's start, as a real answer is.
 */
const NOW = new Date('2026-12-30T05:36:10Z')
const MIN = 60_000

const at = (minutesAgo: number, seconds = 3): string => new Date(Math.floor((NOW.getTime() - minutesAgo * MIN) / MIN) * MIN + seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
const run = (minutesAgo: number, outcome: ClockTick['outcome'] = 'ok'): ClockTick => ({ at: at(minutesAgo), outcome })
const everyMinute = (outcome: ClockTick['outcome'], from = 59, to = 0): ClockTick[] => Array.from({ length: from - to + 1 }, (_, i) => run(from - i, outcome))

const count = (slots: string[], wanted: string) => slots.filter((s) => s === wanted).length

describe('ribbonOf: the one-hour picture', () => {
  it('draws nothing when the server sent no list of starts (an older server), instead of an empty hour that would read as "stopped"', () => {
    assert.equal(ribbonOf(undefined, NOW), null)
  })

  it('draws nothing for `null` either: the contract says the list is "null or empty when unknown", and null must not throw', () => {
    assert.equal(ribbonOf(null, NOW), null)
    assert.equal(ribbonOfHealth({ ticks: null }, NOW), null)
    assert.equal(ribbonOfHealth({}, NOW), null)
  })

  it('is a full row of good marks for a clock that starts every minute', () => {
    const ribbon = ribbonOf(everyMinute('ok'), NOW)!
    assert.equal(ribbon.slots.length, RIBBON_MINUTES)
    assert.equal(count(ribbon.slots, 'ok'), 60)
    assert.equal(ribbon.starts, 60)
    assert.equal(ribbon.failed, 0)
    assert.equal(ribbon.caption, 'Ran 60 times in the last hour.')
  })

  it('is two marks in an empty row for a clock that starts every 30 minutes: the picture a slow clock really makes', () => {
    const ribbon = ribbonOf([run(36), run(6)], NOW)!
    assert.equal(count(ribbon.slots, 'ok'), 2)
    assert.equal(count(ribbon.slots, 'empty'), 58)
    assert.equal(ribbon.caption, 'Ran 2 times in the last hour.')
  })

  it('is a full row of failures for a clock that starts every minute and fails every time', () => {
    const ribbon = ribbonOf(everyMinute('failed'), NOW)!
    assert.equal(count(ribbon.slots, 'failed'), 60)
    assert.equal(ribbon.failed, 60)
    assert.equal(ribbon.caption, 'Ran 60 times in the last hour, 60 failed.')
  })

  it('is an empty row, and says so, for a clock that did not start at all', () => {
    const ribbon = ribbonOf([], NOW)!
    assert.equal(count(ribbon.slots, 'empty'), 60)
    assert.equal(ribbon.starts, 0)
    assert.equal(ribbon.caption, 'Did not run in the last hour.')
  })

  it('puts the newest minute on the right and the oldest on the left, and leaves a gap as a gap', () => {
    const ribbon = ribbonOf([run(0), run(1), run(5), run(59)], NOW)!
    assert.equal(ribbon.slots[59], 'ok', 'the minute that has just ended is the last mark')
    assert.equal(ribbon.slots[58], 'ok')
    assert.equal(ribbon.slots[54], 'ok')
    assert.equal(ribbon.slots[0], 'ok', 'the oldest minute of the hour is the first')
    assert.equal(ribbon.slots[30], 'empty', 'a minute with no start is empty, never filled in')
  })

  it('ignores a start older than the hour and counts one a little ahead of the server\'s own clock as the newest minute', () => {
    const ahead: ClockTick = { at: new Date(NOW.getTime() + 20_000).toISOString().replace(/\.\d{3}Z$/, 'Z'), outcome: 'ok' }
    const ribbon = ribbonOf([run(61), run(90), ahead], NOW)!
    assert.equal(ribbon.starts, 1)
    assert.equal(ribbon.slots[59], 'ok')
    assert.equal(count(ribbon.slots, 'ok'), 1)
  })

  it('draws the worse outcome when two starts land in one minute, and a skipped start as its own mark', () => {
    const twice = ribbonOf([{ at: at(3, 5), outcome: 'ok' }, { at: at(3, 40), outcome: 'failed' }, run(10, 'skipped')], NOW)!
    assert.equal(twice.slots[56], 'failed')
    assert.equal(twice.slots[49], 'skipped')
    assert.equal(twice.failed, 1)
    assert.equal(twice.skipped, 1)
    assert.equal(twice.caption, 'Ran 2 times in the last hour, 1 failed, 1 skipped.', 'a skipped start is named in words and is not a run')
  })

  it('never says "Ran" of a clock that only skipped: it did nothing, and the caption says how many starts it skipped', () => {
    const ribbon = ribbonOf(everyMinute('skipped'), NOW)!
    assert.equal(ribbon.starts, 60)
    assert.equal(ribbon.skipped, 60)
    assert.equal(ribbon.caption, 'Did not run in the last hour; 60 skipped.')
    assert.equal(count(ribbon.slots, 'skipped'), 60)
  })

  it('keeps every start the server sent for its hour: one 59 minutes and 50 seconds ago goes into the first mark, and one 3,601 seconds ago is not part of the picture', () => {
    // NOW is 05:36:10, so 04:36:20 is 59:50 ago (a whole minute before the first mark) and 04:36:09 is 3,601 s ago.
    const inside = ribbonOf([{ at: '2026-12-30T04:36:20Z', outcome: 'ok' }], NOW)!
    assert.equal(inside.starts, 1)
    assert.equal(inside.slots[0], 'ok')
    assert.equal(inside.caption, 'Ran 1 time in the last hour.')
    assert.equal(ribbonOf([{ at: '2026-12-30T04:36:09Z', outcome: 'ok' }], NOW)!.starts, 0)
    assert.equal(ribbonOf([{ at: '2026-12-30T04:36:10Z', outcome: 'ok' }], NOW)!.starts, 1, 'exactly 3,600 s ago is still inside the hour')
  })

  it('draws a start that never reported as a failure once it is more than two minutes old, and as going well while it is fresh', () => {
    const open = ribbonOf([{ at: at(0, 5), outcome: 'open' }, { at: at(10), outcome: 'open' }], NOW)!
    assert.equal(open.slots[59], 'ok', 'it is probably still going')
    assert.equal(open.slots[49], 'failed', 'ten minutes on it has not reported: it did not finish')
  })

  it('counts in wall-clock minutes: a start a second earlier or later never leaves one mark empty and doubles the next', () => {
    // A clock that starts every minute, a few seconds past it, answering at two moments a second apart: both pictures are the same full row.
    const starts = Array.from({ length: 60 }, (_, i) => run(59 - i, 'ok'))
    for (const nowAt of ['2026-12-30T05:36:10Z', '2026-12-30T05:36:11Z', '2026-12-30T05:36:59Z']) {
      assert.equal(count(ribbonOf(starts, new Date(nowAt))!.slots, 'ok'), 60, nowAt)
    }
  })

  it('leaves the newest mark empty in the first seconds of a minute, before the clock has started in it, and still counts the other 59', () => {
    const earlier = Array.from({ length: 59 }, (_, i) => run(59 - i, 'ok')).slice(0, 59)
    const ribbon = ribbonOf(earlier.filter((t) => Date.parse(t.at) < Date.parse('2026-12-30T05:36:00Z')), new Date('2026-12-30T05:36:01Z'))!
    assert.equal(ribbon.slots[59], 'empty')
    assert.equal(count(ribbon.slots, 'ok'), 59)
  })

  it('skips a start whose time cannot be read, instead of drawing it in the wrong place', () => {
    const ribbon = ribbonOf([{ at: 'yesterday', outcome: 'ok' }, run(2)], NOW)!
    assert.equal(ribbon.starts, 1)
  })

  it('says "1 time" for one start, and uses no word a person who has never seen the scheduler should meet', () => {
    const one = ribbonOf([run(4)], NOW)!
    assert.equal(one.caption, 'Ran 1 time in the last hour.')
    for (const ribbon of [one, ribbonOf(everyMinute('failed'), NOW)!, ribbonOf([], NOW)!]) {
      for (const word of ['tick', 'heartbeat', 'cron', 'ledger', 'tenant', 'payload']) assert.ok(!new RegExp(`\\b${word}\\b`, 'i').test(ribbon.caption), `${word} in "${ribbon.caption}"`)
    }
  })
})

describe('ribbonOfHealth: when there is something honest to draw', () => {
  it('draws nothing for a running clock whose ledger is empty: an empty hour would say "did not run" about a clock that may be running', () => {
    assert.equal(ribbonOfHealth({ ticks: [], ledger_last_start_at: null }, NOW), null)
    assert.equal(ribbonOfHealth({ ticks: [] }, NOW), null)
  })

  it('draws an empty hour, and says so, when the ledger knows a start that is older than the hour: the clock really did not run in it', () => {
    const ribbon = ribbonOfHealth({ ticks: [], ledger_last_start_at: '2026-12-30T03:10:00Z' }, NOW)!
    assert.equal(count(ribbon.slots, 'empty'), 60)
    assert.equal(ribbon.caption, 'Did not run in the last hour.')
  })

  it('draws the starts it was given', () => {
    const ribbon = ribbonOfHealth({ ticks: everyMinute('ok'), ledger_last_start_at: run(0).at }, NOW)!
    assert.equal(ribbon.caption, 'Ran 60 times in the last hour.')
  })
})
