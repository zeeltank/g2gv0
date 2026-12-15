/**
 * The server's clock against the visitor's.
 *
 * "How long ago did it run", "was it due and did not start" and "is the clock late" are questions about TIME ON THE SERVER. A visitor's computer can be minutes fast or slow
 * (a laptop that was asleep, a wrong date, a different network time), and measuring against it says "the clock has stopped" about a healthy system, or "running" about a stopped
 * one. The list, the runs and the clock health therefore carry `now`: the server's own time when it answered. This turns that into one number, the OFFSET, taken at the
 * moment the answer arrived; adding it to the visitor's clock later gives "now, as the server sees it", with the visitor's clock used only to measure the seconds since.
 *
 * Pure. Tested in lib/automation/server-clock.test.ts.
 */

/** The offset in milliseconds to ADD to the visitor's `Date.now()` to get the server's time; 0 when the server did not say or said something unreadable. */
export function clockOffset(serverNow: string | null | undefined, receivedAtMs: number): number {
  if (typeof serverNow !== 'string' || serverNow === '') return 0
  const server = Date.parse(serverNow)
  if (!Number.isFinite(server) || !Number.isFinite(receivedAtMs)) return 0

  return server - receivedAtMs
}

/** "Now, as the server sees it": the visitor's clock plus the offset measured when the last answer arrived. */
export function serverNow(offsetMs: number, browserNowMs: number = Date.now()): Date {
  return new Date(browserNowMs + (Number.isFinite(offsetMs) ? offsetMs : 0))
}
