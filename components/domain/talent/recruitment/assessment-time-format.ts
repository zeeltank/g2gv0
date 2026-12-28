import type { CandidateReportRoundApi } from '@/types/recruitment'

/**
 * THE WORDS OF A TEST'S TIME AND OF ITS INTEGRITY HINTS, as HR reads them in the candidate report (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026). Pure, so each sentence can be
 * read and tested on its own.
 *
 * A HINT IS NOT A VERDICT. Nothing here says a candidate cheated, nothing is red, and the line about the hints is always followed by the sentence that says so. Every number is optional: a
 * server that has not got the clock sends none of them, and then there is nothing to say (the functions answer null, and the screen draws nothing).
 */

/** Said after the counts, every time they are shown. */
export const HINT_NOTE = 'A hint, not proof: nothing is failed because of it.'

/** The flag `timed_out`: the test was handed in after the time ran out, by the candidate or by the server's sweeper. The words are true for both (the lead's review, 28 Dec 2026). */
export const TIMED_OUT_LINE = 'Handed in after the time ran out.'

/** The flag `time_extended`: HR gave this candidate more time. */
export const EXTENDED_LINE = 'The hiring team gave this candidate more time.'

const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)

/** "14 min", "1 h 5 min", "2 h", and "under 1 min" for less than half a minute. */
export function durationText(seconds: number): string {
  if (seconds < 30) return 'under 1 min'

  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** "Over by 2 min", and "Over by less than a minute". */
export function overText(seconds: number): string {
  return seconds < 60 ? 'Over by less than a minute' : `Over by ${durationText(seconds)}`
}

const times = (count: number) => `${count} ${count === 1 ? 'time' : 'times'}`

/** "Left the page 3 times · Pasted 2 times": only the counts above zero, or null when there are none. */
export function hintsLine(round: Pick<CandidateReportRoundApi, 'integrity'>): string | null {
  const left = whole(round.integrity?.left_page) ?? 0
  const pasted = whole(round.integrity?.pasted) ?? 0
  const parts = [left > 0 ? `Left the page ${times(left)}` : null, pasted > 0 ? `Pasted ${times(pasted)}` : null].filter((part): part is string => part !== null)

  return parts.length > 0 ? parts.join(' · ') : null
}

/**
 * "Time taken 14 min of 20" (and "Time taken 14 min" when the time allowed is not known), or null when the server did not say how long the test took.
 *
 * The time ALLOWED is read from `time_limit_minutes` when a server sends it; otherwise, for a test that ran over, it is what is left when the overtime is taken off the time taken (the
 * server measures the overtime from the deadline, so an extension is included). A test that stayed within its time, on a server that does not send the limit, has no "of N": it is
 * never guessed.
 */
export function timeTakenLine(round: Pick<CandidateReportRoundApi, 'time_taken_s' | 'overtime_s' | 'time_limit_minutes'>): { taken: string; over: string | null } | null {
  const taken = whole(round.time_taken_s)
  if (taken === null) return null

  const over = whole(round.overtime_s)
  const limit = typeof round.time_limit_minutes === 'number' && round.time_limit_minutes > 0 ? round.time_limit_minutes : null
  const allowed = limit !== null ? limit : over !== null && over > 0 && taken - over >= 60 ? Math.round((taken - over) / 60) : null

  return {
    taken: `Time taken ${durationText(taken)}${allowed !== null ? ` of ${allowed}` : ''}`,
    over: over !== null && over > 0 ? overText(over) : null,
  }
}

/** Everything one test of the report says about its time and its hints, or null when it has nothing to say. */
export function roundTimeNotes(round: Pick<CandidateReportRoundApi, 'time_taken_s' | 'overtime_s' | 'time_limit_minutes' | 'integrity' | 'flags'>): {
  time: { taken: string; over: string | null } | null
  hints: string | null
  timedOut: boolean
  extended: boolean
} | null {
  const time = timeTakenLine(round)
  const hints = hintsLine(round)
  const flags = Array.isArray(round.flags) ? round.flags : []
  const timedOut = flags.includes('timed_out')
  const extended = flags.includes('time_extended')

  return time || hints || timedOut || extended ? { time, hints, timedOut, extended } : null
}

/** "28 Dec, 12:45 pm": when a test now ends, as the person reading is used to seeing times (the browser's own time zone), or null when the server did not say. */
export function endTimeText(value: string | null | undefined, timeZone?: string): string | null {
  if (!value) return null

  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return null

  return at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) })
}
