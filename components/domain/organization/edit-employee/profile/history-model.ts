/**
 * How the History is said: the names of its groups, one line for each change, the quiet line about when recording began, and which rows start a new day. Pure, so each
 * case is proved on its own (lib/organization/employee-history-model.test.ts).
 */
import type { HistoryChange, HistoryGroup, HistoryItem } from '@/services/organization/employee-record'
import { dayText, timeText } from './shared'

export const GROUPS: ReadonlyArray<{ id: HistoryGroup; label: string }> = [
  { id: 'profile', label: 'Profile' },
  { id: 'address', label: 'Address' },
  { id: 'job', label: 'Job' },
  { id: 'reporting', label: 'Reporting' },
  { id: 'status', label: 'Status' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'transfer', label: 'Transfers' },
  { id: 'emergency', label: 'Emergency contacts' },
  { id: 'responsibility', label: 'Responsibility' },
]

export const groupLabel = (id: HistoryGroup | null): string => (id === null ? 'All' : (GROUPS.find((group) => group.id === id)?.label ?? id))

/**
 * One change as a line: "Department: Sales → Finance" ("not set" stands for a value that was empty). A personal detail the server hides (`hidden`) says only that it
 * changed, with no values: "Address line 1: changed".
 */
export function changeLine(change: HistoryChange): string {
  if (change.hidden) return `${change.label}: changed`
  const from = change.from === null || change.from === '' ? 'not set' : change.from
  const to = change.to === null || change.to === '' ? 'not set' : change.to
  return `${change.label}: ${from} → ${to}`
}

/** The earliest of the dates recording began for the groups shown (null when none has begun). `group` null is every group. */
export function recordedSince(since: Partial<Record<HistoryGroup, string | null>> | null | undefined, group: HistoryGroup | null): string | null {
  if (!since) return null
  const candidates = group === null ? Object.values(since) : [since[group]]
  const dates = candidates.filter((value): value is string => typeof value === 'string' && dayText(value) !== '')
  if (dates.length === 0) return null
  return dates.reduce((earliest, value) => (value.slice(0, 10) < earliest.slice(0, 10) ? value : earliest))
}

/** "Recorded since 12 Mar 2026", or '' when recording has not begun. */
export function sinceLine(since: Partial<Record<HistoryGroup, string | null>> | null | undefined, group: HistoryGroup | null): string {
  const value = recordedSince(since, group)
  return value ? `Recorded since ${dayText(value)}` : ''
}

export type Row = { item: HistoryItem; day: string; time: string; startsDay: boolean }

/** The rows in the order given, each with its date and time as written, and whether it is the first of its day (the date shows once per day). */
export function rowsOf(items: ReadonlyArray<HistoryItem>): Row[] {
  let previous = ''
  return items.map((item) => {
    const day = dayText(item.occurred_at)
    const row = { item, day, time: timeText(item.occurred_at), startsDay: day !== previous }
    previous = day
    return row
  })
}
