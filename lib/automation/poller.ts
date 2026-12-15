/**
 * Looking again every so often, but only while somebody can see the screen.
 *
 * The clock strip asks the server whether the clock is running once a minute. Three rules, each one a way a naive `setInterval` goes wrong:
 *
 *  - NEVER FASTER than `everyMs`: the next look is timed from when the last one STARTED, and never begins while one is still running, so a slow server cannot pile requests up.
 *    And never SLOWER either: a clock that goes backwards cannot make the wait longer than `everyMs`.
 *  - NOT WHILE HIDDEN: a tab in the background looks at nothing, and no timer runs at all (a hidden tab that kept ticking would wake the server for nobody).
 *  - FRESH ON RETURN: coming back to the tab looks at once if the last look is older than `everyMs`, and otherwise waits out the rest of the minute, so switching tabs back
 *    and forth cannot be used to poll faster.
 *
 * The timers and the tab's visibility are passed in, so the rules can be tested by moving a clock by hand instead of waiting a minute. Pure of React and of the browser.
 * Tested in lib/automation/poller.test.ts.
 */

export interface PollerEnv {
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  /** Milliseconds since some fixed moment; only differences are used. */
  now(): number
  /** Is the screen being looked at? */
  visible(): boolean
}

export interface Poller {
  /** Begin: looks now (when visible) and keeps looking. */
  start(): void
  /** Tell the poller the tab was shown or hidden. */
  visibilityChanged(): void
  /** Look now, outside the schedule (a person pressed "Try again"). It still never overlaps a look in progress. */
  refresh(): void
  /** End for good: no further look, and the answer of one in progress is left to the caller to ignore. */
  stop(): void
}

export function createPoller(look: () => Promise<void>, everyMs: number, env: PollerEnv): Poller {
  let timer: unknown = null
  let running = false
  let stopped = false
  let lastStart = Number.NEGATIVE_INFINITY

  const clear = () => {
    if (timer !== null) env.clearTimeout(timer)
    timer = null
  }

  /**
   * How long until the next look is due. Never more than `everyMs`: if the clock it is given has gone BACKWARDS since the last look started (a calendar clock put back, or
   * corrected by the network), a plain subtraction would say "an hour and a minute" and the screen would go an hour without looking. The hook gives it a monotonic clock, which
   * cannot do this; the cap is for any other clock it is given.
   */
  const untilNext = () => Math.min(everyMs, lastStart + everyMs - env.now())

  const schedule = (delay: number) => {
    clear()
    if (stopped || !env.visible()) return
    timer = env.setTimeout(() => { timer = null; void go() }, Math.max(0, delay))
  }

  async function go(): Promise<void> {
    if (stopped || running) return
    clear()
    running = true
    lastStart = env.now()
    try {
      await look()
    } catch {
      // The caller's `look` reports its own failures; the poller's job is only to keep the rhythm.
    } finally {
      running = false
      schedule(untilNext())
    }
  }

  return {
    start() {
      stopped = false
      if (env.visible()) void go()
    },
    visibilityChanged() {
      if (stopped) return
      if (!env.visible()) {
        clear()

        return
      }
      if (running || timer !== null) return
      const wait = untilNext()
      if (wait <= 0) void go()
      else schedule(wait)
    },
    refresh() {
      void go()
    },
    stop() {
      stopped = true
      clear()
    },
  }
}
