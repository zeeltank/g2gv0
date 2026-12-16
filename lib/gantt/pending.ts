/**
 * PENDING MOVES: THE BAR STAYS WHERE THE USER DROPPED IT UNTIL THE SERVER ANSWERS (WP-B5, CONTRACT D10, SP-29).
 *
 * A pure reducer, keyed by task id, with a sequence number on every request. `step(state, action)` returns the next state and the requests to send; it sends nothing itself. The screen runs
 * the requests and feeds the answers back as actions.
 *
 * ── THE FIVE THINGS IT KEEPS RIGHT ───────────────────────────────────────────
 *
 * 1. OPTIMISTIC. A move is shown at once (`shownWindows`) and the request is sent.
 * 2. ONE REQUEST PER TASK AT A TIME, THE NEWEST INTENT WINS. A second move of a task whose first is still on its way is QUEUED (one place, a third move replaces it) and sent when the first
 *    is answered, with `expected` set to what the first answer says is stored. Why queued and not sent at once: the second request's `expected` has to be the dates the first one WROTE,
 *    which nobody knows until it is answered; sent at once it would carry the old dates and be refused as stale by our own earlier write. Why replaced and not stacked: the person has moved
 *    the bar to the day they want, and the days in between are not wanted. If the first fails, the newest intent is kept for Retry.
 * 3. A REFETCH NEVER OVERWRITES A TASK THAT HAS A MOVE IN FLIGHT (SP-29). In the first real run on a cold back end the bar went back to its old day, and a database read made right after the
 *    200 answer still showed the old row. A list that was requested before the write finished arrives after it and carries the old dates. So `refetch` leaves a task alone while its move is in
 *    flight or in conflict; after the answer the acknowledged dates are KEPT (`settled`) until a refetch REQUESTED AFTER the answer arrives (`issuedAt` is the `clock` when it was requested);
 *    and a list that shows the dates from BEFORE the write is read as stale even then, for at most `MAX_STALE_REFETCHES` lists in a row.
 * 4. A FAILURE ROLLS BACK. The bar returns to the server's dates (the entry stops overlaying), the server's sentence is kept for the screen, and Retry sends the newest intent again.
 * 5. A 409 IS A CONFLICT, NOT A FAILURE. The server says what is stored now and who put it there. The bar shows THEIR dates; "Use mine" sends mine again against theirs, "Keep theirs" accepts
 *    them. Until one is chosen the task takes no further moves.
 *
 * ── HOW A SCREEN USES IT ──────────────────────────────────────────────────────
 *
 *   draw      layoutFeed(model, { timeline, shown: shownWindows(state) })
 *   a drop    plan = planIntent(task, shownWindow, intent)         (intents.ts: or a refusal to say aloud)
 *             { state, send } = step(state, { type: 'move', taskId, target: plan.target, write: plan.write, expected: confirmedVersion(state, taskId, task.version) })
 *             for each request of `send`: scheduleTask(context, request.taskId, requestBody(request)), then step() with 'ack', 'conflict' or 'fail' and the request's `seq`
 *   a list    const issuedAt = state.clock       (READ WHEN THE REQUEST IS MADE, kept in a ref: not when the answer comes, which would defeat the whole guard)
 *             on arrival: step(state, { type: 'refetch', windows: taskWindows(normalizeFeed(answer)), issuedAt })
 *
 * Nothing here knows about React, time or the network.
 */

import type { ScheduleBody, ScheduleExpected, ScheduleWrite } from '@/types/support-projects'
import { scheduleBody } from './intents'
import type { DateWindow, TaskId } from './model'

/** After an answer, how many lists in a row that show the OLD dates are read as stale before the server's word is taken. */
export const MAX_STALE_REFETCHES = 2

export interface PendingRequest {
  taskId: TaskId
  /** Unique and rising: the order the requests were made in. */
  seq: number
  /** The date keys to send. */
  write: ScheduleWrite
  /** What the sender last saw stored. */
  expected: ScheduleExpected
  /** The dates the task will have. */
  target: DateWindow
}

export interface QueuedMove {
  seq: number
  write: ScheduleWrite
  target: DateWindow
}

export type PendingEntry =
  /** The request is on its way. A newer intent for the same task waits in `queued`. */
  | { phase: 'inflight'; request: PendingRequest; queued: QueuedMove | null }
  /** The server refused (409): somebody else's dates are stored. */
  | { phase: 'conflict'; mine: { write: ScheduleWrite; target: DateWindow }; base: DateWindow; current: DateWindow; message: string; updatedBy: string | null; updatedAt: string | null }
  /** The request failed. The task shows the server's dates again; `retry` is the newest intent, ready to send. */
  | { phase: 'failed'; retry: PendingRequest; message: string }
  /** The request was answered. The acknowledged dates are shown until a list that was requested after the answer agrees (or disagrees for good). */
  | { phase: 'settled'; dates: DateWindow; stale: DateWindow; clock: number; ignored: number }

export interface PendingState {
  /** Counts every event; the sequence numbers and the "after the answer" test are built on it. */
  clock: number
  entries: Readonly<Record<TaskId, PendingEntry>>
}

export const EMPTY_PENDING: PendingState = { clock: 0, entries: {} }

export type PendingAction =
  | { type: 'move'; taskId: TaskId; target: DateWindow; write: ScheduleWrite; expected: ScheduleExpected }
  | { type: 'ack'; taskId: TaskId; seq: number; schedule: DateWindow }
  | { type: 'fail'; taskId: TaskId; seq: number; message: string }
  | { type: 'conflict'; taskId: TaskId; seq: number; current: DateWindow; message: string; updatedBy?: string | null; updatedAt?: string | null }
  | { type: 'resolve'; taskId: TaskId; choice: 'mine' | 'theirs' }
  | { type: 'retry'; taskId: TaskId }
  | { type: 'dismiss'; taskId: TaskId }
  /** A list arrived. `issuedAt` is `state.clock` read when the list was REQUESTED, not when it arrived. */
  | { type: 'refetch'; windows: ReadonlyMap<TaskId, DateWindow>; issuedAt: number }

export interface StepResult {
  state: PendingState
  /** The requests to send now, in order. Usually none or one. */
  send: PendingRequest[]
}

function same(a: DateWindow, b: DateWindow): boolean {
  return a.start === b.start && a.due === b.due
}

function expectedOf(window: DateWindow): ScheduleExpected {
  return { planned_start_date: window.start, due_date: window.due }
}

function windowOfExpected(expected: ScheduleExpected): DateWindow {
  return { start: expected.planned_start_date, due: expected.due_date }
}

function withEntry(state: PendingState, taskId: TaskId, entry: PendingEntry | null, clock: number): PendingState {
  const entries: Record<TaskId, PendingEntry> = { ...state.entries }
  if (entry === null) delete entries[taskId]
  else entries[taskId] = entry
  return { clock, entries }
}

const IGNORE = (state: PendingState): StepResult => ({ state, send: [] })

/** The one place that decides what happens to a task's pending move. */
export function step(state: PendingState, action: PendingAction): StepResult {
  const entry: PendingEntry | undefined = 'taskId' in action ? state.entries[action.taskId] : undefined

  switch (action.type) {
    case 'move': {
      // A conflict is settled first: the bar shows somebody else's dates and the choice is the person's.
      if (entry?.phase === 'conflict') return IGNORE(state)
      const seq = state.clock + 1
      if (entry?.phase === 'inflight') {
        const queued: QueuedMove = { seq, write: action.write, target: action.target }
        return { state: withEntry(state, action.taskId, { ...entry, queued }, seq), send: [] }
      }
      const request: PendingRequest = { taskId: action.taskId, seq, write: action.write, expected: action.expected, target: action.target }
      return { state: withEntry(state, action.taskId, { phase: 'inflight', request, queued: null }, seq), send: [request] }
    }

    case 'ack': {
      if (entry?.phase !== 'inflight' || entry.request.seq !== action.seq) return IGNORE(state)
      const clock = state.clock + 1
      const queued = entry.queued
      if (queued && !same(queued.target, action.schedule)) {
        // The newest intent goes out now, against the dates this answer says are stored.
        const next: PendingRequest = { taskId: action.taskId, seq: queued.seq, write: queued.write, expected: expectedOf(action.schedule), target: queued.target }
        return { state: withEntry(state, action.taskId, { phase: 'inflight', request: next, queued: null }, clock), send: [next] }
      }
      // Nothing queued, or the newest intent put the bar back exactly where the server now has it: nothing more to send.
      const settled: PendingEntry = { phase: 'settled', dates: action.schedule, stale: windowOfExpected(entry.request.expected), clock, ignored: 0 }
      return { state: withEntry(state, action.taskId, settled, clock), send: [] }
    }

    case 'fail': {
      if (entry?.phase !== 'inflight' || entry.request.seq !== action.seq) return IGNORE(state)
      const queued = entry.queued
      const retry: PendingRequest = queued
        ? { taskId: action.taskId, seq: queued.seq, write: queued.write, expected: entry.request.expected, target: queued.target }
        : entry.request
      return { state: withEntry(state, action.taskId, { phase: 'failed', retry, message: action.message }, state.clock + 1), send: [] }
    }

    case 'conflict': {
      if (entry?.phase !== 'inflight' || entry.request.seq !== action.seq) return IGNORE(state)
      const newest = entry.queued ?? entry.request
      const next: PendingEntry = {
        phase: 'conflict',
        mine: { write: newest.write, target: newest.target },
        base: windowOfExpected(entry.request.expected),
        current: action.current,
        message: action.message,
        updatedBy: action.updatedBy ?? null,
        updatedAt: action.updatedAt ?? null,
      }
      return { state: withEntry(state, action.taskId, next, state.clock + 1), send: [] }
    }

    case 'resolve': {
      if (entry?.phase !== 'conflict') return IGNORE(state)
      const seq = state.clock + 1
      if (action.choice === 'theirs') {
        return { state: withEntry(state, action.taskId, { phase: 'settled', dates: entry.current, stale: entry.base, clock: seq, ignored: 0 }, seq), send: [] }
      }
      const request: PendingRequest = { taskId: action.taskId, seq, write: entry.mine.write, expected: expectedOf(entry.current), target: entry.mine.target }
      return { state: withEntry(state, action.taskId, { phase: 'inflight', request, queued: null }, seq), send: [request] }
    }

    case 'retry': {
      if (entry?.phase !== 'failed') return IGNORE(state)
      const seq = state.clock + 1
      const request: PendingRequest = { ...entry.retry, seq }
      return { state: withEntry(state, action.taskId, { phase: 'inflight', request, queued: null }, seq), send: [request] }
    }

    case 'dismiss': {
      if (entry?.phase !== 'failed') return IGNORE(state)
      return { state: withEntry(state, action.taskId, null, state.clock), send: [] }
    }

    case 'refetch': {
      let entries: Record<TaskId, PendingEntry> | null = null
      for (const [taskId, held] of Object.entries(state.entries)) {
        if (held.phase !== 'settled') continue // in flight, in conflict or failed: a list never touches them
        const seen = action.windows.get(taskId)
        if (!seen) continue
        if (action.issuedAt < held.clock) continue // requested before the answer: it may carry the dates from before the write
        let next: PendingEntry | null
        if (same(seen, held.dates)) next = null // the list agrees: the overlay has done its job
        else if (same(seen, held.stale) && held.ignored < MAX_STALE_REFETCHES) next = { ...held, ignored: held.ignored + 1 } // the old dates again: a stale read
        else next = null // somebody else changed it, or the list has said the old dates too often to doubt
        entries ??= { ...state.entries }
        if (next === null) delete entries[taskId]
        else entries[taskId] = next
      }
      return { state: entries ? { clock: state.clock, entries } : state, send: [] }
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * What the screen reads
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * The dates to draw instead of the feed's, by task id: the newest intent of a move in flight, the other person's dates of a conflict, the acknowledged dates of a settled move. A failed
 * move has none: the bar is back where the server has it.
 */
export function shownWindows(state: PendingState): Map<TaskId, DateWindow> {
  const shown = new Map<TaskId, DateWindow>()
  for (const [taskId, entry] of Object.entries(state.entries)) {
    if (entry.phase === 'inflight') shown.set(taskId, entry.queued ? entry.queued.target : entry.request.target)
    else if (entry.phase === 'conflict') shown.set(taskId, entry.current)
    else if (entry.phase === 'settled') shown.set(taskId, entry.dates)
  }
  return shown
}

/** The tasks whose request is on its way. */
export function savingTaskIds(state: PendingState): Set<TaskId> {
  return new Set(Object.entries(state.entries).filter(([, entry]) => entry.phase === 'inflight').map(([taskId]) => taskId))
}

/** What the next move of this task should send as `expected`: the acknowledged dates of the last move if it has one, else the feed's version. */
export function confirmedVersion(state: PendingState, taskId: TaskId, feedVersion: ScheduleExpected): ScheduleExpected {
  const entry = state.entries[taskId]
  if (entry?.phase === 'settled') return expectedOf(entry.dates)
  if (entry?.phase === 'inflight') return entry.request.expected
  return feedVersion
}

/** Whether a move of this task may begin: not while a conflict waits for an answer. */
export function canBeginMove(state: PendingState, taskId: TaskId): boolean {
  return state.entries[taskId]?.phase !== 'conflict'
}

export interface PendingCounts {
  saving: number
  failed: number
  conflicts: number
}

export function countPending(state: PendingState): PendingCounts {
  const counts: PendingCounts = { saving: 0, failed: 0, conflicts: 0 }
  for (const entry of Object.values(state.entries)) {
    if (entry.phase === 'inflight') counts.saving++
    else if (entry.phase === 'failed') counts.failed++
    else if (entry.phase === 'conflict') counts.conflicts++
  }
  return counts
}

/** The request as the schedule route takes it: its date keys, `expected` and `via: "gantt"` (and nothing else). */
export function requestBody(request: PendingRequest): ScheduleBody {
  return scheduleBody(request.write, request.expected)
}
