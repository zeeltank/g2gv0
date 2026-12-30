/**
 * The Employee Directory and people who have left (exit closes the doors, 30 Dec 2026), as plain functions.
 *
 * The list takes `former=hide|show|only` (the server's default is `hide`): a person who left is out of the list unless HR asks for them, and then each of them carries `is_former` and the
 * `last_working_day`. The "Show" choice has three answers in plain words; the first sends nothing at all, so the list is asked for exactly as it always was. A former employee is told apart by
 * a small neutral badge and, under the name, the day they left, written the way a person reads it.
 */

import { formatDay } from '@/lib/talent/my-format'

/** What the "Show" choice can be. */
export type FormerChoice = 'hide' | 'show' | 'only'

export const FORMER_DEFAULT: FormerChoice = 'hide'

export const FORMER_LABEL = 'Show'

/** The three choices, in the order they are offered. */
export const FORMER_CHOICES: ReadonlyArray<{ value: FormerChoice; label: string }> = [
  { value: 'hide', label: 'Current employees' },
  { value: 'show', label: 'Include former employees' },
  { value: 'only', label: 'Former employees only' },
]

/** The word on the badge. */
export const FORMER_BADGE = 'Former employee'

/** True for one of the three words; anything else (a stale saved value, nothing) is not a choice. */
export function isFormerChoice(value: unknown): value is FormerChoice {
  return value === 'hide' || value === 'show' || value === 'only'
}

/** The part of the list's request this choice adds: nothing for the default, so the request is the one that was always sent. */
export function formerParam(choice: FormerChoice): 'show' | 'only' | undefined {
  return choice === 'show' || choice === 'only' ? choice : undefined
}

/** True when the choice narrows or widens the list, so the screen can say that a filter is in force. */
export function formerIsFiltering(choice: FormerChoice): boolean {
  return choice !== FORMER_DEFAULT
}

/** What a row of the directory says about leaving. Both members are absent on a server that does not send them yet. */
export interface FormerRow {
  is_former?: boolean | null
  last_working_day?: string | null
}

/** True only for a row the server says is a former employee. */
export function isFormer(row: FormerRow): boolean {
  return row.is_former === true
}

/** "Left on 18 Dec 2026" under the name, or null for a person who has not left or whose day the server did not send. */
export function leftOn(row: FormerRow): string | null {
  if (!isFormer(row)) return null

  const day = formatDay(row.last_working_day)

  return day === null ? null : `Left on ${day}`
}
