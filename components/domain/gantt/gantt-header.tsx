'use client'

import { formatSpan } from '@/lib/gantt/dates'
import { cn } from '@/lib/utils'
import { GANTT_HEADER_HEIGHT, type ChartModel } from './chart-model'
import { leftColumns } from './gantt-row'
import { yearOf } from './text'

/**
 * THE STICKY HEADER: the three left column heads and, on the right, the two tiers of the timeline (months over days or weeks, years over months).
 *
 * It sticks to the top of the scroll container and its left block sticks to the left, so the dates and the column names stay in view while the rows scroll under them. The scroll container
 * keeps `scroll-padding` as tall and as wide as they are, so a focused row or bar is never scrolled under them (web-design-guidelines: sticky headers must not cover the focused element).
 *
 * The timeline cells are decorative to a screen reader (`aria-hidden`): thirty dates read one after another say nothing a bar's own name does not say better. The column head has one name
 * that gives the range and today. Today is the accent pill on the day (day scale) or a small "Today" tag on the line (week and month scales); never a colour alone.
 */

export function GanttHeader({ model, leftWidth, compact }: { model: ChartModel; leftWidth: number; compact: boolean }) {
  const { header, timeline, layout, today } = model
  const reference = yearOf(today)
  const range = formatSpan(timeline.startDay, timeline.endDay, reference)
  const showTag = timeline.scale !== 'day' && layout.today !== null

  return (
    <div role="row" aria-rowindex={1} data-gantt-header className="sticky top-0 z-30 flex border-b border-border bg-muted text-xs text-muted-foreground" style={{ width: leftWidth + timeline.width, height: GANTT_HEADER_HEIGHT }}>
      <div className="sticky left-0 z-40 grid shrink-0 items-end gap-2 border-r border-border/60 bg-muted pb-2" style={{ width: leftWidth, gridTemplateColumns: leftColumns(compact), paddingLeft: 12, paddingRight: 12 }}>
        <div role="columnheader" className="pl-14">
          Task
        </div>
        {!compact && <div role="columnheader">Assignee</div>}
        {!compact && (
          <div role="columnheader" className="text-right">
            Due
          </div>
        )}
      </div>
      <div role="columnheader" aria-label={layout.today ? `Timeline, ${range}, with today marked` : `Timeline, ${range}`} className="relative shrink-0" style={{ width: timeline.width }}>
        <span className="sr-only">{layout.today ? `Timeline, ${range}, with today marked` : `Timeline, ${range}`}</span>
        <div aria-hidden="true" className="absolute left-0 top-0 w-full" style={{ height: GANTT_HEADER_HEIGHT / 2 }}>
          {header.top.map((cell) => (
            <span key={cell.key} className="absolute left-0 top-0 border-l border-border leading-7 text-foreground/80" style={{ width: cell.width, height: GANTT_HEADER_HEIGHT / 2, transform: `translateX(${cell.x}px)` }}>
              <span className="sticky inline-block whitespace-nowrap pl-2 font-medium" style={{ left: leftWidth }}>
                {cell.label}
              </span>
            </span>
          ))}
          {showTag && layout.today && (
            <span
              data-gantt-today-tag
              className="absolute left-0 top-1 z-10 -ml-6 w-12 rounded-full bg-primary text-center text-[11px] font-medium leading-5 text-primary-foreground"
              style={{ transform: `translateX(${layout.today.centerX}px)` }}
            >
              Today
            </span>
          )}
        </div>
        <div aria-hidden="true" className="absolute left-0 w-full" style={{ top: GANTT_HEADER_HEIGHT / 2, height: GANTT_HEADER_HEIGHT / 2 }}>
          {header.bottom.map((cell) => (
            <span
              key={cell.key}
              data-gantt-header-cell={cell.startDay}
              className={cn('absolute left-0 top-0 flex items-center font-mono text-[11px] tabular-nums', timeline.scale === 'day' ? 'justify-center' : 'border-l border-border pl-2', cell.weekend && 'opacity-65')}
              style={{ width: cell.width, height: GANTT_HEADER_HEIGHT / 2, transform: `translateX(${cell.x}px)` }}
            >
              {cell.today && timeline.scale === 'day' ? (
                <span data-gantt-today-pill className="inline-grid h-[18px] min-w-[22px] place-items-center rounded-full bg-primary px-1 font-medium text-primary-foreground">
                  {cell.label}
                </span>
              ) : (
                cell.label
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
