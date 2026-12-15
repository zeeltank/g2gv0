/**
 * Several newest-first lists of runs merged into one that is certain to be in order.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 *
 * The server's run list takes ONE status. "Needs attention" is two (failed, missed) and "Running and waiting" is three, so the screen asks for each and merges them. Merging
 * the pages is not just sorting them: if "failed" has loaded runs 100 down to 80 and has more, a loaded "missed" run 50 must NOT be shown yet, because failed runs 79 to 51
 * (not loaded) belong above it. Showing it would put it in the wrong place, and the next "Show more" would make rows appear above it: the list would jump under the reader.
 *
 * So a loaded run is shown only when it is at least as new as the oldest run of every source that still has more (`horizon`). Everything older waits, already loaded, until
 * the next page of that source moves the horizon down. When no source has more, everything is shown. Run ids rise with time (the server sorts by id), so the id is the order.
 *
 * A module's screen needs nothing more of this file: the server filters its runs by module, so every source already holds only that module's runs and the horizon is exact.
 *
 * Pure. Tested in lib/automation/merge-runs.test.ts.
 */

import type { AutomationRun } from '@/lib/platform/automations'

export interface RunSource {
  /** Everything loaded so far from this source, newest first. */
  rows: readonly AutomationRun[]
  /** The server said there is a further page. */
  hasMore: boolean
  /**
   * When each run of `rows` was READ, in the same order (the server's own clock in milliseconds, the `now` of the page it came in). A run two sources both hold is shown as it
   * was read last: it may have moved from waiting to running, or been tried again, between the two reads. Left out, nothing says which copy is newer and the first one stays.
   */
  readAt?: readonly number[]
}

export interface MergedRuns {
  rows: AutomationRun[]
  /** There is more to load, or some of what is loaded is waiting behind the horizon. */
  hasMore: boolean
  /** How many loaded runs are waiting behind the horizon. */
  held: number
}

export function mergeRunSources(sources: readonly RunSource[]): MergedRuns {
  let horizon: number | null = null
  for (const source of sources) {
    if (!source.hasMore || source.rows.length === 0) continue
    const oldest = Math.min(...source.rows.map((run) => run.id))
    horizon = horizon === null ? oldest : Math.max(horizon, oldest)
  }

  // One copy of each run: the one that was read last (the first of two read at the same moment, or of two with no read time).
  const freshest = new Map<number, { run: AutomationRun; at: number }>()
  for (const source of sources) {
    source.rows.forEach((run, index) => {
      const at = source.readAt?.[index] ?? 0
      const have = freshest.get(run.id)
      if (!have || at > have.at) freshest.set(run.id, { run, at })
    })
  }
  const loaded = [...freshest.values()].map((entry) => entry.run).sort((a, b) => b.id - a.id)

  const shown = loaded.filter((run) => horizon === null || run.id >= horizon)
  const held = loaded.filter((run) => horizon !== null && run.id < horizon).length

  return { rows: shown, hasMore: sources.some((source) => source.hasMore), held }
}
