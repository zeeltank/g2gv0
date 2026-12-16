/**
 * THE CHART MODEL: FROM THE FEED TO EVERYTHING THE CHART DRAWS (pure; no DOM, no React).
 *
 * `lib/gantt` does the arithmetic (the timeline, the header, the layout of the rows, the routes of the dependency lines). This file only composes it into the one object the chart renders, and
 * decides three things the arithmetic leaves open:
 *
 *   - THE RANGE. The days the data covers, with air around them and today inside them (SP-16: a project whose window ended in September must still let a task be dropped near today). It is
 *     worked out from the feed and the moves that are on their way, and NOT from a drag that is still under way: a bar pulled past the right edge must not stretch the timeline under the
 *     pointer. When the drag ends it becomes a pending move, and the range grows then.
 *   - WHICH ROWS ARE IN THE TREE. A task with no due date is a chip in the Unscheduled tray, not a row (CONTRACT A2: "a client draws it in the tray only"; the approved mock-up does the same). The
 *     moment a move gives it a due date it is a row, with its bar, even before the server has answered.
 *   - A RANGE THAT IS A BUG. A date in the year 9999 would be a timeline of three million columns. A range longer than ten years is replaced by the usual window around today; the bar that
 *     lies outside it is clipped by the layout, as any bar past the edge is.
 */

import type { Day } from '@/lib/gantt/dates'
import { layoutEdges, type DrawnEdge } from '@/lib/gantt/deps'
import { layoutFeed, type GanttLayout } from '@/lib/gantt/layout'
import type { DateWindow, GanttFeed, RowKey, TaskId } from '@/lib/gantt/model'
import { buildHeader, createTimeline, suggestRange, weekendBands, type Band, type GanttScale, type Timeline, type TimelineHeader } from '@/lib/gantt/scale'

/** Row height of the approved mock-up (a multiple of 4; the bar is 20 and sits 8 from the top). */
export const GANTT_ROW_HEIGHT = 36
/** Two header rows of 28. */
export const GANTT_HEADER_HEIGHT = 56
/** A range longer than this is a data bug (ten years) and is not drawn. */
export const MAX_CHART_DAYS = 3650

export interface ChartRange {
  startDay: Day
  endDay: Day
}

export type ShownWindows = ReadonlyMap<TaskId, DateWindow>

/** The feed as the tree draws it: rows that are only in the tray are left out of the children lists (the rows themselves stay in `byKey`, which the tray reads). */
export function withoutTrayRows(feed: GanttFeed, shown: ShownWindows): GanttFeed {
  if (feed.unscheduled.length === 0) return feed
  const hidden = new Set<RowKey>()
  for (const key of feed.unscheduled) {
    const row = feed.byKey.get(key)
    const taskId = row && (row.kind === 'task' || row.kind === 'ticket') && row.task ? row.task.taskId : null
    // A move that has just given the task a due date puts it in the tree at once.
    if (taskId !== null && shown.get(taskId)?.due) continue
    hidden.add(key)
  }
  if (hidden.size === 0) return feed
  const children = new Map<RowKey | null, RowKey[]>()
  for (const [parent, keys] of feed.children) children.set(parent, keys.filter((key) => !hidden.has(key)))
  return { ...feed, children }
}

/** The days to draw: the data's extent with air around it, today inside, whole header cells. `shown` is the moves that are on their way (not a drag under way). */
export function chartRange(feed: GanttFeed, scale: GanttScale, shown: ShownWindows): ChartRange {
  const { today, weekStart } = feed.meta
  // The extent does not depend on the timeline it is asked of: a one-day probe is enough to read it.
  const probe = createTimeline({ scale, startDay: today, endDay: today })
  const { extent } = layoutFeed(feed, { timeline: probe, shown })
  const range = suggestRange({ extent, today, scale, weekStart })
  if (range.endDay - range.startDay + 1 > MAX_CHART_DAYS) return suggestRange({ extent: null, today, scale, weekStart })
  return range
}

export interface ChartModelInput {
  feed: GanttFeed
  scale: GanttScale
  range: ChartRange
  collapsed: ReadonlySet<RowKey>
  /** The dates the moves on their way are showing. */
  shown: ShownWindows
  /** A drag under way, on top of `shown`. */
  overlay?: ShownWindows
  rowHeight?: number
}

export interface ChartModel {
  /** The feed with the tray rows left out of the tree. */
  feed: GanttFeed
  timeline: Timeline
  header: TimelineHeader
  bands: Band[]
  layout: GanttLayout
  edges: DrawnEdge[]
  /** The edges that are broken right now, with the moves that are on their way counted. */
  violated: DrawnEdge[]
  today: Day
}

export function buildChartModel(input: ChartModelInput): ChartModel {
  const { feed, scale, range, collapsed } = input
  const rowHeight = input.rowHeight ?? GANTT_ROW_HEIGHT
  const shown: ShownWindows = input.overlay && input.overlay.size > 0 ? new Map([...input.shown, ...input.overlay]) : input.shown
  const visible = withoutTrayRows(feed, shown)
  const timeline = createTimeline({ scale, startDay: range.startDay, endDay: range.endDay })
  const layout = layoutFeed(visible, { timeline, collapsed, shown, rowHeight })
  const edges = layoutEdges(visible, layout, { shown })
  const today = feed.meta.today
  return {
    feed: visible,
    timeline,
    header: buildHeader(timeline, { weekStart: feed.meta.weekStart, weekendDays: feed.meta.weekendDays, today }),
    bands: weekendBands(timeline, feed.meta.weekendDays),
    layout,
    edges,
    violated: edges.filter((edge) => edge.state === 'violated'),
    today,
  }
}
