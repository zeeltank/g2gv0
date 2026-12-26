/**
 * The time tracking button of a task (Chain C2 / W8, 25 Dec 2026): what the server sends about a task's timers and how the Time tab says it.
 *
 * Everything here is pure, so each rule is tested without a browser or a server. The times arrive as ISO text with their offset (`2026-12-25T10:00:00+00:00`) and are read
 * through `parseTaskTime`, the one reader every task screen uses, so a running clock is right in every browser zone.
 */

import { parseTaskTime } from './server-time'

export interface TimeEntry {
  id: string
  user_id: string
  /** The person's name, or null when their account is gone. */
  user: string | null
  started_at: string | null
  ended_at: string | null
  /** Whole minutes, once the timer is stopped. */
  minutes: number | null
  running: boolean
}

/** What `GET /task-management/workspace/{id}/time-entries` answers. */
export interface TimeEntriesData {
  /** The newest hundred, newest first. */
  entries: TimeEntry[]
  /** Of EVERY entry of the task, not only the ones listed. */
  total_minutes: number
  /** The timer THIS viewer has running on the task, or null. */
  running: { id: string; started_at: string | null } | null
}

/** `25 min`, `1 h`, `1 h 05 min`; `0 min` for nothing. */
export function formatMinutes(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(minutes) || 0))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')} min`
}

/** How long a timer has run, in whole seconds: from the moment the server named to `now`. Never negative (a clock a little behind the server's reads as zero). */
export function elapsedSeconds(startedAt: string | null | undefined, now: Date): number {
  const started = parseTaskTime(startedAt)
  if (!started) return 0
  return Math.max(0, Math.floor((now.getTime() - started.getTime()) / 1000))
}

/** `00:25:40`: a running clock. */
export function clockText(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  const two = (value: number) => String(value).padStart(2, '0')
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`
}

/** The sentence under the buttons when Start is not offered, or '' when it is. */
export function startHint(opts: { canTrack: boolean; completed: boolean; running: boolean }): string {
  if (opts.running) return ''
  if (!opts.canTrack) return 'Only the person this task is assigned to can track time on it.'
  if (opts.completed) return 'This task is completed. Reopen it to track more time.'
  return ''
}
