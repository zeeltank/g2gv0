/**
 * The Document Library: what a document's keeping time says on screen. Pure, so it can be tested without a browser.
 *
 * The server (Master setup > Documents > Keeping time of documents) puts two plain members on a row of the library when the organisation has set a keeping time: `retention_due_on`, the last day
 * the document is not marked (a plain day, or null for a document that is never marked, such as one another feature indexed), and `retention_over`, true once that day is behind us. This file only
 * READS them. Nothing here adds days to a date or knows what today is: a day is shown only when the server sent it, and a mark only when the server said so, so the screen and the lists can never
 * disagree.
 *
 * An organisation with no keeping time, and a server that does not know about it yet, send neither member. Then nothing about keeping time is drawn anywhere: no mark, no line, no filter.
 * Nothing is deleted and nobody is told: a mark is only a note so that a person can decide.
 */

import { formatDayFull, parseDay } from '@/lib/master-setup/dates'

/** What a row of the library may carry. Every member is optional: an older server sends none. */
export interface RetentionFields {
  retention_due_on?: string | null
  retention_over?: boolean
}

/** The word on the mark, the line in the detail and the filter. */
export const KEEPING_TIME_OVER = 'Keeping time over'

/** The value the search takes for the filter. */
export const RETENTION_FILTER_OVER = 'over'

/** What the empty list says while the filter is on and no document is past its keeping time (the list is not empty because the library is: it is empty because of the filter). */
export const NONE_OVER_TITLE = 'No document is past its keeping time'
export const NONE_OVER_TEXT = 'Turn off “Keeping time over” to see every document again.'

/** True when the server says this document's keeping time is over. Anything but a plain `true` (a missing member, null, the word "true") is not a mark. */
export function isKeepingTimeOver(row: RetentionFields | null | undefined): boolean {
  return row?.retention_over === true
}

/** The last day the document is not marked, as the server sent it, or null when it sent none, or something that is not a day. */
export function keepUntilDay(row: RetentionFields | null | undefined): string | null {
  const day = row?.retention_due_on

  return typeof day === 'string' && parseDay(day) !== null ? day : null
}

/** "Keep until 1 Jan 2028" for a row that has a day, else null. The day is written as text and as a UTC date, never through the browser's time zone, so everyone reads the organisation's day. */
export function keepUntilText(row: RetentionFields | null | undefined): string | null {
  const day = keepUntilDay(row)

  return day === null ? null : `Keep until ${formatDayFull(day)}`
}

/** True when the server put the keeping time on this row at all (the organisation has set one): the row says whether it is over, true or false. */
export function carriesKeepingTime(row: RetentionFields | null | undefined): boolean {
  return typeof row?.retention_over === 'boolean'
}

/**
 * True when the filter "Keeping time over" should be offered: the organisation has a keeping time (some row of the list on screen carries it), or the filter is on already, so that it can always be
 * turned off again, even when no document is over. With an older server, or no keeping time, there is no filter.
 */
export function offersKeepingTimeFilter(rows: ReadonlyArray<RetentionFields>, filterOn: boolean): boolean {
  return filterOn || rows.some(carriesKeepingTime)
}
