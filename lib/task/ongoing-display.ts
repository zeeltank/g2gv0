/**
 * What a screen shows for an ongoing responsibility, and which controls it hides (Track F2, 8 Dec 2026, CONTRACT C9, C10.3, C10.6).
 *
 * "Ongoing" is the word where a due date would be: never "No due date", never overdue, never in a day cell, never offered Complete, Ask for more time, Repeat, Reminder or
 * Create follow-up. Where the server says what a person may do (`can.*`) it is followed; where it is silent (an older back end) or says yes to something an ongoing task can never
 * do, the kind decides. The rest of this file is the small decisions the task screens share so that a card, a list and a panel say the same thing. Everything is pure.
 */

import type { MyTaskGroup, WorkspaceQuick } from '@/types/task-management'
import { isOngoing } from './task-kind'
import { safeInternalHref } from './task-source'

/* ── the words ───────────────────────────────────────────────────────── */

export const ONGOING_LABEL = 'Ongoing'
/** What a screen reader adds after the visible word, so the badge's accessible text is the whole description. */
export const ONGOING_SR_SUFFIX = ' responsibility - no due date, ends when the owner changes'
export const ONGOING_DESCRIPTION = `${ONGOING_LABEL}${ONGOING_SR_SUFFIX}`
/** The Dates row of the detail panel. */
export const ONGOING_DATES_TEXT = 'Ongoing - ends when the owner changes'

/* ── the due cell ────────────────────────────────────────────────────── */

export type DueDisplay = { kind: 'ongoing' } | { kind: 'date'; text: string } | { kind: 'none'; text: string }

/**
 * What goes where a due date would be. An ongoing task says so; a task with a date prints it as the screen formats dates; a task with neither keeps the screen's own empty text
 * (some print "No due date", some "-"): that is a forgotten date, and it must not look like a responsibility.
 */
export function dueDisplay(task: { source?: unknown; due_date?: string | null }, formatDate: (iso: string) => string, emptyText: string): DueDisplay {
  if (isOngoing(task)) return { kind: 'ongoing' }
  return task.due_date ? { kind: 'date', text: formatDate(task.due_date) } : { kind: 'none', text: emptyText }
}

/* ── the detail panel ────────────────────────────────────────────────── */

/** The server's `can` flags that matter here. `complete` and `set_due_date` are new (C10.3); an older back end sends neither. */
export interface CanFlags {
  update_status?: boolean
  manage?: boolean
  request_extension?: boolean
  complete?: boolean
  set_due_date?: boolean
  delete?: boolean
}

export interface TaskControls {
  ongoing: boolean
  /** Whether the "Completed" status is offered. */
  canComplete: boolean
  /** Whether the dates can be written (the edit form's date, time and repeat fields). */
  canSetDueDate: boolean
  canRequestExtension: boolean
  showRepeat: boolean
  showReminder: boolean
  canFollowUp: boolean
  /** The server refuses to delete a responsibility (C10.3), so it is not offered. */
  canDelete: boolean
}

/**
 * Which controls a task is offered. For an ordinary task the server's flags rule (an absent flag is "allowed": the task was always completable and datable). For an ongoing task
 * the kind is a floor: nothing the person can do ends it or gives it a date, whatever a flag says.
 */
export function taskControls(task: { source?: unknown; can?: CanFlags | null }): TaskControls {
  if (isOngoing(task)) {
    return { ongoing: true, canComplete: false, canSetDueDate: false, canRequestExtension: false, showRepeat: false, showReminder: false, canFollowUp: false, canDelete: false }
  }
  const can = task.can ?? undefined
  return {
    ongoing: false,
    canComplete: can?.complete !== false,
    canSetDueDate: can?.set_due_date !== false,
    canRequestExtension: can?.request_extension === true,
    showRepeat: true,
    showReminder: true,
    canFollowUp: can?.manage === true,
    canDelete: can?.delete === true,
  }
}

/** The status picker without "Completed" (every status in that category, custom ones too) when completing is not allowed. */
export function filterStatusChoices<T extends { category: string }>(options: readonly T[], allowComplete: boolean): T[] {
  return allowComplete ? [...options] : options.filter((option) => option.category !== 'COMPLETED')
}

/* ── My Tasks: a card opens the list it counts ───────────────────────── */

export type MyTaskCard = 'due_today' | 'on_hold' | 'in_progress' | 'completed_this_month'

export interface CardQuery {
  group: MyTaskGroup
  /** A system category, or `all`. */
  status: string
  /** `YYYY-MM-DD`: only work completed on or after this day. */
  completedSince: string | null
}

/** `YYYY-MM-01` for the month `now` is in, in the viewer's own calendar. */
export function firstOfMonth(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

/**
 * The list a card opens. "Finished this month" counts work completed this month, so the list it opens must be that and not every completed task there has ever been (the card
 * said 4 and the list said 312).
 */
export function cardQuery(card: MyTaskCard, now: Date = new Date()): CardQuery {
  switch (card) {
    case 'due_today': return { group: 'due_today', status: 'all', completedSince: null }
    case 'on_hold': return { group: 'all', status: 'ON HOLD', completedSince: null }
    case 'in_progress': return { group: 'all', status: 'IN-PROGRESS', completedSince: null }
    case 'completed_this_month': return { group: 'all', status: 'COMPLETED', completedSince: firstOfMonth(now) }
  }
}

/** Every group My Tasks knows, so an address that names one it does not is ignored rather than sent to the server. */
export const MY_TASK_GROUPS: readonly MyTaskGroup[] = ['all', 'today', 'due_today', 'upcoming', 'recent', 'subordinates', 'ongoing']

/** The group named in a page address (`?group=ongoing`), or null. */
export function groupFromSearch(search: string): MyTaskGroup | null {
  const value = new URLSearchParams(search).get('group')
  return MY_TASK_GROUPS.find((group) => group === value) ?? null
}

/** The address of My Tasks opened on the standing responsibilities. `base` is My Tasks's own route, as the sidebar resolves it. */
export function myTasksOngoingHref(base: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}group=ongoing`
}

/* ── the Task Dashboard ──────────────────────────────────────────────── */

export interface DashboardPick {
  quick: WorkspaceQuick | null
  kind: 'ongoing' | null
}

/** A quick chip replaces the Ongoing filter: one at a time, as the chips always were. */
export function pickQuick(current: DashboardPick, next: WorkspaceQuick | null): DashboardPick {
  return { quick: next, kind: next ? null : current.kind }
}

/** The Ongoing chip replaces the quick filter, and a second click clears it. */
export function pickOngoing(current: DashboardPick): DashboardPick {
  return { quick: null, kind: current.kind === 'ongoing' ? null : 'ongoing' }
}

/** A column on a board counts the cards on THIS page: the server's total is larger. */
export function columnCountText(count: number): string {
  return `${count} on this page`
}

/** One Team Workload bar: relative to the busiest person, with the same facts as text for anyone who cannot see the bar. */
export function workloadBar(person: { name: string; active_tasks: number; overdue_tasks: number }, busiest: number): { now: number; max: number; percent: number; text: string } {
  const max = Math.max(1, busiest)
  return {
    now: person.active_tasks,
    max,
    percent: Math.round((person.active_tasks / max) * 100),
    text: `${person.name}: ${person.active_tasks} active${person.overdue_tasks > 0 ? `, ${person.overdue_tasks} overdue` : ''}`,
  }
}

/* ── the Task Calendar ───────────────────────────────────────────────── */

/** The title of the list that sits beside the grid. A list cut short says how many there are. */
export function calendarOngoingTitle(shown: number, total: number): string {
  return `Ongoing responsibilities (${total > shown ? `${shown} of ${total}` : shown})`
}

/** `aria-sort` for a sortable column header. */
export function ariaSort<K extends string>(column: K, active: K, direction: 'asc' | 'desc'): 'ascending' | 'descending' | 'none' {
  if (column !== active) return 'none'
  return direction === 'asc' ? 'ascending' : 'descending'
}

/* ── the Employee dashboard ──────────────────────────────────────────── */

/** The count of standing responsibilities the server sent, or null when it did not (an older back end): then there is no tile, not a made-up zero. */
export function meOngoingCount(tasks: unknown): number | null {
  if (!tasks || typeof tasks !== 'object') return null
  const value = (tasks as { ongoing?: unknown }).ongoing
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** `8 Dec 2026` for a `YYYY-MM-DD` (or timestamp) day, read as that day in the viewer's calendar. A dash for none; text that is not a date is shown as it came. */
export function formatDueDay(value: string | null | undefined, locale?: string): string {
  if (!value) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return value
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

/* ── the bell and the assistant ──────────────────────────────────────── */

/** Where a notification may take the person: a path on this site, or nowhere. */
export function notificationDestination(url: unknown): string | null {
  return safeInternalHref(url)
}

/** The tasks the assistant offers for "update the status of...": not finished, and not a responsibility (which the server would only refuse to complete). */
export function openTaskChoices(rows: ReadonlyArray<{ id: string; title: string; status: string; status_label?: string | null; source?: unknown }>): Array<{ id: string; title: string; status: string }> {
  return rows
    .filter((row) => row.status !== 'COMPLETED' && !isOngoing(row))
    .map((row) => ({ id: row.id, title: row.title, status: row.status_label ?? row.status }))
}
