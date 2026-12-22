/**
 * Task management: the due time the server suggests on the Create Task form. Pure, so the rules about what may be filled in and what may not can be tested without a browser.
 *
 * ── NO CLOCK HERE ───────────────────────────────────────────────────────────
 *
 * The server counts the working hours (weekly offs, holidays and half days included) and answers with a day and a time. This file never adds hours to anything: it reads the
 * answer, and decides whether the form may take it.
 *
 * ── WHAT MAY BE FILLED IN ───────────────────────────────────────────────────
 *
 * The form takes the server's day only when the due date is EMPTY or still holds the very value this feature put there last. A day a person typed or picked is never overwritten,
 * and a time they typed is never overwritten either (the time is filled only when the end time is empty or is the one this feature filled). When the priority has no clock, only what
 * this feature filled is taken back out. So `fill` (what was put in, and the hours behind it) is the one thing that tells the feature's own value from a person's.
 */

import { clockText } from '@/lib/master-setup/task-sla'
import { formatDay, parseDay } from '@/lib/master-setup/dates'

/** What this feature put into the form, and the working hours the server gave for it. */
export interface SlaFill {
  /** `Y-m-d`. */
  dueDate: string
  /** `HH:MM`, or null when the end time was not filled (a person had typed one). */
  timeEnd: string | null
  hours: number
}

/** The two fields of the form the feature may fill. Empty string is "nothing typed". */
export interface SlaFields {
  dueDate: string
  timeEnd: string
}

/** What the server's answer comes to once read: a clock, no clock, or something that is not an answer at all. */
export type SlaAnswer =
  | { kind: 'clock'; hours: number; dueDate: string; timeEnd: string | null }
  | { kind: 'none' }

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/

/**
 * The server's answer, read defensively. `null` when it is not an answer (nothing is changed then); `{kind: 'none'}` when the priority has no clock (hours, day and time all null);
 * `{kind: 'clock'}` when there are hours and a day. Hours without a readable day are not an answer.
 */
export function readAnswer(raw: unknown): SlaAnswer | null {
  if (typeof raw !== 'object' || raw === null) return null

  const row = raw as Record<string, unknown>
  const hours = row.hours

  // An explicit null is the server saying "no clock"; a member that is missing is not an answer at all.
  if (hours === null) return { kind: 'none' }
  if (typeof hours !== 'number' || !Number.isInteger(hours) || hours < 1) return null

  const dueDate = typeof row.due_date === 'string' && parseDay(row.due_date) !== null ? row.due_date : null
  if (dueDate === null) return null

  const found = typeof row.time_end === 'string' ? CLOCK.exec(row.time_end.trim()) : null

  return { kind: 'clock', hours, dueDate, timeEnd: found ? `${found[1]}:${found[2]}` : null }
}

/** True when the form's due date is a day the feature may write over: nothing typed, or exactly what the feature filled last. */
export function ownsDate(fields: SlaFields, fill: SlaFill | null): boolean {
  return fields.dueDate === '' || (fill !== null && fields.dueDate === fill.dueDate)
}

/** True when the form's end time may be written over: nothing typed, or exactly what the feature filled last. */
export function ownsTime(fields: SlaFields, fill: SlaFill | null): boolean {
  return fields.timeEnd === '' || (fill !== null && fill.timeEnd !== null && fields.timeEnd === fill.timeEnd)
}

export interface SlaOutcome {
  fields: SlaFields
  fill: SlaFill | null
}

/**
 * What the form holds after the server's answer. Never overwrites a day or a time a person chose; takes back only what the feature itself filled.
 *
 *  - no answer (null): nothing changes.
 *  - a clock: if the day is the person's, nothing changes (and the feature owns nothing any more); else the day is filled, and the end time too when no time was typed.
 *  - no clock: the day and the time the feature filled are emptied, and only those.
 */
export function applyAnswer(fields: SlaFields, fill: SlaFill | null, answer: SlaAnswer | null): SlaOutcome {
  if (answer === null) return { fields, fill }

  if (answer.kind === 'none') {
    return {
      fields: {
        dueDate: fill !== null && fields.dueDate === fill.dueDate ? '' : fields.dueDate,
        timeEnd: fill !== null && fill.timeEnd !== null && fields.timeEnd === fill.timeEnd ? '' : fields.timeEnd,
      },
      fill: null,
    }
  }

  if (!ownsDate(fields, fill)) return { fields, fill: null }

  const takesTime = ownsTime(fields, fill)

  return {
    fields: { dueDate: answer.dueDate, timeEnd: takesTime ? (answer.timeEnd ?? '') : fields.timeEnd },
    fill: { dueDate: answer.dueDate, timeEnd: takesTime ? answer.timeEnd : null, hours: answer.hours },
  }
}

/** What the quiet line under the due date says: the day, the time when the feature filled it, and the hours behind it. Null when the line is not to be shown. */
export interface SlaNote {
  dueDate: string
  timeEnd: string | null
  hours: number
}

/** The note, only while the form still holds what the feature filled (a day the person changed is theirs, and says nothing). */
export function noteFor(fields: SlaFields, fill: SlaFill | null): SlaNote | null {
  if (fill === null || fields.dueDate !== fill.dueDate) return null

  return { dueDate: fill.dueDate, timeEnd: fill.timeEnd !== null && fields.timeEnd === fill.timeEnd ? fill.timeEnd : null, hours: fill.hours }
}

/** "Due 5 Jan, 11:00 AM: 4 working hours after you create it. You can change it." (the year is said when the day is not in this year; no time when none was filled). */
export function noteText(note: SlaNote, today: string): string {
  const day = formatDay(note.dueDate, today)
  const when = note.timeEnd === null ? day : `${day}, ${clockText(note.timeEnd)}`

  return `Due ${when}: ${note.hours} working ${note.hours === 1 ? 'hour' : 'hours'} after you create it. You can change it.`
}
