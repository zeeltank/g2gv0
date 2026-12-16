'use client'

import type { Ref } from 'react'
import { TriangleAlert } from 'lucide-react'
import { formatShort, weekday, type Day } from '@/lib/gantt/dates'
import type { DrawnEdge } from '@/lib/gantt/deps'
import { dayToX } from '@/lib/gantt/scale'
import type { ChartModel } from './chart-model'

/**
 * THE TWO LAYERS BEHIND AND ABOVE THE ROWS OF THE TIMELINE.
 *
 *   Backdrop   behind the rows: the weekends as a quiet band (nothing is skipped: DT-22, the days stay where they are) and a solid hairline at each week (or month) start. dataviz: a grid is a
 *              solid hairline one step off the surface, never dashed.
 *   Overlay    above the rows: the dependency lines in their three states, a badge on the end of a line that is broken, the Today line, and the column a task is about to be dropped on.
 *
 * Both are decorative to a screen reader (`aria-hidden`): everything they say is also said in words, on the bar (its description names what it depends on and whether the line holds), in the
 * strip above the chart (how many are broken) and in the legend. Neither takes a pointer except the badges, which show their sentence on hover.
 *
 * THE LINES NEVER LEAN ON HUE ALONE (WCAG 1.4.1). Direction is the arrowhead; the type is where the line leaves and enters (lib/gantt/deps.ts); the state is the line: solid grey holds, dotted grey is
 * "dates incomplete", solid red and heavier is broken and carries a badge and a sentence. Grey is `muted-foreground` (5.1:1 on a card), not the divider token (1.8:1).
 */

/** The x of each hairline: the start of each week at the day scale, the start of each cell at the week and month scales; never the first column. */
export function gridLineXs(model: ChartModel): number[] {
  const { timeline, header } = model
  const weekStart = model.feed.meta.weekStart
  const xs: number[] = []
  for (const cell of header.bottom) {
    if (cell.startDay <= timeline.startDay) continue
    if (timeline.scale === 'day' && weekday(cell.startDay) !== weekStart) continue
    xs.push(cell.x)
  }
  return xs
}

export function GanttBackdrop({ model, leftWidth, height, ref }: { model: ChartModel; leftWidth: number; height: number; ref?: Ref<HTMLDivElement> }) {
  const { timeline, bands } = model
  return (
    <div ref={ref} aria-hidden="true" data-gantt-backdrop data-gantt-timeline className="pointer-events-none absolute top-0" style={{ left: leftWidth, width: timeline.width, height }}>
      {bands.map((band) => (
        <span key={band.startDay} data-gantt-weekend className="absolute left-0 top-0 bg-muted" style={{ width: band.width, height, transform: `translateX(${band.x}px)` }} />
      ))}
      {gridLineXs(model).map((x) => (
        <span key={x} data-gantt-gridline className="absolute left-0 top-0 w-px bg-border/60" style={{ height, transform: `translateX(${x}px)` }} />
      ))}
    </div>
  )
}

const ARROW_SIZE = 6

function arrowPath(x: number, y: number, direction: 'left' | 'right'): string {
  const back = direction === 'right' ? -ARROW_SIZE : ARROW_SIZE
  return `M ${x} ${y} l ${back} -4 v 8 z`
}

/** Whether any part of a line is within `[top, bottom]` (the rows that are drawn, when the list is windowed). */
function inBand(edge: DrawnEdge, top: number, bottom: number): boolean {
  const ys = edge.route.points.map((point) => point.y)
  return Math.max(...ys) >= top && Math.min(...ys) <= bottom
}

export function GanttOverlay({
  model,
  leftWidth,
  height,
  rowHeight,
  band,
  dropDay,
}: {
  model: ChartModel
  leftWidth: number
  height: number
  rowHeight: number
  /** The vertical span that is drawn when the list is windowed; null draws everything. */
  band: { top: number; bottom: number } | null
  /** The day a task from the tray is about to be dropped on. */
  dropDay: Day | null
}) {
  const { timeline, layout, edges } = model
  const drawn = band ? edges.filter((edge) => inBand(edge, band.top - rowHeight, band.bottom + rowHeight)) : edges
  const broken = drawn.filter((edge) => edge.state === 'violated')

  return (
    <div aria-hidden="true" data-gantt-overlay className="pointer-events-none absolute top-0 z-[5]" style={{ left: leftWidth, width: timeline.width, height }}>
      <svg width={timeline.width} height={height} className="absolute left-0 top-0 overflow-visible" focusable="false">
        {drawn.map((edge) => {
          const violated = edge.state === 'violated'
          return (
            <g key={edge.edge.id} data-gantt-edge={edge.edge.id} data-state={edge.state} data-type={edge.edge.type}>
              <path
                d={edge.route.path}
                fill="none"
                strokeWidth={violated ? 2 : 1.5}
                strokeLinejoin="round"
                strokeDasharray={edge.state === 'incomplete' ? '2 3' : undefined}
                className={violated ? 'stroke-destructive' : 'stroke-muted-foreground'}
              />
              <path d={arrowPath(edge.route.arrow.x, edge.route.arrow.y, edge.route.arrow.direction)} className={violated ? 'fill-destructive' : 'fill-muted-foreground'} />
            </g>
          )
        })}
      </svg>
      {broken.map((edge) => {
        const { x, y, direction } = edge.route.arrow
        return (
          <span
            key={edge.edge.id}
            role="img"
            aria-label={edge.label}
            title={edge.label}
            data-gantt-badge={edge.edge.id}
            className="pointer-events-auto absolute left-0 top-0 flex size-5 items-center justify-center rounded-full border border-destructive bg-card text-destructive"
            style={{ transform: `translate(${direction === 'right' ? x - 34 : x + 14}px, ${y - 10}px)` }}
          >
            <TriangleAlert className="size-3" strokeWidth={1.5} aria-hidden="true" />
          </span>
        )
      })}
      {layout.today && <span data-gantt-today className="absolute left-0 top-0 w-0.5 bg-primary" style={{ height, transform: `translateX(${layout.today.centerX - 1}px)` }} />}
      {dropDay !== null && (
        <span data-gantt-drop className="absolute left-0 top-0 border-x border-primary bg-primary/10" style={{ width: timeline.pxPerDay, height, transform: `translateX(${dayToX(timeline, dropDay)}px)` }}>
          <span className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">Due {formatShort(dropDay)}</span>
        </span>
      )}
    </div>
  )
}
