/**
 * INTENTS: WHAT A DRAG, A KEY OR A TYPED DATE MEANS, AND THE EXACT REQUEST IT BECOMES (WP-B5, CONTRACT section 4: DT-01..DT-07, DT-24).
 *
 * A gesture ends as an INTENT (a move of n days, a resize of one end, a drop of an unscheduled task on a day, typed dates). `planIntent` turns an intent and the dates a task is SHOWN with into
 * either a PLAN (the dates the task would have, and the date keys to send) or a REFUSAL (a sentence a person reads, and a code the screen can act on). Nothing is sent from here and nothing
 * is kept: the plan goes to the pending-moves reducer (pending.ts), which keeps the bar where the user dropped it until the server answers.
 *
 * ── THE RULE OF THE KEYS ─────────────────────────────────────────────────────
 *
 * A request carries date keys only, never `time_start` / `time_end` (CONTRACT D9, DT-07: a task's time of day is untouched), and these keys:
 *
 *   - a key whose date CHANGES;
 *   - and, whenever `due_date` is sent for a task that has a start, that start too (unchanged if it did not move). The old route's `after_or_equal:planned_start_date` check on the due date
 *     can only compare with a start that is in the same request, so sending it keeps the order checked even before the new service is behind the route (DT-03).
 *
 * That one rule gives every row of the contract's table:
 *
 *   DT-01  move a due-only task by n         {due_date}
 *   DT-02  move a task with both dates       {planned_start_date, due_date}
 *   DT-03  resize the end of a task with a start   {planned_start_date (unchanged), due_date}
 *   DT-04  resize the start                  {planned_start_date}
 *   DT-05  the left handle of a due-only task ("add a start date")   {planned_start_date}
 *   DT-24  drop an unscheduled task on a day {due_date}
 *
 * plus `expected` (the dates the sender last saw: a compare-and-set on the date values, D5) and `via: "gantt"`, added by `scheduleBody`.
 *
 * ── CLAMPS ───────────────────────────────────────────────────────────────────
 *
 * A DRAG is clamped, not refused: the bar stops at one day (the start cannot pass the due date and the due date cannot pass the start). TYPED dates are refused with the server's own sentence
 * (DT-06): a person who typed a start after the due date is told so, not given different dates from the ones they typed.
 */

import type { ScheduleBody, ScheduleExpected, ScheduleWrite } from '@/types/support-projects'
import { MAX_YEAR, MIN_YEAR, civilFromDays, formatDay, formatShort, parseDay, type Day } from './dates'
import { isCompleted, moveability, type DateWindow, type GanttMilestoneRow, type GanttTaskData, type TaskId } from './model'

export type DragIntent =
  /** The whole bar, or the marker, by n days (negative: earlier). */
  | { kind: 'move'; deltaDays: number }
  /** The start moves by n days; the due date stays. On a task with no start this adds one (the left handle of a deadline marker). */
  | { kind: 'resize-start'; deltaDays: number }
  /** The due date moves by n days; the start stays. */
  | { kind: 'resize-end'; deltaDays: number }
  /** The left handle of a deadline marker, dragged left by n days (n below zero): the task gets a start n days before its due date. */
  | { kind: 'add-start'; deltaDays: number }
  /** A task with no due date, dropped on a day from the Unscheduled tray. */
  | { kind: 'drop'; day: Day }
  /** Typed or picked dates from the date popover. A key that is absent is left as it is. */
  | { kind: 'set'; start?: Day; due?: Day }

export type RefusalCode =
  | 'completed'
  | 'locked'
  | 'no-permission'
  | 'unchanged'
  | 'no-dates'
  | 'already-scheduled'
  | 'inverted'
  | 'before-start'
  | 'after-due'
  | 'out-of-range'
  | 'bad-dates'

export interface Refusal {
  ok: false
  code: RefusalCode
  /** For a person. `unchanged` is not an error and has no sentence to show; every other code does. */
  message: string
}

export interface Plan {
  ok: true
  taskId: TaskId
  intent: DragIntent
  /** The dates the task was shown with. */
  from: DateWindow
  /** The dates it will have: what the bar shows while the request is on its way. */
  target: DateWindow
  /** The date keys to send, by the rule of the keys above. */
  write: ScheduleWrite
  /** A drag asked for more than the rule allows and was cut back to one day (the bar stopped at the other end). */
  clamped: boolean
}

export type PlanResult = Plan | Refusal

/* ────────────────────────────────────────────────────────────────────────
 * Clamps
 * ──────────────────────────────────────────────────────────────────────── */

/** A start dragged past the due date stops on it: the bar is one day long, never backwards. */
export function clampStart(start: Day, due: Day): Day {
  return Math.min(start, due)
}

/** A due date dragged before the start stops on it. */
export function clampDue(due: Day, start: Day): Day {
  return Math.max(due, start)
}

/* ────────────────────────────────────────────────────────────────────────
 * Planning
 * ──────────────────────────────────────────────────────────────────────── */

function refuse(code: RefusalCode, message: string): Refusal {
  return { ok: false, code, message }
}

/** The key that carries the reason a bar cannot be moved: the three things `moveability` checks, in its order. */
function refusalFor(task: GanttTaskData, reason: string | null): Refusal {
  const code: RefusalCode = isCompleted(task.status) ? 'completed' : task.lock ? 'locked' : 'no-permission'
  return refuse(code, reason ?? 'This task cannot be moved.')
}

function inRange(day: Day): boolean {
  if (!Number.isInteger(day)) return false
  const { year } = civilFromDays(day)
  return year >= MIN_YEAR && year <= MAX_YEAR
}

/** The keys to send for a change from one window to another, by the rule of the keys. */
export function writeFor(from: DateWindow, target: DateWindow): ScheduleWrite {
  const write: ScheduleWrite = {}
  if (target.start !== from.start && target.start !== null) write.planned_start_date = target.start
  if (target.due !== from.due && target.due !== null) write.due_date = target.due
  if (write.due_date !== undefined && target.start !== null) write.planned_start_date = target.start
  return write
}

function plan(task: GanttTaskData, intent: DragIntent, from: DateWindow, start: Day | null, due: Day | null, clamped: boolean): PlanResult {
  if ((start !== null && !inRange(start)) || (due !== null && !inRange(due))) {
    return refuse('out-of-range', 'That date is outside the years the calendar covers.')
  }
  const target: DateWindow = { start: start === null ? null : formatDay(start), due: due === null ? null : formatDay(due) }
  if (target.start === from.start && target.due === from.due) return refuse('unchanged', 'The dates are the same.')
  return { ok: true, taskId: task.taskId, intent, from, target, write: writeFor(from, target), clamped }
}

const NO_DUE = 'This task has no due date yet. Drop it on a day to schedule it.'
const INVERTED = 'The start of this task is after its due date. Correct the dates in the task details first.'
const START_AFTER_DUE = 'The start date cannot be after the due date.'

/**
 * What an intent does to the dates a task is shown with, or why it cannot be done.
 *
 * `shown` is what the screen draws right now, which is where a drag started: it may be an optimistic position that is still on its way to the server. `task` supplies the permissions
 * and the status; the dates are never read from it here.
 */
export function planIntent(task: GanttTaskData, shown: DateWindow, intent: DragIntent): PlanResult {
  const can = moveability(task)
  if (!can.canMove) return refusalFor(task, can.reason)

  const start = shown.start === null ? null : parseDay(shown.start)
  const due = shown.due === null ? null : parseDay(shown.due)
  if ((shown.start !== null && start === null) || (shown.due !== null && due === null)) {
    return refuse('bad-dates', 'The dates of this task could not be read. Correct them in the task details first.')
  }
  const from: DateWindow = { start: shown.start, due: shown.due }

  switch (intent.kind) {
    case 'move': {
      if (!Number.isInteger(intent.deltaDays) || intent.deltaDays === 0) return refuse('unchanged', 'The dates are the same.')
      if (due === null) return refuse('no-dates', NO_DUE)
      if (start !== null && start > due) return refuse('inverted', INVERTED)
      return plan(task, intent, from, start === null ? null : start + intent.deltaDays, due + intent.deltaDays, false)
    }

    case 'resize-end': {
      if (!Number.isInteger(intent.deltaDays) || intent.deltaDays === 0) return refuse('unchanged', 'The dates are the same.')
      if (due === null) return refuse('no-dates', NO_DUE)
      if (start !== null && start > due) return refuse('inverted', INVERTED)
      const wanted = due + intent.deltaDays
      const settled = start === null ? wanted : clampDue(wanted, start)
      return plan(task, intent, from, start, settled, settled !== wanted)
    }

    case 'resize-start':
    case 'add-start': {
      if (!Number.isInteger(intent.deltaDays) || intent.deltaDays === 0) return refuse('unchanged', 'The dates are the same.')
      if (due === null) return refuse('no-dates', NO_DUE)
      if (start !== null && start > due) return refuse('inverted', INVERTED)
      if (start === null) {
        // A deadline marker has no start to shorten: only an earlier one can be added.
        if (intent.deltaDays > 0) return refuse('unchanged', 'The dates are the same.')
        return plan(task, intent, from, due + intent.deltaDays, due, false)
      }
      const wanted = start + intent.deltaDays
      const settled = clampStart(wanted, due)
      return plan(task, intent, from, settled, due, settled !== wanted)
    }

    case 'drop': {
      if (due !== null) return refuse('already-scheduled', 'This task already has a due date. Move it instead.')
      if (start !== null && intent.day < start) {
        return refuse('before-start', `The due date cannot be before the start date (${formatShort(start)}).`)
      }
      return plan(task, intent, from, start, intent.day, false)
    }

    case 'set': {
      const nextStart = intent.start === undefined ? start : intent.start
      const nextDue = intent.due === undefined ? due : intent.due
      if (nextStart !== null && nextDue !== null && nextStart > nextDue) return refuse('after-due', START_AFTER_DUE)
      return plan(task, intent, from, nextStart, nextDue, false)
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * The request
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * The body of the schedule request for a plan: its date keys, `expected` (what this sender last saw stored) and `via: "gantt"`. Nothing else: not a time of day, not a status.
 * `expected` always names BOTH dates, `null` meaning "I believe it is empty", because the server compares both columns.
 */
export function scheduleBody(write: ScheduleWrite, expected: ScheduleExpected): ScheduleBody {
  return { ...write, expected: { planned_start_date: expected.planned_start_date, due_date: expected.due_date }, via: 'gantt' }
}

/* ────────────────────────────────────────────────────────────────────────
 * A milestone (DT-26)
 * ──────────────────────────────────────────────────────────────────────── */

export interface MilestonePlan {
  ok: true
  milestoneId: string
  from: string
  /** The date the milestone will have. */
  target: string
}

/**
 * Where a milestone dragged by n days lands, or why it cannot be. Only the PLAN: no request is built here, because the route that would carry it is not decided. The existing
 * `PUT /task-management/milestones/{id}` replaces the whole record (project, name, description, status, target date) and the feed's milestone row carries no description, so sending only the
 * date through it would blank the description (see the report's contract questions). The screen can still show where the milestone would go.
 */
export function planMilestoneMove(row: GanttMilestoneRow, deltaDays: number): MilestonePlan | Refusal {
  if (isCompleted(row.status)) return refuse('completed', 'This milestone is completed. Reopen it first to change its date.')
  if (row.lock) return refuse('locked', row.lock.reason)
  if (!row.canMove) return refuse('no-permission', 'You cannot change the date of this milestone.')
  if (row.due === null) return refuse('no-dates', 'This milestone has no date yet.')
  const from = parseDay(row.due)
  if (from === null) return refuse('bad-dates', 'The date of this milestone could not be read.')
  if (!Number.isInteger(deltaDays) || deltaDays === 0) return refuse('unchanged', 'The date is the same.')
  if (!inRange(from + deltaDays)) return refuse('out-of-range', 'That date is outside the years the calendar covers.')
  return { ok: true, milestoneId: row.id, from: row.due, target: formatDay(from + deltaDays) }
}
