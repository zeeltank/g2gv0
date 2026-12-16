/**
 * DEPENDENCIES: THE DATE RULE, THE LINE BETWEEN TWO BARS, AND "MOVE DEPENDENTS" (WP-B4).
 *
 * ── THE RULE (CONTRACT D6, `DependencyController::schedule()`) ───────────────
 *
 *   type  the predecessor's date    + lag   says where the successor's...
 *   FS    due date (+ 1 day)        + lag   START   (it starts the day AFTER the predecessor is due)
 *   SS    start date                + lag   START
 *   FF    due date                  + lag   DUE
 *   SF    start date                + lag   DUE
 *
 * The edge is `violated` when the successor's date is EARLIER than that, `ok` when it is not, and `incomplete` when a date it needs is missing. Real data is mostly due-only (SP-13) and 19 of
 * 22 real edges join two tasks with the same due date (SP-17), so a finish-to-start or start-to-start edge whose successor has a due date and no start is `incomplete` unless the successor is
 * due BEFORE the date its start is required to reach (the predecessor's due date + lag for FS, its start + lag for SS), which no start date could rescue: that is `violated`. The server
 * derives the state of every edge on every read (`DependencyScheduleRules::state()`); `edgeState` here is the same rule, used only for what the server has not yet been asked about (an edge
 * whose end a pending move has just shifted) and for the cascade in "Move dependents". Where the feed says what an edge is and nothing has moved, the feed wins.
 *
 * NOTHING HERE MOVES A DATE. A violated edge is drawn as violated and described in words; `proposeMoveDependents` builds the list a person is shown ("Move 3 tasks later") and the batch that
 * would be sent if they say yes. Applying it is the screen's decision, one explicit action, never a side effect of a drag (MS Project, Smartsheet and Jira each have a documented silent
 * trap; research B).
 *
 * ── THE LINE ─────────────────────────────────────────────────────────────────
 *
 * Orthogonal: horizontal runs and vertical runs, no diagonals. It leaves a bar sideways (the right edge for a finish, the left edge for a start), enters the next one sideways, and ends
 * with an arrowhead pointing into it. Where the successor starts before the predecessor ends, the straight Z does not fit and the line goes AROUND, through the gap between two rows.
 * The type is carried by where the line attaches and the state by the line's style and the sentence, never by colour alone (WCAG 1.4.1).
 */

import type { DependencyType } from '@/types/task-management'
import type { DayString, GanttEdgeState, ScheduleBatchBody, ScheduleBatchMove, ScheduleExpected } from '@/types/support-projects'
import { diffDays, formatDay, formatShort, parseDay, type Day } from './dates'
import type { Anchors, GanttLayout } from './layout'
import { moveability, taskOf, windowOf, type DateWindow, type GanttEdge, type GanttFeed, type RowKey, type TaskId } from './model'

/* ────────────────────────────────────────────────────────────────────────
 * The rule
 * ──────────────────────────────────────────────────────────────────────── */

/** Which of the successor's dates an edge of this type governs. */
export type DateField = 'start' | 'due'

export function targetFieldOf(type: DependencyType): DateField {
  return type === 'FS' || type === 'SS' ? 'start' : 'due'
}

/** Which of the predecessor's dates the edge reads. */
export function anchorFieldOf(type: DependencyType): DateField {
  return type === 'FS' || type === 'FF' ? 'due' : 'start'
}

function dayOf(value: string | null): Day | null {
  return value === null ? null : parseDay(value)
}

/** Where the successor's governed date should be, from the predecessor's. Null when the predecessor lacks the date the type reads. */
export function impliedDay(type: DependencyType, lagDays: number, predecessor: DateWindow): Day | null {
  const anchor = dayOf(anchorFieldOf(type) === 'due' ? predecessor.due : predecessor.start)
  if (anchor === null) return null
  return anchor + lagDays + (type === 'FS' ? 1 : 0)
}

export interface EdgeEvaluation {
  state: GanttEdgeState
  implied: Day | null
}

/**
 * The rule above, on two windows. The same decision as `DependencyScheduleRules::state()` in hp_erp (`app/Services/TaskManagement`), which is what the server puts in the feed:
 *
 *   - the predecessor lacks the date the type reads: `incomplete`, nothing to measure from;
 *   - the successor has the date the type governs: the arithmetic decides (earlier than implied is `violated`);
 *   - the successor's START is missing (FS, SS) but its due date is known: a start cannot be after the due date, so a due date before the date the start is required to reach is a
 *     contradiction whatever the start would have been. That date is the predecessor's due date + lag for FS (the day of "after" is not charged to a task whose start nobody wrote
 *     down, so the same-day edge stays `incomplete`) and the predecessor's start + lag for SS;
 *   - anything else is `incomplete` (FF has both its dates in the due columns, and SF's missing date is the predecessor's start, which no due date can contradict).
 */
export function edgeState(type: DependencyType, lagDays: number, predecessor: DateWindow, successor: DateWindow): EdgeEvaluation {
  const implied = impliedDay(type, lagDays, predecessor)
  if (implied === null) return { state: 'incomplete', implied }
  const target = dayOf(targetFieldOf(type) === 'start' ? successor.start : successor.due)
  if (target !== null) return { state: target < implied ? 'violated' : 'ok', implied }
  if (type === 'FS' || type === 'SS') {
    const successorDue = dayOf(successor.due)
    const required = type === 'FS' ? implied - 1 : implied
    if (successorDue !== null && successorDue < required) return { state: 'violated', implied }
  }
  return { state: 'incomplete', implied }
}

/* ────────────────────────────────────────────────────────────────────────
 * Words
 * ──────────────────────────────────────────────────────────────────────── */

const TYPE_WORDS: Record<DependencyType, string> = {
  FS: 'Finish to start',
  SS: 'Start to start',
  FF: 'Finish to finish',
  SF: 'Start to finish',
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * The sentence for a line, for a screen reader and for the legend: what it joins, how, and whether it holds. Direction is in the words (and the arrowhead), the state is in the words (and
 * the line's style): colour is never the only thing that says it (WCAG 1.4.1).
 */
export function describeEdge(edge: Pick<GanttEdge, 'type' | 'lagDays' | 'state' | 'impliedDate'>, predecessorTitle: string, successorTitle: string): string {
  const rule =
    edge.type === 'FS' ? `${predecessorTitle} must finish before ${successorTitle} starts`
      : edge.type === 'SS' ? `${successorTitle} starts after ${predecessorTitle} starts`
        : edge.type === 'FF' ? `${successorTitle} finishes after ${predecessorTitle} finishes`
          : `${successorTitle} finishes after ${predecessorTitle} starts`
  const lag = edge.lagDays === 0 ? '' : `, with a lag of ${edge.lagDays > 0 ? '+' : '-'}${plural(Math.abs(edge.lagDays), 'day', 'days')}`
  const governed = targetFieldOf(edge.type) === 'start' ? 'start' : 'finish'
  const implied = edge.impliedDate ? parseDay(edge.impliedDate) : null
  const state =
    edge.state === 'ok' ? ''
      : edge.state === 'violated'
        ? implied === null ? ' Broken.' : ` Broken: ${successorTitle} should ${governed} on or after ${formatShort(implied)}.`
        : ' The dates are incomplete.'
  return `${TYPE_WORDS[edge.type]}. ${rule}${lag}.${state}`
}

/* ────────────────────────────────────────────────────────────────────────
 * The line
 * ──────────────────────────────────────────────────────────────────────── */

export interface Point {
  x: number
  y: number
}

/** `straight` one run, `z` the three-run bend between a finish and a later start (or the mirror), `u` out and back on one side, `around` through the gap between two rows. */
export type RouteShape = 'straight' | 'z' | 'u' | 'around'

export interface EdgeRoute {
  edgeId: string
  type: DependencyType
  state: GanttEdgeState
  /** Corners of the line, from where it leaves the predecessor to where it touches the successor. Only horizontal and vertical runs; no two points repeat. */
  points: Point[]
  /** The arrowhead: at the last point, pointing the way the line is travelling. */
  arrow: { x: number; y: number; direction: 'left' | 'right' }
  shape: RouteShape
  /** `M x y L x y ...` for an SVG path. */
  path: string
}

/** How far a line runs sideways out of a shape before it turns. */
export const ROUTE_STUB = 10

function fmt(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** Drop a point that repeats the one before it and a point in the middle of a straight run. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = []
  for (const point of points) {
    const last = out[out.length - 1]
    if (last && last.x === point.x && last.y === point.y) continue
    out.push(point)
  }
  let changed = true
  while (changed) {
    changed = false
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1]
      const b = out[i]
      const c = out[i + 1]
      if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) {
        out.splice(i, 1)
        changed = true
        break
      }
    }
  }
  return out
}

export function pathOf(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`).join(' ')
}

export interface RouteOptions {
  stub?: number
  /** The row height, to find the gap between two rows. */
  rowHeight?: number
}

/**
 * The line from the predecessor's anchors to the successor's. The line leaves the predecessor's right edge for a finish and its left edge for a start, and enters the successor's left edge for a
 * start and its right edge for a finish. Between, it needs a vertical run at a position `xm` that leaves room for the sideways stub at both ends: for a finish-to-start edge that is between the
 * two stubs, which exists only when the successor starts at least two stubs after the predecessor ends. When it does not, the line goes around: out, along the gap between the rows, back, in.
 */
export function routeEdge(edge: Pick<GanttEdge, 'id' | 'type'> & { state: GanttEdgeState }, from: Anchors, to: Anchors, options: RouteOptions = {}): EdgeRoute {
  const stub = options.stub ?? ROUTE_STUB
  const rowHeight = options.rowHeight ?? 32
  const out = edge.type === 'FS' || edge.type === 'FF' ? 1 : -1
  const into = edge.type === 'FS' || edge.type === 'SS' ? 1 : -1

  const a: Point = { x: out > 0 ? from.right : from.left, y: from.y }
  const b: Point = { x: into > 0 ? to.left : to.right, y: to.y }
  const x1 = a.x + out * stub
  const x2 = b.x - into * stub

  // The vertical run must lie after the first stub (in the direction the line left) and before the last stub (in the direction it enters).
  const lowers: number[] = []
  const uppers: number[] = []
  if (out > 0) lowers.push(x1)
  else uppers.push(x1)
  if (into > 0) uppers.push(x2)
  else lowers.push(x2)
  const lo = lowers.length ? Math.max(...lowers) : Number.NEGATIVE_INFINITY
  const hi = uppers.length ? Math.min(...uppers) : Number.POSITIVE_INFINITY

  let points: Point[]
  let shape: RouteShape
  if (lo <= hi) {
    const xm = Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : Number.isFinite(lo) ? lo : hi
    points = [a, { x: xm, y: a.y }, { x: xm, y: b.y }, b]
    shape = out === into ? 'z' : 'u'
  } else {
    const below = b.y >= a.y
    const channel = below ? a.y + rowHeight / 2 : a.y - rowHeight / 2
    points = [a, { x: x1, y: a.y }, { x: x1, y: channel }, { x: x2, y: channel }, { x: x2, y: b.y }, b]
    shape = 'around'
  }
  const simple = simplify(points)
  if (simple.length === 2) shape = 'straight'
  return {
    edgeId: edge.id,
    type: edge.type,
    state: edge.state,
    points: simple,
    arrow: { x: b.x, y: b.y, direction: into > 0 ? 'right' : 'left' },
    shape,
    path: pathOf(simple),
  }
}

export interface EdgeLayoutOptions {
  /** The dates a pending move is showing, by task id: an edge with an end in it is judged again here, because the feed's state describes the dates before the move. */
  shown?: ReadonlyMap<TaskId, DateWindow>
  stub?: number
}

export interface DrawnEdge {
  edge: GanttEdge
  /** The state drawn: the feed's, or the rule's where a pending move has changed an end. */
  state: GanttEdgeState
  implied: Day | null
  route: EdgeRoute
  /** For a screen reader. */
  label: string
}

/**
 * The lines to draw: every edge whose two tasks are both on screen. An edge to a task inside a folded group is not drawn (the task has no shape); a task that appears under two rows is
 * joined at its first visible row.
 */
export function layoutEdges(feed: GanttFeed, layout: GanttLayout, options: EdgeLayoutOptions = {}): DrawnEdge[] {
  const drawn: DrawnEdge[] = []
  for (const edge of feed.edges) {
    const from = layout.byTaskId.get(edge.predecessorTaskId)
    const to = layout.byTaskId.get(edge.successorTaskId)
    if (!from || !to || !from.anchors || !to.anchors) continue

    let state = edge.state
    let implied: Day | null = edge.impliedDate === null ? null : parseDay(edge.impliedDate)
    const moved = options.shown?.has(edge.predecessorTaskId) || options.shown?.has(edge.successorTaskId)
    if (moved && from.shown && to.shown) {
      const evaluation = edgeState(edge.type, edge.lagDays, from.shown, to.shown)
      state = evaluation.state
      implied = evaluation.implied
    }
    const route = routeEdge({ id: edge.id, type: edge.type, state }, from.anchors, to.anchors, { stub: options.stub, rowHeight: layout.rowHeight })
    drawn.push({
      edge,
      state,
      implied,
      route,
      label: describeEdge({ type: edge.type, lagDays: edge.lagDays, state, impliedDate: implied === null ? null : formatDay(implied) }, from.row.title, to.row.title),
    })
  }
  return drawn
}

/* ────────────────────────────────────────────────────────────────────────
 * Move dependents
 * ──────────────────────────────────────────────────────────────────────── */

export interface ProposedMove {
  taskId: TaskId
  rowKey: RowKey
  title: string
  from: DateWindow
  to: DateWindow
  /** How many days later. Always above zero: a proposal only ever moves work later. */
  deltaDays: number
  /** The edges that call for this move, the strictest first. */
  because: string[]
  /** One sentence for the preview. */
  reason: string
}

export interface BlockedMove {
  taskId: TaskId
  rowKey: RowKey
  title: string
  /** Why it is left where it is: it cannot be moved, or the edges form a loop. */
  reason: string
  because: string[]
}

export interface MoveDependentsProposal {
  moves: ProposedMove[]
  blocked: BlockedMove[]
}

export interface ProposeInput {
  feed: GanttFeed
  /** The dates the screen shows now, where they differ from the feed's (a pending or just-confirmed move). */
  shown?: ReadonlyMap<TaskId, DateWindow>
  /** The tasks that were moved. Their dependents are the ones to fix. The roots themselves are never moved by the proposal. */
  rootTaskIds: readonly TaskId[]
}

function shiftDay(value: string | null, delta: number): DayString | null {
  if (value === null) return null
  const day = parseDay(value)
  return day === null ? null : formatDay(day + delta)
}

const NO_DATES: DateWindow = { start: null, due: null }

/**
 * Which tasks have to move, and where, so that nothing that follows the moved tasks starts too early; the preview of "Move dependents" (DT-16).
 *
 * Each dependent is moved later by the largest amount any of its edges asks for, its whole window together so its length is kept, and only ever later: a task that already sits after what an
 * edge asks is left alone ("starting later than required is a delay, not a contradiction"). A dependent's own dependents are then judged against its NEW dates, and so on down the chain. An
 * edge is acted on only if it is violated: with the feed's own state and implied date while neither end has moved, with the rule above once an end has. A task that may not be moved (finished,
 * locked, not the viewer's) is listed in `blocked` with the reason and stays where it is, and what follows it is judged against where it stays. Edges that form a loop (the server refuses
 * them, but a stale feed may show one) never settle, which is how they are found: every task of them is blocked and nothing is proposed.
 *
 * Pure: the answer is a list for a person to read. `toBatchBody` turns it into the one request that applies it, all or nothing.
 */
export function proposeMoveDependents(input: ProposeInput): MoveDependentsProposal {
  const { feed } = input
  const shown = input.shown ?? new Map<TaskId, DateWindow>()
  const roots = new Set(input.rootTaskIds)

  const rowOf = (taskId: TaskId) => {
    const key = feed.keysByTaskId.get(taskId)?.[0]
    return key === undefined ? null : (feed.byKey.get(key) ?? null)
  }
  const taskData = (taskId: TaskId) => {
    const row = rowOf(taskId)
    return row ? taskOf(row) : null
  }
  const titleOf = (taskId: TaskId): { rowKey: RowKey; title: string } => {
    const row = rowOf(taskId)
    return { rowKey: row ? row.key : '', title: row ? row.title : `Task ${taskId}` }
  }
  const feedWindow = (taskId: TaskId): DateWindow => {
    const task = taskData(taskId)
    return task ? windowOf(task) : NO_DATES
  }
  const baseWindow = (taskId: TaskId): DateWindow => shown.get(taskId) ?? feedWindow(taskId)
  const sameWindow = (a: DateWindow, b: DateWindow) => a.start === b.start && a.due === b.due

  const incoming = new Map<TaskId, GanttEdge[]>()
  const outgoing = new Map<TaskId, GanttEdge[]>()
  for (const edge of feed.edges) {
    incoming.set(edge.successorTaskId, [...(incoming.get(edge.successorTaskId) ?? []), edge])
    outgoing.set(edge.predecessorTaskId, [...(outgoing.get(edge.predecessorTaskId) ?? []), edge])
  }

  // Everything downstream of the roots, in the order the feed lists the rows.
  const downstream = new Set<TaskId>()
  const queue = [...roots]
  while (queue.length > 0) {
    const current = queue.shift() as TaskId
    for (const edge of outgoing.get(current) ?? []) {
      if (!roots.has(edge.successorTaskId) && !downstream.has(edge.successorTaskId)) {
        downstream.add(edge.successorTaskId)
        queue.push(edge.successorTaskId)
      }
    }
  }
  const position = (taskId: TaskId): number => rowOf(taskId)?.index ?? Number.MAX_SAFE_INTEGER
  const reach = [...downstream].sort((a, b) => position(a) - position(b))

  const delta = new Map<TaskId, number>()
  const needsOf = new Map<TaskId, Map<string, number>>()
  const stuck = new Set<TaskId>()
  const windowNow = (taskId: TaskId): DateWindow => {
    const shift = delta.get(taskId) ?? 0
    const base = baseWindow(taskId)
    return shift === 0 ? base : { start: shiftDay(base.start, shift), due: shiftDay(base.due, shift) }
  }
  const movable = (taskId: TaskId): boolean => {
    const task = taskData(taskId)
    return task !== null && moveability(task).canMove
  }

  /** How many days later the successor of this edge would have to be, from where it stands now, for the edge to hold; 0 when nothing is asked. */
  const demand = (edge: GanttEdge): number => {
    const predecessor = windowNow(edge.predecessorTaskId)
    const successor = baseWindow(edge.successorTaskId)
    const untouched = sameWindow(predecessor, feedWindow(edge.predecessorTaskId)) && sameWindow(successor, feedWindow(edge.successorTaskId))
    let state: GanttEdgeState
    let implied: Day | null
    if (untouched && edge.state === 'violated' && edge.impliedDate !== null && parseDay(edge.impliedDate) !== null) {
      state = 'violated'
      implied = parseDay(edge.impliedDate)
    } else if (untouched && edge.state !== 'violated') {
      return 0
    } else {
      const evaluation = edgeState(edge.type, edge.lagDays, predecessor, successor)
      state = evaluation.state
      implied = evaluation.implied
    }
    if (state !== 'violated' || implied === null) return 0
    const governed = dayOf(targetFieldOf(edge.type) === 'start' ? (successor.start ?? successor.due) : successor.due)
    return governed === null ? 0 : Math.max(0, diffDays(governed, implied))
  }

  // Relax until nothing moves further. Shifts only grow, so an acyclic graph settles within one pass per task of its longest chain; a loop never settles.
  let settled = false
  for (let pass = 0; pass <= reach.length && !settled; pass++) {
    settled = true
    for (const taskId of reach) {
      const asked = new Map<string, number>()
      let strongest = 0
      for (const edge of incoming.get(taskId) ?? []) {
        const need = demand(edge)
        if (need > 0) asked.set(edge.id, need)
        strongest = Math.max(strongest, need)
      }
      needsOf.set(taskId, asked)
      const canMove = movable(taskId)
      if (strongest > 0 && !canMove) stuck.add(taskId)
      else stuck.delete(taskId)
      const next = canMove ? strongest : 0
      if ((delta.get(taskId) ?? 0) !== next) {
        delta.set(taskId, next)
        settled = false
      }
    }
  }

  const proposal: MoveDependentsProposal = { moves: [], blocked: [] }
  if (!settled) {
    proposal.blocked = reach.map((taskId) => ({
      taskId,
      ...titleOf(taskId),
      reason: 'These dependencies loop back on themselves, so no date can satisfy all of them.',
      because: [],
    }))
    return proposal
  }

  for (const taskId of reach) {
    const because = [...(needsOf.get(taskId) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
    const info = titleOf(taskId)
    if (stuck.has(taskId)) {
      const task = taskData(taskId)
      proposal.blocked.push({ taskId, ...info, reason: (task ? moveability(task).reason : null) ?? 'This task cannot be moved.', because })
      continue
    }
    const shift = delta.get(taskId) ?? 0
    if (shift <= 0) continue
    proposal.moves.push({
      taskId,
      ...info,
      from: baseWindow(taskId),
      to: windowNow(taskId),
      deltaDays: shift,
      because,
      reason: `Move ${info.title} ${plural(shift, 'day', 'days')} later so it follows what it depends on.`,
    })
  }
  return proposal
}

/** The most moves the batch route takes (`ScheduleBatchController::MAX_MOVES`). It is all or nothing, so a longer list cannot be split in two: the screen says it is too long to move at once. */
export const MAX_BATCH_MOVES = 100

/** Whether a proposal can go out as the one batch the route takes: at least one move and at most `MAX_BATCH_MOVES`. */
export function fitsInOneBatch(proposal: MoveDependentsProposal): boolean {
  return proposal.moves.length >= 1 && proposal.moves.length <= MAX_BATCH_MOVES
}

/**
 * The one request that applies a proposal: every move in a single transaction, all or nothing (DT-16, D5). Only date keys, and only the keys the task has: a due-only task moves by its due
 * date alone, a task with both dates by both. `expected` is what the screen last saw, so a task changed by someone else in the meantime refuses the whole batch with its reason.
 * More than `MAX_BATCH_MOVES` moves cannot be sent whole (and splitting would break "all or nothing"), so it throws: ask `fitsInOneBatch` first.
 */
export function toBatchBody(proposal: MoveDependentsProposal, versionOf: (taskId: TaskId) => ScheduleExpected): ScheduleBatchBody {
  if (proposal.moves.length > MAX_BATCH_MOVES) throw new RangeError(`A batch holds at most ${MAX_BATCH_MOVES} moves, this one has ${proposal.moves.length}.`)
  const moves: ScheduleBatchMove[] = proposal.moves.map((move) => {
    const body: ScheduleBatchMove = { task_id: move.taskId, expected: versionOf(move.taskId) }
    // A task that has a start moves it with its due date; a due-only task has none to send.
    if (move.to.start !== null) body.planned_start_date = move.to.start
    if (move.to.due !== null) body.due_date = move.to.due
    return body
  })
  return { via: 'gantt', moves }
}
