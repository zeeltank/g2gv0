/**
 * The one-hour picture of the clock: sixty marks, one for each minute, oldest on the left and the minute that has just ended on the right. A mark is empty when the clock did not
 * start in that minute, and says how the start went when it did. A clock that starts every minute is a full row, one that starts every 30 minutes is two marks in an empty row, a
 * clock that starts and fails is a full row of failures, and a clock that has stopped is an empty row: the shape says what the sentence above it says, and the sentence is only as
 * good as the data, so the picture is drawn from the same starts and shows the real ones (never a guess, never a filled-in gap).
 *
 * The marks are told apart by HEIGHT as well as colour (a failed start is the tallest, a start that went well is tall, one that was skipped on purpose is short, no start is a thin
 * line), and the caption gives the counts in words, so nothing depends on seeing a colour.
 *
 * Pure. Tested in lib/automation/clock-ribbon.test.ts.
 */

import type { ClockTick } from '@/lib/platform/automations'
import { countOf } from './words'

export type Slot = 'empty' | 'ok' | 'skipped' | 'failed'

export const RIBBON_MINUTES = 60

/** A start that has not reported after this long never will: it is drawn as a failure. Shorter, it is still going. */
const OPEN_GRACE_MS = 2 * 60_000

const MINUTE = 60_000

/** The server sends the starts of the last 3,600 seconds; the picture keeps what it sent, so a start 59 minutes and 50 seconds ago is not dropped for falling a few seconds before the first mark. */
const HOUR = 60 * MINUTE

/** When two starts land in one minute the worse one is drawn. */
const WORSE: Record<Slot, number> = { empty: 0, ok: 1, skipped: 2, failed: 3 }

export interface Ribbon {
  /** Sixty slots, oldest first. The last one is the minute that ends at `now`. */
  slots: Slot[]
  /** How many starts fall inside the hour, of every kind. */
  starts: number
  failed: number
  /** Starts the clock made and then skipped on purpose (the last one was still going): the clock started, and did nothing. They are not "runs". */
  skipped: number
  /** "Ran 60 times in the last hour, 2 failed." / "Ran 3 times in the last hour, 1 failed, 2 skipped." / "Did not run in the last hour." */
  caption: string
}

function slotOf(tick: ClockTick, now: number): Slot {
  if (tick.outcome === 'ok') return 'ok'
  if (tick.outcome === 'skipped') return 'skipped'
  if (tick.outcome === 'failed') return 'failed'
  // `open`: the start was written and the end never was.
  const at = Date.parse(tick.at)

  return Number.isFinite(at) && now - at <= OPEN_GRACE_MS ? 'ok' : 'failed'
}

/**
 * The picture for a health answer, or null when there is nothing honest to draw: an older server sent no list of starts, or the server has no run ledger to read them from (an
 * empty list and no newest start), where an empty hour would say "did not run" about a clock that may well be running. An empty list WITH a newest start older than the hour is a
 * clock that did not run in it, and is drawn as one.
 */
export function ribbonOfHealth(health: { ticks?: readonly ClockTick[] | null; ledger_last_start_at?: string | null }, now: Date): Ribbon | null {
  if (!Array.isArray(health.ticks)) return null
  if (health.ticks.length === 0 && !health.ledger_last_start_at) return null

  return ribbonOf(health.ticks, now)
}

/** The picture, or null when the server sent no list of starts (an older server, or `null`): nothing is drawn rather than an empty hour that would read as "stopped". */
export function ribbonOf(ticks: readonly ClockTick[] | null | undefined, now: Date): Ribbon | null {
  if (!Array.isArray(ticks)) return null
  const end = now.getTime()
  // The marks are WALL-CLOCK minutes (the minute that is going on is the last one), not windows of 60 seconds counted back from now: a clock that starts every minute a few
  // seconds past it would otherwise leave a mark empty and put two in the next whenever its start moved by a second across a window's edge. The newest mark is empty in the
  // first seconds of a minute, before the clock has started in it: that is true, and it is one mark.
  const nowMinute = Math.floor(end / MINUTE)
  const slots: Slot[] = Array.from({ length: RIBBON_MINUTES }, () => 'empty')
  let starts = 0
  let failed = 0
  let skipped = 0

  for (const tick of ticks) {
    const at = Date.parse(tick.at)
    if (!Number.isFinite(at)) continue
    const back = nowMinute - Math.floor(at / MINUTE)
    // Older than the hour the server sends: not part of the picture. A start in the part of the hour that falls before the first whole minute (59 minutes and some seconds ago)
    // is the first mark's.
    if (back >= RIBBON_MINUTES && end - at > HOUR) continue
    // A start a little ahead of the server's own clock (the two clocks are never exactly equal) belongs to the newest minute.
    const index = Math.max(0, RIBBON_MINUTES - 1 - Math.max(0, back))
    const slot = slotOf(tick, end)
    starts += 1
    if (slot === 'failed') failed += 1
    if (slot === 'skipped') skipped += 1
    if (WORSE[slot] > WORSE[slots[index]]) slots[index] = slot
  }

  // A skipped start is a start the clock made and did nothing with: it is named in words and is not counted as a run, so "Ran 60 times" is never said of a clock that did nothing.
  const ran = starts - skipped
  const caption = `${ran === 0 ? 'Did not run in the last hour' : `Ran ${countOf(ran, 'time')} in the last hour`}${failed > 0 ? `, ${failed} failed` : ''}${skipped > 0 ? `${ran === 0 ? '; ' : ', '}${skipped} skipped` : ''}.`

  return { slots, starts, failed, skipped, caption }
}
