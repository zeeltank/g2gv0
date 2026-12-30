/**
 * LAYOUT: FROM THE MODEL TO THE ROWS AND SHAPES ON THE TIMELINE (WP-B3).
 *
 * Pure functions over plain data: the feed's model, the collapsed set, the timeline and (optionally) the dates a pending move is showing instead of the stored ones. No DOM, no React.
 *
 *   rows        the visible rows in tree order, each at `y = index * rowHeight`, with the shape that draws it:
 *                 bar        a task with a start and a due date: from the left edge of its first day to the right edge of its last (one day is one column wide)
 *                 deadline   a task with only a due date (H1: 93.5 % of real tasks): a diamond on its due day. Its left zone `addStart` is the handle that turns it into a bar (D8, DT-05)
 *                 milestone  a point on its date
 *                 summary    a project or workstream: from its earliest dated work to its latest, whatever is collapsed; the group's own window is carried beside it
 *                 none       nothing to draw: a task with no due date (it is in the tray), a ticket without a task
 *   unscheduled the tray: tasks without a due date, with the path to where they sit and whether a drop is allowed (D8)
 *   flags       outside the project's dates (a soft note, never a refusal: DT-21), overdue, completed, inverted (start after due, drawn swapped like the Task Calendar does)
 *
 * Everything keyed by a task id (`shown`, a pending move) reaches EVERY row of that task: a task filed in two projects is two rows and one set of dates.
 *
 * ── HIT AREAS ────────────────────────────────────────────────────────────────
 *
 * WCAG 2.5.8 asks for a 24 by 24 CSS pixel target (research C, Part 3). A one-day bar at the month scale is five pixels wide, a diamond is 14, so every shape carries a `hit` rectangle that is at
 * least 24 wide and a full row tall, centred on the shape. A bar has resize zones (`handles`) only when it is wide enough to leave room to grab its body: 36 pixels. Below that the date popover
 * is the way (the "Equivalent" exception of SC 2.5.8), and `handles` are null so no zone is offered that cannot be hit.
 */

import { isFinishedStatus, isPausedStatus } from '../task/overdue'
import { civilFromDays, diffDays, formatShort, formatSpan, parseDay, type Day } from './dates'
import {
  eventMoveability,
  isCompleted,
  isGroup,
  moveability,
  taskOf,
  windowOf,
  type DateWindow,
  type GanttFeed,
  type GanttRow,
  type GanttTaskData,
  type Moveability,
  type RowKey,
  type TaskId,
} from './model'
import { dayCenterX, spanRect, todayMarker, type Timeline } from './scale'

export const ROW_HEIGHT = 32
/** dataviz: a bar is at most 24 px thick. */
export const BAR_HEIGHT = 20
export const DIAMOND_SIZE = 14
/** WCAG 2.5.8. */
export const HIT_SIZE = 24
export const HANDLE_WIDTH = 12
export const MIN_BAR_FOR_HANDLES = 36

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface BarGeometry {
  type: 'bar'
  /** In order: start is never after end here, even for a row whose stored dates are the wrong way round (`inverted`). */
  startDay: Day
  endDay: Day
  rect: Rect
  hit: Rect
  handles: { start: Rect | null; end: Rect | null }
  clipsLeft: boolean
  clipsRight: boolean
}

export interface DeadlineGeometry {
  type: 'deadline'
  day: Day
  centerX: number
  centerY: number
  rect: Rect
  hit: Rect
  /** The zone left of the diamond that is dragged to give the task a start date; null when the task cannot be moved. */
  addStart: Rect | null
}

export interface MilestoneGeometry {
  type: 'milestone'
  day: Day
  centerX: number
  centerY: number
  rect: Rect
  hit: Rect
}

/**
 * A calendar event: a locked bar between its two days (at least one column wide). It has no handles and no drop zone: its dates belong to the Task Calendar, so nothing here can move it. It still
 * has a `hit` rectangle, because it is a control that can be focused and opened to read why it is locked.
 */
export interface EventGeometry {
  type: 'event'
  startDay: Day
  endDay: Day
  rect: Rect
  hit: Rect
  clipsLeft: boolean
  clipsRight: boolean
}

export interface SummaryGeometry {
  type: 'summary'
  startDay: Day
  endDay: Day
  rect: Rect
  /** `work` when it spans the dated work below it, `window` when there is none and it shows the group's own window. */
  basis: 'work' | 'window'
  /** The group's own window, when it has both ends. */
  window: Rect | null
  clipsLeft: boolean
  clipsRight: boolean
}

export interface NoGeometry {
  type: 'none'
  reason: 'unscheduled' | 'no-task' | 'no-dates'
}

export type Geometry = BarGeometry | DeadlineGeometry | MilestoneGeometry | EventGeometry | SummaryGeometry | NoGeometry

export interface Anchors {
  left: number
  right: number
  y: number
}

export interface LayoutRow {
  key: RowKey
  row: GanttRow
  taskId: TaskId | null
  depth: number
  index: number
  y: number
  height: number
  hasChildren: boolean
  expanded: boolean
  geometry: Geometry
  /** The dates the shape was drawn from. Null for a row that has no task. */
  shown: DateWindow | null
  /** The dates come from `options.shown` (a pending or just-confirmed move), not from the feed. */
  fromOverlay: boolean
  overdue: boolean
  completed: boolean
  /** The stored start is after the stored due date. The shape is drawn between the two. */
  inverted: boolean
  /** Outside the dates of the project it is in (DT-21): a soft note. */
  outsideWindow: boolean
  moveability: Moveability | null
  /** The other projects a task is filed in (D2): the "also in" chip. A name is null when that project is not in the feed. */
  alsoIn: Array<{ projectId: string; title: string | null }>
  /** Where an edge attaches: the left and right edge of the shape and its vertical centre. Null for a row with no shape. */
  anchors: Anchors | null
}

export interface UnscheduledItem {
  key: RowKey
  taskId: TaskId
  title: string
  assigneeName: string | null
  /** A start date with no due date. */
  start: string | null
  /** Where the task sits: the titles of its project and workstream, outermost first. */
  path: string[]
  moveability: Moveability
}

export interface GanttLayout {
  rows: LayoutRow[]
  byKey: Map<RowKey, LayoutRow>
  /** The first visible row of each task. */
  byTaskId: Map<TaskId, LayoutRow>
  unscheduled: UnscheduledItem[]
  rowHeight: number
  /** `rows.length * rowHeight`. */
  height: number
  /** The days the dated work covers, or null when nothing is dated. Group windows are not part of it: a main project's own window is often long over (SP-16). */
  extent: { startDay: Day; endDay: Day } | null
  today: ReturnType<typeof todayMarker>
}

export interface LayoutOptions {
  timeline: Timeline
  /** Keys of the rows folded shut. Everything else is open. */
  collapsed?: ReadonlySet<RowKey>
  rowHeight?: number
  /** Dates to draw instead of the feed's, by task id: the pending moves and the ones just confirmed. */
  shown?: ReadonlyMap<TaskId, DateWindow>
  /** The day "overdue" is judged against when the dates come from `shown`. The feed's own today by default. */
  today?: Day
}

const NO_KEYS: ReadonlySet<RowKey> = new Set()
const NO_WINDOWS: ReadonlyMap<TaskId, DateWindow> = new Map()

/* ────────────────────────────────────────────────────────────────────────
 * The visible rows
 * ──────────────────────────────────────────────────────────────────────── */

/** The rows that are on screen, in tree order, with their depth: a row inside a folded group is not. */
export function visibleKeys(feed: GanttFeed, collapsed: ReadonlySet<RowKey> = NO_KEYS): Array<{ key: RowKey; depth: number }> {
  const out: Array<{ key: RowKey; depth: number }> = []
  const visit = (key: RowKey, depth: number): void => {
    out.push({ key, depth })
    if (collapsed.has(key)) return
    for (const child of feed.children.get(key) ?? []) visit(child, depth + 1)
  }
  for (const top of feed.children.get(null) ?? []) visit(top, 0)
  return out
}

/** The keys of every row above `key`, nearest first. */
export function ancestorKeys(feed: GanttFeed, key: RowKey): RowKey[] {
  const out: RowKey[] = []
  let cursor = feed.byKey.get(key)?.parentKey ?? null
  while (cursor !== null && !out.includes(cursor)) {
    out.push(cursor)
    cursor = feed.byKey.get(cursor)?.parentKey ?? null
  }
  return out
}

/* ────────────────────────────────────────────────────────────────────────
 * Spans
 * ──────────────────────────────────────────────────────────────────────── */

interface Span {
  start: Day
  end: Day
}

function union(a: Span | null, b: Span | null): Span | null {
  if (a === null) return b
  if (b === null) return a
  return { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) }
}

/** The days a window covers: both ends when it has both (in order, whatever the stored order), the one day when it has only a due date, nothing otherwise. */
function windowSpan(window: DateWindow): Span | null {
  const start = window.start === null ? null : parseDay(window.start)
  const due = window.due === null ? null : parseDay(window.due)
  if (due === null) return null
  if (start === null) return { start: due, end: due }
  return { start: Math.min(start, due), end: Math.max(start, due) }
}

function bounds(window: { start: string | null; due: string | null }): { start: Day | null; due: Day | null } {
  return { start: window.start === null ? null : parseDay(window.start), due: window.due === null ? null : parseDay(window.due) }
}

/* ────────────────────────────────────────────────────────────────────────
 * Shapes
 * ──────────────────────────────────────────────────────────────────────── */

function barFor(timeline: Timeline, span: Span, top: number, rowHeight: number, movable: boolean): BarGeometry {
  const { x, width } = spanRect(timeline, span.start, span.end)
  const barY = top + (rowHeight - BAR_HEIGHT) / 2
  const hitWidth = Math.max(width, HIT_SIZE)
  const hasHandles = movable && width >= MIN_BAR_FOR_HANDLES
  return {
    type: 'bar',
    startDay: span.start,
    endDay: span.end,
    rect: { x, y: barY, width, height: BAR_HEIGHT },
    hit: { x: x - (hitWidth - width) / 2, y: top, width: hitWidth, height: rowHeight },
    handles: {
      start: hasHandles ? { x, y: top, width: HANDLE_WIDTH, height: rowHeight } : null,
      end: hasHandles ? { x: x + width - HANDLE_WIDTH, y: top, width: HANDLE_WIDTH, height: rowHeight } : null,
    },
    clipsLeft: span.start < timeline.startDay,
    clipsRight: span.end > timeline.endDay,
  }
}

function pointFor(timeline: Timeline, day: Day, top: number, rowHeight: number): { centerX: number; centerY: number; rect: Rect; hit: Rect } {
  const centerX = dayCenterX(timeline, day)
  const centerY = top + rowHeight / 2
  return {
    centerX,
    centerY,
    rect: { x: centerX - DIAMOND_SIZE / 2, y: centerY - DIAMOND_SIZE / 2, width: DIAMOND_SIZE, height: DIAMOND_SIZE },
    hit: { x: centerX - HIT_SIZE / 2, y: top, width: HIT_SIZE, height: rowHeight },
  }
}

function anchorsOf(geometry: Geometry, top: number, rowHeight: number): Anchors | null {
  const y = top + rowHeight / 2
  switch (geometry.type) {
    case 'bar':
    case 'summary':
    case 'deadline':
    case 'milestone':
    case 'event':
      return { left: geometry.rect.x, right: geometry.rect.x + geometry.rect.width, y }
    case 'none':
      return null
  }
}

/** Whether a task shown with these dates is overdue, by the one overdue rule (lib/task/overdue.ts): not finished, not paused, and its last day before today. A window with no due day is never late. */
export function isOverdueOn(status: string, window: DateWindow, today: Day): boolean {
  if (isFinishedStatus(status) || isPausedStatus(status)) return false
  const span = windowSpan(window)
  return span !== null && span.end < today
}

/* ────────────────────────────────────────────────────────────────────────
 * The layout
 * ──────────────────────────────────────────────────────────────────────── */

export function layoutFeed(feed: GanttFeed, options: LayoutOptions): GanttLayout {
  const { timeline } = options
  const rowHeight = options.rowHeight ?? ROW_HEIGHT
  const collapsed = options.collapsed ?? NO_KEYS
  const overlay = options.shown ?? NO_WINDOWS
  const today = options.today ?? feed.meta.today

  const dates = (task: GanttTaskData): { window: DateWindow; fromOverlay: boolean } => {
    const override = overlay.get(task.taskId)
    return override ? { window: override, fromOverlay: true } : { window: windowOf(task), fromOverlay: false }
  }

  // The span of the work a row stands for, and of everything under it. A group's own span is the union of its children's, whatever is folded.
  const ownSpan = (row: GanttRow): Span | null => {
    const task = taskOf(row)
    if (task) return windowSpan(dates(task).window)
    if (row.kind === 'milestone') {
      const day = row.due === null ? null : parseDay(row.due)
      return day === null ? null : { start: day, end: day }
    }
    // An event is drawn, so it is part of the days the chart must show and of the span of the project it belongs to.
    if (row.kind === 'event') return windowSpan({ start: row.start, due: row.due ?? row.start })
    return null
  }
  const subtree = new Map<RowKey, Span | null>()
  const spanUnder = (key: RowKey): Span | null => {
    if (subtree.has(key)) return subtree.get(key) ?? null
    const row = feed.byKey.get(key) as GanttRow
    let span = ownSpan(row)
    for (const child of feed.children.get(key) ?? []) span = union(span, spanUnder(child))
    subtree.set(key, span)
    return span
  }
  let extent: Span | null = null
  for (const top of feed.children.get(null) ?? []) extent = union(extent, spanUnder(top))

  // The window of the nearest project above a row.
  const projectWindow = (row: GanttRow): { start: Day | null; due: Day | null } | null => {
    for (const key of ancestorKeys(feed, row.key)) {
      const ancestor = feed.byKey.get(key)
      if (ancestor && ancestor.kind === 'project') return bounds(ancestor)
    }
    return null
  }

  const rows: LayoutRow[] = []
  const byKey = new Map<RowKey, LayoutRow>()
  const byTaskId = new Map<TaskId, LayoutRow>()

  visibleKeys(feed, collapsed).forEach(({ key, depth }, index) => {
    const row = feed.byKey.get(key) as GanttRow
    const top = index * rowHeight
    const task = taskOf(row)
    const children = feed.children.get(key) ?? []

    let geometry: Geometry
    let shown: DateWindow | null = null
    let fromOverlay = false
    let moves: Moveability | null = null
    let inverted = false
    let span: Span | null = null

    if (task) {
      const result = dates(task)
      shown = result.window
      fromOverlay = result.fromOverlay
      moves = moveability(task)
      const raw = bounds(shown)
      inverted = raw.start !== null && raw.due !== null && raw.start > raw.due
      span = windowSpan(shown)
      if (span === null) geometry = { type: 'none', reason: 'unscheduled' }
      else if (raw.start === null) {
        const point = pointFor(timeline, span.end, top, rowHeight)
        geometry = {
          type: 'deadline',
          day: span.end,
          ...point,
          addStart: moves.canMove ? { x: point.hit.x - HIT_SIZE, y: top, width: HIT_SIZE, height: rowHeight } : null,
        }
      } else geometry = barFor(timeline, span, top, rowHeight, moves.canMove)
    } else if (row.kind === 'ticket') {
      geometry = { type: 'none', reason: 'no-task' }
    } else if (row.kind === 'event') {
      span = ownSpan(row)
      moves = eventMoveability(row)
      if (span === null) geometry = { type: 'none', reason: 'no-dates' }
      else {
        const { x, width } = spanRect(timeline, span.start, span.end)
        const hitWidth = Math.max(width, HIT_SIZE)
        geometry = {
          type: 'event',
          startDay: span.start,
          endDay: span.end,
          rect: { x, y: top + (rowHeight - BAR_HEIGHT) / 2, width, height: BAR_HEIGHT },
          hit: { x: x - (hitWidth - width) / 2, y: top, width: hitWidth, height: rowHeight },
          clipsLeft: span.start < timeline.startDay,
          clipsRight: span.end > timeline.endDay,
        }
      }
    } else if (row.kind === 'milestone') {
      span = ownSpan(row)
      const completed = isCompleted(row.status)
      moves = completed
        ? { canMove: false, reason: 'This milestone is completed. Reopen it first to change its date.' }
        : row.lock
          ? { canMove: false, reason: row.lock.reason }
          : row.canMove
            ? { canMove: true, reason: null }
            : { canMove: false, reason: 'You cannot change the date of this milestone.' }
      geometry = span === null ? { type: 'none', reason: 'no-dates' } : { type: 'milestone', day: span.end, ...pointFor(timeline, span.end, top, rowHeight) }
    } else {
      // A project or a workstream: the span of its dated work, else its own window.
      const groupWindow = isGroup(row) ? bounds(row) : { start: null, due: null }
      const ownWindow: Span | null =
        groupWindow.start !== null && groupWindow.due !== null ? { start: Math.min(groupWindow.start, groupWindow.due), end: Math.max(groupWindow.start, groupWindow.due) } : null
      const work = spanUnder(key)
      span = work ?? ownWindow
      if (span === null) geometry = { type: 'none', reason: 'no-dates' }
      else {
        const rect = spanRect(timeline, span.start, span.end)
        const windowRect = ownWindow ? spanRect(timeline, ownWindow.start, ownWindow.end) : null
        const barY = top + (rowHeight - BAR_HEIGHT) / 2
        geometry = {
          type: 'summary',
          startDay: span.start,
          endDay: span.end,
          rect: { x: rect.x, y: barY, width: rect.width, height: BAR_HEIGHT },
          basis: work ? 'work' : 'window',
          window: windowRect ? { x: windowRect.x, y: barY, width: windowRect.width, height: BAR_HEIGHT } : null,
          clipsLeft: span.start < timeline.startDay,
          clipsRight: span.end > timeline.endDay,
        }
      }
    }

    const win = projectWindow(row)
    const outsideWindow = span !== null && win !== null && ((win.start !== null && span.start < win.start) || (win.due !== null && span.end > win.due))

    // The other projects a task is filed in. The project this row sits under is the first of the rows above it, or the one the feed names; the names come with the feed (`also_in`)
    // or, failing that, from a project row that happens to be in it.
    const alsoIn: LayoutRow['alsoIn'] = []
    if (task) {
      const ancestorProject = row.parentKey === null ? null : ancestorKeys(feed, key).map((k) => feed.byKey.get(k)).find((a) => a?.kind === 'project')
      const home = task.homeProjectId ?? ancestorProject?.id ?? null
      for (const projectId of new Set([...task.projectIds, ...task.alsoIn.map((entry) => entry.projectId)])) {
        if (projectId === home) continue
        const named = task.alsoIn.find((entry) => entry.projectId === projectId)?.name ?? null
        const project = feed.byKey.get(`project:${projectId}`)
        alsoIn.push({ projectId, title: named ?? (project ? project.title : null) })
      }
    }

    const layoutRow: LayoutRow = {
      key,
      row,
      taskId: task ? task.taskId : null,
      depth,
      index,
      y: top,
      height: rowHeight,
      hasChildren: children.length > 0,
      expanded: children.length > 0 && !collapsed.has(key),
      geometry,
      shown,
      fromOverlay,
      overdue: task ? (fromOverlay ? isOverdueOn(task.status, shown as DateWindow, today) : task.overdue) : false,
      completed: task ? isCompleted(task.status) : row.kind === 'milestone' ? isCompleted(row.status) : false,
      inverted,
      outsideWindow,
      moveability: moves,
      alsoIn,
      anchors: anchorsOf(geometry, top, rowHeight),
    }
    rows.push(layoutRow)
    byKey.set(key, layoutRow)
    if (task && !byTaskId.has(task.taskId)) byTaskId.set(task.taskId, layoutRow)
  })

  // The tray: the feed's list, minus a task whose pending move has just given it a due date.
  const unscheduled: UnscheduledItem[] = []
  for (const key of feed.unscheduled) {
    const row = feed.byKey.get(key)
    const task = row ? taskOf(row) : null
    if (!row || !task) continue
    const result = dates(task)
    if (result.fromOverlay && result.window.due !== null) continue
    const path = ancestorKeys(feed, key).reverse().map((k) => (feed.byKey.get(k) as GanttRow).title)
    unscheduled.push({
      key,
      taskId: task.taskId,
      title: row.title,
      assigneeName: task.assignee ? task.assignee.name : null,
      start: result.window.start,
      path,
      moveability: moveability(task),
    })
  }

  return {
    rows,
    byKey,
    byTaskId,
    unscheduled,
    rowHeight,
    height: rows.length * rowHeight,
    extent: extent ? { startDay: extent.start, endDay: extent.end } : null,
    today: todayMarker(timeline, today),
  }
}

/** The row at a vertical position, or null above, below or between. */
export function rowAt(layout: GanttLayout, y: number): LayoutRow | null {
  if (!Number.isFinite(y) || y < 0) return null
  return layout.rows[Math.floor(y / layout.rowHeight)] ?? null
}

/* ────────────────────────────────────────────────────────────────────────
 * What a screen reader says (research C: "Employee training, 12 to 16 Jan, 60 percent, overdue 3 days, assigned to Ravi")
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * The accessible name of a row. Name, the days it covers, how far along, how late, who, and what is in the way, each only when it is true. Colour carries none of it (WCAG 1.4.1): the
 * words are the same ones the legend uses.
 */
export function describeRow(item: LayoutRow, today: Day): string {
  const { row } = item
  const task = taskOf(row)
  const referenceYear = civilFromDays(today).year
  const parts: string[] = []

  parts.push(row.kind === 'ticket' ? (row.redacted ? 'Support ticket, details hidden' : `Ticket ${row.number ? `${row.number} ` : ''}${row.title}`.trim()) : row.kind === 'event' ? `Event ${row.title}` : row.title)

  const g = item.geometry
  if (g.type === 'bar') parts.push(formatSpan(g.startDay, g.endDay, referenceYear))
  else if (g.type === 'deadline') parts.push(`due ${formatSpan(g.day, g.day, referenceYear)}`)
  else if (g.type === 'milestone') parts.push(`milestone, ${formatSpan(g.day, g.day, referenceYear)}`)
  else if (g.type === 'summary') parts.push(formatSpan(g.startDay, g.endDay, referenceYear))
  else if (g.type === 'event') parts.push(formatSpan(g.startDay, g.endDay, referenceYear))
  else parts.push(g.reason === 'no-task' ? 'no task yet' : 'no date')

  if (task) {
    parts.push(item.completed ? 'completed' : `${Math.round(task.progress)} percent`)
    if (item.overdue && item.shown && item.shown.due !== null) {
      const due = parseDay(item.shown.due)
      const late = due === null ? 0 : diffDays(due, today)
      if (late > 0) parts.push(`overdue ${late} ${late === 1 ? 'day' : 'days'}`)
      else parts.push('overdue')
    }
    if (task.assignee) parts.push(`assigned to ${task.assignee.name}`)
    if (task.lock) parts.push(`locked: ${task.lock.reason}`)
  } else if (row.kind === 'milestone') {
    parts.push(row.status.toLowerCase())
  } else if (row.kind === 'event') {
    parts.push(`locked: ${row.lock.reason}`)
  }
  if (item.inverted) parts.push('the start is after the due date')
  if (item.outsideWindow) parts.push('outside the project dates')
  if (item.alsoIn.length > 0) parts.push(`also in ${item.alsoIn.map((p) => p.title ?? `project ${p.projectId}`).join(', ')}`)
  return parts.join(', ')
}

/** `22 Dec` for a card or a tooltip: the due date a task is shown with, or "No date". */
export function dueText(window: DateWindow | null): string {
  if (!window || window.due === null) return 'No date'
  const day = parseDay(window.due)
  return day === null ? 'No date' : formatShort(day)
}
