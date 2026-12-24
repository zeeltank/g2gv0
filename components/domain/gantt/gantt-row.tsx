'use client'

import { useId, type MouseEvent } from 'react'
import { CalendarDays, ChevronDown, ChevronRight, Flag, Link2, Lock, Ticket, UserRound } from 'lucide-react'
import type { Day } from '@/lib/gantt/dates'
import type { LayoutRow } from '@/lib/gantt/layout'
import { isGroup, taskOf } from '@/lib/gantt/model'
import { cn } from '@/lib/utils'
import { TimelineShape, type ShapeHandlers } from './gantt-shapes'
import { StatusIcon } from './status-icon'
import { statusKind } from './status'
import { dueText, eventPlace, firstNameOf, groupCount, initialsOf, rowName, rowTitle } from './text'

/**
 * ONE ROW OF THE TREEGRID: the left cells (sticky, so they stay put while the timeline scrolls sideways) and the timeline cell, in one `role="row"` (research C Part 3, APG treegrid).
 *
 * Because both halves are in one row there is one scroll container and no scroll sync, and a screen reader meets a real grid: row header (the task), assignee, due, timeline. The row carries
 * `aria-level`, `aria-expanded` on a group only, `aria-selected`, `aria-rowindex` (needed when the list is windowed) and a name that says what the row is; its focus is a roving tabindex.
 *
 * Selection and focus look different: the selected row is a tint of the accent over the whole row; the focused row (or the shape in it) gets the ring.
 */

/** The left block: the task, the assignee, the due date. Narrow screens keep only the task. */
export const LEFT_WIDTH = 420
export const LEFT_WIDTH_COMPACT = 176
const LEFT_COLUMNS = 'minmax(0,1fr) 104px 76px'
const LEFT_COLUMNS_COMPACT = 'minmax(0,1fr)'

export function leftColumns(compact: boolean): string {
  return compact ? LEFT_COLUMNS_COMPACT : LEFT_COLUMNS
}

/** The opaque version of the selected tint: the left block is sticky, so what scrolls under it must not show through. */
const SELECTED_LEFT = 'bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))] [&_.text-muted-foreground]:text-foreground'
const ROW_RING = 'group-focus-visible/row:ring-2 group-focus-visible/row:ring-inset group-focus-visible/row:ring-ring'

export interface RowHandlers {
  onToggle: (key: string) => void
  onSelect: (key: string) => void
  onOpenTitle: (item: LayoutRow) => void
  onRowFocus: (item: LayoutRow, target: HTMLElement) => void
  shape: ShapeHandlers
}

export interface GanttRowProps {
  item: LayoutRow
  today: Day
  leftWidth: number
  timelineWidth: number
  rowHeight: number
  compact: boolean
  /** The one row Tab arrives at (and the one whose shape Tab goes on to). */
  active: boolean
  selected: boolean
  saving: boolean
  blockedReason: string | null
  showLock: boolean
  floating: string | null
  /** What a screen reader is told about this row's shape beyond its name: why it cannot be moved, what it depends on. Empty when there is nothing to add. */
  description: string
  /** The id of the one shared sentence about the keys of a bar; set on a bar that can be moved. */
  helpId?: string
  /** `aria-rowindex`: the header is row 1. */
  rowIndex: number
  handlers: RowHandlers
}

function RowIcon({ item }: { item: LayoutRow }) {
  const { row } = item
  if (row.kind === 'project' || row.kind === 'workstream') return <span className="size-4 shrink-0" aria-hidden="true" />
  if (row.kind === 'group') return <UserRound className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
  if (row.kind === 'event') return <CalendarDays className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
  if (row.kind === 'milestone') return <Flag className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
  if (row.kind === 'ticket' && !row.task) return <Ticket className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
  return <StatusIcon kind={statusKind(taskOf(row)?.status)} late={item.overdue} />
}

function Assignee({ item }: { item: LayoutRow }) {
  const { row } = item
  if (isGroup(row) || row.kind === 'milestone') return <div role="gridcell" className="min-w-0" />
  if (row.kind === 'event') {
    // The lock is said in words beside the title (the whole sentence is the title of the cell and the words of the popover): an event is changed in the Task Calendar.
    return (
      <div role="gridcell" title={row.lock.reason} className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <Lock className="size-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="min-w-0 truncate">{eventPlace(row.lock.reason)}</span>
      </div>
    )
  }
  const assignee = taskOf(row)?.assignee ?? null
  if (!assignee || assignee.name === '') {
    return (
      <div role="gridcell" className="min-w-0 truncate text-xs text-muted-foreground">
        {row.kind === 'ticket' && !row.task ? 'No task yet' : 'No owner yet'}
      </div>
    )
  }
  return (
    <div role="gridcell" className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-muted text-[10px] font-medium text-foreground">
        {initialsOf(assignee.name)}
      </span>
      <span className="min-w-0 truncate" title={assignee.name}>
        {firstNameOf(assignee.name)}
      </span>
    </div>
  )
}

function Title({ item }: { item: LayoutRow }) {
  const { row } = item
  const group = isGroup(row)
  const number = row.kind === 'ticket' && !row.redacted ? row.number : null
  return (
    <span className={cn('min-w-0 flex-1 truncate text-left text-sm', group && 'font-medium')} title={rowTitle(row)}>
      {number && (
        <>
          <span className="font-mono text-xs text-muted-foreground">{number}</span>{' '}
        </>
      )}
      {row.title}
    </span>
  )
}

export function GanttRow({ item, today, leftWidth, timelineWidth, rowHeight, compact, active, selected, saving, blockedReason, showLock, floating, description, helpId, rowIndex, handlers }: GanttRowProps) {
  const { row } = item
  const group = isGroup(row)
  const clickable = row.kind === 'milestone' || row.kind === 'event' || taskOf(row) !== null
  const name = rowName(item, today)
  const count = group ? groupCount(row) : null
  const alsoIn = item.alsoIn.map((project) => project.title ?? 'another project').join(', ')
  const id = useId()
  const descriptionId = description !== '' ? `${id}-d` : undefined
  const describedBy = [blockedReason === null ? helpId : undefined, descriptionId].filter(Boolean).join(' ') || undefined

  return (
    <div
      role="row"
      data-gantt-row={item.key}
      data-kind={row.kind}
      aria-level={item.depth + 1}
      aria-rowindex={rowIndex}
      aria-expanded={item.hasChildren ? item.expanded : undefined}
      aria-selected={selected}
      aria-label={name}
      tabIndex={active ? 0 : -1}
      className={cn('group/row absolute left-0 flex border-b border-border/60 outline-none', group && 'bg-muted/60', selected && 'bg-primary/10')}
      style={{ top: item.y, height: rowHeight, width: leftWidth + timelineWidth }}
      onClick={() => handlers.onSelect(item.key)}
      onFocus={(event) => handlers.onRowFocus(item, event.target as HTMLElement)}
    >
      <div
        className={cn('sticky left-0 z-10 grid shrink-0 items-center gap-2 border-r border-border/60', ROW_RING, group ? 'bg-muted' : selected ? SELECTED_LEFT : 'bg-card')}
        style={{ width: leftWidth, gridTemplateColumns: leftColumns(compact), paddingLeft: 12 + item.depth * 16, paddingRight: 12 }}
      >
        <div role="rowheader" className="flex min-w-0 items-center gap-2">
          {item.hasChildren ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`${item.expanded ? 'Collapse' : 'Expand'} ${row.title}`}
              data-gantt-toggle={item.key}
              className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                event.stopPropagation()
                handlers.onToggle(item.key)
              }}
            >
              {item.expanded ? <ChevronDown className="size-4" strokeWidth={1.5} aria-hidden="true" /> : <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />}
            </button>
          ) : (
            <span className="size-6 shrink-0" aria-hidden="true" />
          )}
          <RowIcon item={item} />
          {clickable ? (
            <button
              type="button"
              tabIndex={-1}
              data-gantt-cell="title"
              data-gantt-title={item.key}
              className="flex min-w-0 flex-1 rounded-sm text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                event.stopPropagation()
                handlers.onOpenTitle(item)
              }}
            >
              <Title item={item} />
            </button>
          ) : (
            <Title item={item} />
          )}
          {item.alsoIn.length > 0 && (
            <span data-gantt-also-in title={`Also in ${alsoIn}`} className="flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 text-muted-foreground">
              <Link2 className="size-3" strokeWidth={1.5} aria-hidden="true" />
              <span className="sr-only">Also in {alsoIn}</span>
            </span>
          )}
        </div>
        {!compact && group && (
          <div role="gridcell" className="col-span-2 text-right text-xs tabular-nums text-muted-foreground">
            {count}
          </div>
        )}
        {!compact && !group && (
          <>
            <Assignee item={item} />
            <div role="gridcell" className={cn('truncate text-right font-mono text-xs tabular-nums', item.overdue ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              {dueText(item, today)}
            </div>
          </>
        )}
      </div>
      <div role="gridcell" data-gantt-timeline-cell className={cn('relative shrink-0 overflow-clip', ROW_RING)} style={{ width: timelineWidth, height: rowHeight }}>
        {descriptionId && (
          <span id={descriptionId} className="sr-only">
            {description}
          </span>
        )}
        <TimelineShape
          item={item}
          today={today}
          rowHeight={rowHeight}
          name={name}
          describedBy={describedBy}
          tabIndex={active ? 0 : -1}
          blockedReason={row.kind === 'milestone' ? null : blockedReason}
          showLock={showLock}
          selected={selected}
          saving={saving}
          floating={floating}
          handlers={handlers.shape}
        />
      </div>
    </div>
  )
}
