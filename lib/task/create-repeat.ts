/**
 * "Repeat" of the Assign Task form (Chain C2 / W7, 25 Dec 2026).
 *
 * The create route (`POST /task`, one row per person) has never repeated anything: for several assignees it writes one row dated `repeat_until` and stops. What repeats is the
 * recurrence engine (`PUT /task-management/workspace/{id}/recurrence`), which turns a rule into real task rows. So a repeating assignment is two steps: the task is made on its
 * START date, then each task that was made is given the rule "every N days, up to and including the Repeat until date".
 *
 * Everything here is pure (the one call to the server is handed in), so each decision is tested without a browser or a server.
 */

import { reasonText } from './project-link'

/** The most the form offers: the select runs from 1 to 14 days. */
const MAX_INTERVAL = 14

/** How far ahead the server makes the repeats right now; later ones are added by the daily job as their dates come within it. */
export const HORIZON_DAYS = 90

/** A whole interval from 1 to 14; anything else (an empty box, text) is every day. */
export function intervalOf(value: string | number): number {
  const number = Math.trunc(Number(value))
  return Number.isFinite(number) && number >= 1 ? Math.min(number, MAX_INTERVAL) : 1
}

/**
 * Why Repeat is not offered, as a sentence, or '' when it is. A repeated task is an ordinary task: the copies would not be put in the project, would not get the customer and would
 * not wait for the same tasks, and nothing would say so. The form says it instead.
 */
export function repeatBlocker(opts: { projectChosen: boolean; customerChosen: boolean; dependencyCount: number }): string {
  const named = [
    opts.projectChosen ? 'a project' : '',
    opts.customerChosen ? 'a customer' : '',
    opts.dependencyCount > 0 ? '“Waits for” tasks' : '',
  ].filter(Boolean)
  if (!named.length) return ''
  const list = named.length === 1 ? named[0] : `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`
  return `Repeat is not available with ${list}: the repeated tasks would not be linked to ${named.length === 1 ? 'it' : 'them'}.`
}

/**
 * What the create call sends for the repeat and the date. A task that does not repeat is due on the date, and the server needs a repeat of at least 1 day, so 1. A task that repeats is
 * made on its START date (the server dates the row it makes by `repeat_until`), and the "Repeat until" date goes to the rule instead.
 */
export function createFields(opts: { repeatOn: boolean; repeatDays: string; startDate: string; dueDate: string }): { repeatDays: string; dueDate: string } {
  return opts.repeatOn
    ? { repeatDays: String(intervalOf(opts.repeatDays)), dueDate: opts.startDate }
    : { repeatDays: '1', dueDate: opts.dueDate }
}

/** The rule every created task is given. `until` is the day itself, included. */
export function seriesRule(opts: { repeatDays: string; until: string }): { frequency: 'daily'; interval: number; until: string } {
  return { frequency: 'daily', interval: intervalOf(opts.repeatDays), until: opts.until }
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** The day `days` after a `YYYY-MM-DD` day, on the calendar (UTC arithmetic: a clock change never moves it). */
function dayAfter(day: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** True when the first repeat would fall after the "Repeat until" day, so the rule would make nothing. Both days are `YYYY-MM-DD`; an empty one answers false (it is asked for elsewhere). */
export function repeatHasNoCopy(startDate: string, until: string, interval: number): boolean {
  const first = dayAfter(startDate, intervalOf(interval))
  return first !== null && /^\d{4}-\d{2}-\d{2}$/.test(until) && first > until
}

/** The sentence under "Repeat until" when the rule would make nothing. */
export const REPEAT_TOO_SHORT = "Repeat until is before the first repeat. Pick a later date, or choose “Doesn't repeat”."

/** What the form says under the repeat choice while it repeats. Sundays are not skipped: the old behaviour of the form was that it did, so this says it plainly. */
export function repeatHint(interval: number): string {
  const every = interval === 1 ? 'every day' : `every ${interval} days`
  return `A task is made ${every} from the start date, up to and including the Repeat until date. Sundays are not skipped.`
}

/** True when a "Repeat until" day is further ahead than the server makes the repeats now. */
export function beyondHorizon(until: string, today: Date): boolean {
  const limit = dayAfter(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`, HORIZON_DAYS)
  return limit !== null && /^\d{4}-\d{2}-\d{2}$/.test(until) && until > limit
}

/** The text under the success message: how many repeats were made, and that the rest of a long series follows by itself. */
export function upcomingText(created: number, opts: { beyondHorizon?: boolean } = {}): string {
  const made = created === 1 ? '1 upcoming task created.' : `${created} upcoming tasks created.`
  return opts.beyondHorizon && created > 0 ? `${made} The rest are made automatically as their dates come within ${HORIZON_DAYS} days.` : made
}

/** A sentence with its full stop: the server's message ends without one. */
export function endSentence(text: string): string {
  const trimmed = text.trim()
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

export interface SeriesResult {
  /** Repeats made across every task that went through. */
  created: number
  /** The ids that could not be set to repeat, still to try. */
  failed: string[]
  /** What the first refusal was. */
  reason: unknown
}

/**
 * Gives each task the rule, one after the other (the server writes a series row by row, so two at once would only race), and says which could not be done. A refusal does not stop the
 * rest. The rule is idempotent on the server, so trying a failed id again is safe, and an id that went through is never tried twice: pass only the failed ones the next time.
 */
export async function applySeries(
  ids: string[],
  rule: { frequency: string; interval: number; until: string },
  setRule: (id: string, rule: { frequency: string; interval: number; until: string }) => Promise<{ created: number }>,
): Promise<SeriesResult> {
  const failed: string[] = []
  let created = 0
  let reason: unknown
  for (const id of ids) {
    try {
      created += (await setRule(id, rule)).created
    } catch (failure) {
      if (!failed.length) reason = failure
      failed.push(id)
    }
  }
  return { created, failed, reason }
}

/** The task(s) were saved and the repeat did not take: says both, and gives the server's reason. */
export function repeatFailureSentence(opts: { failed: number; total: number; reason: unknown }): string {
  const head = opts.total <= 1 ? 'The task was' : opts.failed >= opts.total ? `The ${opts.total} tasks were` : `${opts.failed} of the ${opts.total} tasks were`
  return `${head} saved but could not be set to repeat: ${reasonText(opts.reason)}.`
}

/** Added while the window stays open after a refused repeat, so the person knows Assign task will try the repeat again and will not make the tasks twice. */
export const REPEAT_RETRY_HINT = 'Press Assign task to try the repeat again; the tasks are not made a second time. Or close this window and set Repeat from each task.'

/** Said when the server did not name the task it made, so there is nothing to give a rule to. */
export const REPEAT_NO_ID = 'The task was saved, but the server did not say which task it made, so it could not be set to repeat. Set Repeat from the task itself.'

/** Said when several people were assigned and a replayed request named only one of the tasks. */
export function repeatMissedSome(assigned: number, named: number): string {
  return `${assigned} people were assigned, but the server named only ${named === 1 ? 'one of the tasks' : `${named} of the tasks`}, so only that many repeat. Set Repeat from the others.`
}
