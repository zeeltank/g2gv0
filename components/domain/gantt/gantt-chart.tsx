'use client'

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref, type UIEvent } from 'react'
import type { Day } from '@/lib/gantt/dates'
import type { LayoutRow } from '@/lib/gantt/layout'
import type { RowKey, TaskId } from '@/lib/gantt/model'
import { xToDay } from '@/lib/gantt/scale'
import { cn } from '@/lib/utils'
import { GANTT_HEADER_HEIGHT, type ChartModel } from './chart-model'
import { GanttHeader } from './gantt-header'
import { GanttBackdrop, GanttOverlay } from './gantt-layers'
import { GanttRow, LEFT_WIDTH, LEFT_WIDTH_COMPACT, type RowHandlers } from './gantt-row'
import { centerDayAt, pageDelta, scrollLeftToCenter, scrollLeftToReveal } from './scroll-math'
import { WINDOW_THRESHOLD, rowWindow, scrollTopForRow } from './windowing'

/**
 * THE CHART: one scroll container holding the sticky header, the rows (windowed above 200) and the two layers (lib: gantt-layers.tsx). It is the WAI-ARIA treegrid.
 *
 *   - ONE SCROLL CONTAINER, NATIVE SCROLLING. The container scrolls with the wheel, touch, the keyboard and the scrollbar like any other; there is no custom pan, so nothing here takes a
 *     dragging movement away from a person who cannot make one (WCAG 2.5.7). "Today", "Earlier" and "Later" are buttons that ask the container to scroll.
 *   - THE VIEWPORT IS KEPT WHERE IT WAS. When the timeline is drawn again with another scale, or its first day moves because a task was dropped before it, the day that was in the middle stays
 *     in the middle (scroll-math.ts). The first time it is drawn, today is in the middle.
 *   - ROW WINDOWING above 200 rows (windowing.ts): only the rows in view, plus overscan and the rows that must stay (the one with focus, the one a popover hangs from), are in the page, with
 *     `aria-rowcount` on the grid and `aria-rowindex` on every row.
 *   - STICKY HEADER AND LEFT BLOCK NEVER COVER A FOCUSED THING: `scroll-padding` as tall and as wide as they are.
 *   - NO LAYOUT READS IN RENDER. The width and height of the container come from a ResizeObserver; the scroll position from the scroll event.
 */

/** A container narrower than this shows only the task column; the rest is in the bar's name and in the dates popover. */
export const COMPACT_BELOW = 640
/** Before the container has been measured (and in a test, which has no layout). */
const DEFAULT_VIEWPORT_HEIGHT = 600

export interface GanttChartHandle {
  scrollToToday: () => void
  scrollPage: (direction: -1 | 1) => void
  scrollToDay: (day: Day) => void
  scrollRowIntoView: (index: number) => void
  /** Focus a row, or one of its controls by position. True when focus moved now; false when the row has to be brought into the page first (it is focused as soon as it is there). */
  focusRow: (key: RowKey, cell: number | null) => boolean
  /** Focus the bar, marker or flag of a row, the same way. */
  focusShape: (key: RowKey) => boolean
  /** The controls of a row that arrow keys reach, in order: the title and the shape. */
  cellsOf: (key: RowKey) => HTMLElement[]
  /** The day under a point of the screen, or null when the point is not over the timeline. */
  dayAtPoint: (clientX: number, clientY: number) => Day | null
  element: () => HTMLElement | null
}

export interface GanttChartProps {
  model: ChartModel
  refreshing: boolean
  label: string
  activeKey: RowKey | null
  selectedKey: RowKey | null
  saving: ReadonlySet<TaskId>
  readOnlyReason: string | null
  /** The words of a drag under way, beside the task being dragged. */
  floating: { taskId: TaskId; text: string } | null
  /** The day a chip from the tray is over. */
  dropDay: Day | null
  /** What a row's shape depends on, in words (the sentences of its dependency lines); a screen reader reads them with the bar. */
  notesFor: (item: LayoutRow) => readonly string[]
  /** The id of the shared sentence about the keys of a bar. */
  helpId?: string
  /** Rows that must stay in the page when the list is windowed. */
  pinnedKeys: readonly RowKey[]
  handlers: RowHandlers
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onScrollEdges?: (edges: { left: boolean; right: boolean }) => void
  /**
   * Take all the height the parent leaves (a flex column with a bounded height) instead of the page-flow cap of 72 % of the window: the chart then has its own vertical scroll and its sticky header
   * at any window size. The parent must give it room (`min-h-0`); without a bounded parent it is as tall as its rows.
   */
  fill?: boolean
  ref?: Ref<GanttChartHandle>
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollSideways(el: HTMLElement, left: number): void {
  if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  else el.scrollLeft = left
}

function selectorFor(key: RowKey): string {
  return `[data-gantt-row="${key.replace(/["\\]/g, '\\$&')}"]`
}

type FocusTarget = number | null | 'shape'

/** The controls of a row that arrow keys reach, in order: the title button and the shape. */
function cellsIn(row: HTMLElement): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>('[data-gantt-cell]'))
}

/** Focus a row or one of its controls, if the row is in the page. */
function focusIn(scroller: HTMLElement | null, key: RowKey, target: FocusTarget): boolean {
  const row = scroller?.querySelector<HTMLElement>(selectorFor(key))
  if (!row) return false
  // A control the row does not have is not a reason to leave focus where it was: the row itself takes it.
  const element = target === null ? row : target === 'shape' ? row.querySelector<HTMLElement>('[data-gantt-cell="shape"]') : cellsIn(row)[target]
  ;(element ?? row).focus()
  return true
}

export function GanttChart({ model, refreshing, label, activeKey, selectedKey, saving, readOnlyReason, floating, dropDay, notesFor, helpId, pinnedKeys, handlers, onKeyDown, onScrollEdges, fill = false, ref }: GanttChartProps) {
  const { layout, timeline } = model
  const rows = layout.rows
  const rowHeight = layout.rowHeight
  const scrollerRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const centerDay = useRef<Day | null>(null)
  const pendingFocus = useRef<{ key: RowKey; target: FocusTarget } | null>(null)
  const anchor = useRef<{ startDay: Day; pxPerDay: number; leftWidth: number } | null>(null)
  const edges = useRef({ left: false, right: false })

  const [measure, setMeasure] = useState({ width: 0, height: DEFAULT_VIEWPORT_HEIGHT })
  const [topRow, setTopRow] = useState(0)
  const compact = measure.width > 0 && measure.width < COMPACT_BELOW
  const leftWidth = compact ? LEFT_WIDTH_COMPACT : LEFT_WIDTH
  const rowsHeight = rows.length * rowHeight
  const totalWidth = leftWidth + timeline.width

  // Whether there is more to scroll to on either side: told to the host when it changes, so Earlier and Later can say they have nowhere to go.
  const reportEdges = (el: HTMLElement) => {
    const next = { left: el.scrollLeft > 0, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 }
    if (next.left !== edges.current.left || next.right !== edges.current.right) {
      edges.current = next
      onScrollEdges?.(next)
    }
  }
  const resized = useEffectEvent((el: HTMLElement, box: { width: number; height: number }) => {
    setMeasure((previous) => (previous.width === box.width && previous.height === box.height ? previous : { width: box.width, height: box.height }))
    reportEdges(el)
  })

  useEffect(() => {
    const el = scrollerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (box) resized(el, box)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The viewport is kept where it was: the first draw puts today in the middle, a later one keeps the day that was in the middle.
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const previous = anchor.current
    anchor.current = { startDay: timeline.startDay, pxPerDay: timeline.pxPerDay, leftWidth }
    if (previous && previous.startDay === timeline.startDay && previous.pxPerDay === timeline.pxPerDay && previous.leftWidth === leftWidth) return
    el.scrollLeft = scrollLeftToCenter(timeline, centerDay.current ?? model.today, el.clientWidth, leftWidth)
  }, [timeline, model.today, leftWidth])

  // A focus that had to wait for its row to be drawn (a windowed list) happens as soon as the row is in the page.
  useLayoutEffect(() => {
    const wanted = pendingFocus.current
    if (wanted && focusIn(scrollerRef.current, wanted.key, wanted.target)) pendingFocus.current = null
  })

  const pinnedIndices = useMemo(() => {
    const indices: number[] = []
    for (const key of pinnedKeys) {
      const found = layout.byKey.get(key)
      if (found) indices.push(found.index)
    }
    return indices
  }, [pinnedKeys, layout.byKey])
  const windowed = rowWindow({ rowCount: rows.length, rowHeight, scrollTop: topRow * rowHeight, viewportHeight: measure.height, headerHeight: GANTT_HEADER_HEIGHT, pinned: pinnedIndices })
  const band = windowed.windowed ? { top: windowed.indices[0] * rowHeight, bottom: (windowed.indices[windowed.indices.length - 1] + 1) * rowHeight } : null
  const activeRowKey = activeKey !== null && layout.byKey.has(activeKey) ? activeKey : (rows[0]?.key ?? null)

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget
    if (rows.length > WINDOW_THRESHOLD) setTopRow(Math.floor(el.scrollTop / rowHeight))
    centerDay.current = centerDayAt(timeline, el.scrollLeft, el.clientWidth, leftWidth)
    reportEdges(el)
  }

  useImperativeHandle(
    ref,
    () => {
      const cellsOf = (key: RowKey): HTMLElement[] => {
        const row = scrollerRef.current?.querySelector<HTMLElement>(selectorFor(key))
        return row ? cellsIn(row) : []
      }
      const focusWhenThere = (key: RowKey, target: FocusTarget): boolean => {
        if (focusIn(scrollerRef.current, key, target)) {
          pendingFocus.current = null
          return true
        }
        const found = layout.byKey.get(key)
        const el = scrollerRef.current
        if (!found || !el) return false
        pendingFocus.current = { key, target }
        const top = scrollTopForRow({ index: found.index, rowHeight, scrollTop: el.scrollTop, viewportHeight: el.clientHeight || measure.height, headerHeight: GANTT_HEADER_HEIGHT })
        el.scrollTop = top
        setTopRow(Math.floor(top / rowHeight))
        return false
      }
      return {
        scrollToToday: () => {
          const el = scrollerRef.current
          if (el) scrollSideways(el, scrollLeftToCenter(timeline, model.today, el.clientWidth, leftWidth))
        },
        scrollPage: (direction) => {
          const el = scrollerRef.current
          if (el) scrollSideways(el, Math.max(0, el.scrollLeft + direction * pageDelta(el.clientWidth, leftWidth)))
        },
        scrollToDay: (day) => {
          const el = scrollerRef.current
          if (!el) return
          const x = (day - timeline.startDay) * timeline.pxPerDay
          el.scrollLeft = scrollLeftToReveal({ scrollLeft: el.scrollLeft, viewportWidth: el.clientWidth, leftWidth, x, width: timeline.pxPerDay })
        },
        scrollRowIntoView: (index) => {
          const el = scrollerRef.current
          if (!el) return
          el.scrollTop = scrollTopForRow({ index, rowHeight, scrollTop: el.scrollTop, viewportHeight: el.clientHeight || measure.height, headerHeight: GANTT_HEADER_HEIGHT })
        },
        focusRow: (key, cell) => focusWhenThere(key, cell),
        focusShape: (key) => focusWhenThere(key, 'shape'),
        cellsOf,
        dayAtPoint: (clientX, clientY) => {
          const scroller = scrollerRef.current
          const backdrop = backdropRef.current
          if (!scroller || !backdrop) return null
          const view = scroller.getBoundingClientRect()
          const origin = backdrop.getBoundingClientRect()
          const left = Math.max(view.left + leftWidth, origin.left)
          const right = Math.min(view.right, origin.right)
          if (clientX < left || clientX >= right || clientY < view.top + GANTT_HEADER_HEIGHT || clientY > view.bottom) return null
          return xToDay(timeline, clientX - origin.left)
        },
        element: () => scrollerRef.current,
      }
    },
    [timeline, model.today, leftWidth, rowHeight, measure.height, layout.byKey],
  )

  return (
    <div
      ref={scrollerRef}
      role="treegrid"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      aria-colcount={compact ? 2 : 4}
      aria-busy={refreshing || undefined}
      aria-readonly={readOnlyReason !== null ? true : undefined}
      data-gantt-scroller
      className={cn('relative overflow-auto rounded-lg border border-border bg-card', fill && 'min-h-0 flex-1 overscroll-contain', refreshing && 'opacity-60 transition-opacity motion-reduce:transition-none')}
      style={{ maxHeight: fill ? undefined : 'min(72dvh, 760px)', scrollPaddingLeft: leftWidth, scrollPaddingTop: GANTT_HEADER_HEIGHT }}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
    >
      <div className="relative" style={{ width: totalWidth, height: GANTT_HEADER_HEIGHT + rowsHeight }}>
        <GanttHeader model={model} leftWidth={leftWidth} compact={compact} />
        <div className="relative" style={{ height: rowsHeight }}>
          <GanttBackdrop ref={backdropRef} model={model} leftWidth={leftWidth} height={rowsHeight} />
          {windowed.indices.map((index) => {
            const item = rows[index]
            const blocked = readOnlyReason ?? item.moveability?.reason ?? null
            // A row with no task has nothing to block, except an event, which is locked for good and says so.
            const blockable = item.taskId !== null || item.row.kind === 'event'
            return (
              <GanttRow
                key={item.key}
                item={item}
                today={model.today}
                leftWidth={leftWidth}
                timelineWidth={timeline.width}
                rowHeight={rowHeight}
                compact={compact}
                active={item.key === activeRowKey}
                selected={item.key === selectedKey}
                saving={item.taskId !== null && saving.has(item.taskId)}
                blockedReason={blockable ? blocked : null}
                showLock={item.moveability !== null && !item.moveability.canMove && !item.completed}
                floating={floating !== null && item.taskId === floating.taskId ? floating.text : null}
                description={[blockable ? blocked : null, ...notesFor(item)].filter(Boolean).join(' ')}
                helpId={helpId}
                rowIndex={index + 2}
                handlers={handlers}
              />
            )
          })}
          <GanttOverlay model={model} leftWidth={leftWidth} height={rowsHeight} rowHeight={rowHeight} band={band} dropDay={dropDay} />
        </div>
      </div>
    </div>
  )
}
