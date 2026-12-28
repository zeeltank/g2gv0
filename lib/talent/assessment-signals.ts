/**
 * THE TWO HINTS A CANDIDATE'S PAGE SENDS ABOUT ITSELF (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026): the candidate left the page, and the candidate pasted into an answer.
 * Pure: no React, no `fetch`, no global timers. The page hands in `send` (and, in a test, the clock and the timers).
 *
 * A HINT IS FOR A PERSON TO READ BESIDE THE RESULT. It fails nobody, holds nobody back and lowers nothing, so this code is built to be quiet and to cost the candidate NOTHING:
 *   - it never blocks: `note` returns at once, a `send` that throws or rejects is swallowed, and nothing here is ever shown to the candidate;
 *   - it never reads what was pasted or what was typed: the only thing it is told is THAT a paste happened;
 *   - it never sends more than the server takes: at most one request per kind every 10 seconds, each with a count of 1 to 20 (the server's own limit); what does not fit waits for the next
 *     look, and nothing waiting is ever more than 999 (the number the server stops at);
 *   - a departure counts once: the tab being hidden and the window losing focus are two events of ONE departure, so a second one within 3 seconds is ignored.
 *
 * `flush` is for the two moments the 10-second rule must not hold a hint back: just before Submit (the server stops counting once the test is handed in) and when the page is hidden or
 * closed. Its requests are marked `keepalive`, so the browser lets them finish after the page is gone.
 */

export type SignalType = 'left_page' | 'pasted'

/** At most one request of a kind in this many ms (a flush is the exception). */
export const SIGNAL_GAP_MS = 10_000
/** A second "left the page" within this many ms of a counted one is the same departure. */
export const LEFT_PAGE_SAME_DEPARTURE_MS = 3_000
/** The most one request may carry (the server answers 422 above it). */
export const SIGNAL_MAX_COUNT = 20
/** The most a page ever holds back waiting to be sent (the server's counters stop at 999). */
export const SIGNAL_MAX_PENDING = 999

export interface SignalBatcherDeps {
  send: (type: SignalType, count: number, options: { keepalive: boolean }) => unknown
  /** The time now, in ms. Default: `Date.now()`. */
  now?: () => number
  /** Default: `setTimeout`. */
  setTimer?: (run: () => void, ms: number) => unknown
  /** Default: `clearTimeout`. */
  clearTimer?: (handle: unknown) => void
}

type Slot = { pending: number; lastSentAt: number | null; timer: unknown }

export function createSignalBatcher(deps: SignalBatcherDeps) {
  const now = deps.now ?? (() => Date.now())
  const setTimer = deps.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms))
  const clearTimer = deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>))

  const slots: Record<SignalType, Slot> = {
    left_page: { pending: 0, lastSentAt: null, timer: null },
    pasted: { pending: 0, lastSentAt: null, timer: null },
  }
  let lastDepartureAt: number | null = null
  let disposed = false

  /** Sends what is waiting of one kind (up to one request's worth) and answers when the request is over; it never rejects. */
  function transmit(type: SignalType, keepalive: boolean): Promise<void> {
    const slot = slots[type]

    if (slot.timer !== null) {
      clearTimer(slot.timer)
      slot.timer = null
    }
    if (slot.pending <= 0) return Promise.resolve()

    const count = Math.min(slot.pending, SIGNAL_MAX_COUNT)
    slot.pending -= count
    slot.lastSentAt = now()

    let outcome: Promise<unknown>
    try {
      outcome = Promise.resolve(deps.send(type, count, { keepalive }))
    } catch {
      outcome = Promise.resolve()
    }

    // more than one request's worth was waiting: the rest goes with the next window
    if (slot.pending > 0) schedule(type)

    return outcome.then(
      () => undefined,
      () => undefined,
    )
  }

  /** Sends now when the 10-second gap since the last request of this kind has passed, else once it has. */
  function schedule(type: SignalType, keepalive = false) {
    const slot = slots[type]
    if (disposed || slot.pending <= 0 || slot.timer !== null) return

    const wait = slot.lastSentAt === null ? 0 : Math.max(0, slot.lastSentAt + SIGNAL_GAP_MS - now())
    if (wait === 0) {
      void transmit(type, keepalive)
      return
    }

    slot.timer = setTimer(() => {
      slot.timer = null
      void transmit(type, false)
    }, wait)
  }

  return {
    /**
     * Something happened: the page was left, or an answer was pasted into. `keepalive` is for a page that is being hidden (the request must outlive it).
     * Returns whether it was counted (a second departure within 3 seconds is the same one).
     */
    note(type: SignalType, keepalive = false): boolean {
      if (disposed) return false

      const at = now()
      if (type === 'left_page') {
        if (lastDepartureAt !== null && at - lastDepartureAt < LEFT_PAGE_SAME_DEPARTURE_MS) return false
        lastDepartureAt = at
      }

      slots[type].pending = Math.min(SIGNAL_MAX_PENDING, slots[type].pending + 1)
      schedule(type, keepalive)

      return true
    },

    /** Sends everything waiting NOW, whatever the 10-second rule says (just before Submit, and when the page is hidden). Resolves when the requests are over; never rejects. */
    flush(): Promise<void> {
      return Promise.all([transmit('left_page', true), transmit('pasted', true)]).then(() => undefined)
    },

    /** The page is gone: nothing more is counted or sent, and no timer is left running. */
    dispose() {
      disposed = true
      for (const slot of Object.values(slots)) {
        if (slot.timer !== null) clearTimer(slot.timer)
        slot.timer = null
      }
    },

    /** What is waiting to be sent, by kind (for a test). */
    pending(): Record<SignalType, number> {
      return { left_page: slots.left_page.pending, pasted: slots.pasted.pending }
    },
  }
}

export type SignalBatcher = ReturnType<typeof createSignalBatcher>

/**
 * Waits for `work` to be over, but never longer than `ms` (and never rejects): a hint that hangs must not hold up what the candidate is doing. The timer is cleared as soon as `work` is over,
 * so nothing is left pending.
 */
export function settleWithin(work: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    const over = () => {
      clearTimeout(timer)
      resolve()
    }
    work.then(over, over)
  })
}
