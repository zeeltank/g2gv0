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

/** When two starts land in one minute the worse one is drawn. */
const WORSE: Record<Slot, number> = { empty: 0, ok: 1, skipped: 2, failed: 3 }

export interface Ribbon {
  /** Sixty slots, oldest first. The last one is the minute that ends at `now`. */
  slots: Slot[]
  /** How many starts fall inside the hour. */
  starts: number
  failed: number
  /** "Ran 60 times in the last hour, 2 failed." / "Did not run in the last hour." */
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

/** The picture, or null when the server sent no starts at all (an older server): nothing is drawn rather than an empty hour that would read as "stopped". */
export function ribbonOf(ticks: readonly ClockTick[] | undefined, now: Date): Ribbon | null {
  if (ticks === undefined) return null
  const end = now.getTime()
  // The marks are WALL-CLOCK minutes (the minute that is going on is the last one), not windows of 60 seconds counted back from now: a clock that starts every minute a few
  // seconds past it would otherwise leave a mark empty and put two in the next whenever its start moved by a second across a window's edge. The newest mark is empty in the
  // first seconds of a minute, before the clock has started in it: that is true, and it is one mark.
  const nowMinute = Math.floor(end / MINUTE)
  const slots: Slot[] = Array.from({ length: RIBBON_MINUTES }, () => 'empty')
  let starts = 0
  let failed = 0

  for (const tick of ticks) {
    const at = Date.parse(tick.at)
    if (!Number.isFinite(at)) continue
    const back = nowMinute - Math.floor(at / MINUTE)
    if (back >= RIBBON_MINUTES) continue
    // A start a little ahead of the server's own clock (the two clocks are never exactly equal) belongs to the newest minute.
    const index = RIBBON_MINUTES - 1 - Math.max(0, back)
    const slot = slotOf(tick, end)
    starts += 1
    if (slot === 'failed') failed += 1
    if (WORSE[slot] > WORSE[slots[index]]) slots[index] = slot
  }

  const caption = starts === 0
    ? 'Did not run in the last hour.'
    : `Ran ${countOf(starts, 'time')} in the last hour${failed > 0 ? `, ${failed} failed` : ''}.`

  return { slots, starts, failed, caption }
}
