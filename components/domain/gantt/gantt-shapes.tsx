'use client'

import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { CalendarDays, Check, Flag, Lock, Ticket } from 'lucide-react'
import type { Day } from '@/lib/gantt/dates'
import type { BarGeometry, DeadlineGeometry, EventGeometry, LayoutRow, MilestoneGeometry, Rect, SummaryGeometry } from '@/lib/gantt/layout'
import { taskOf } from '@/lib/gantt/model'
import { cn } from '@/lib/utils'
import { statusKind, type StatusKind } from './status'
import { dueText, lateLabel } from './text'

/**
 * THE SHAPES ON THE TIMELINE: a bar, a deadline diamond, a milestone flag and a summary bar (CONTRACT D8, the approved mock-up).
 *
 * ONE NEUTRAL SERIES. A bar is the neutral slate of the theme with a 1 px outline chosen to read at 3:1 or better on a card and on a muted row (WCAG 1.4.11: worked out by hand at about 3.4:1 on a
 * card and 3.2:1 on a muted row in the light theme; NOT yet proved by a test: the contrast test of the worklog's resume point is not written). State is an outline and a word, never a hue alone: in progress is the accent outline, late is a 2 px red outline with "Late 3d" in the bar (or beside it when the bar is too short
 * to hold the words, and never clipped: a label that does not fit moves out), completed is the lighter bar with a check, on hold is a dashed outline. Green and amber are not used.
 *
 * EVERY BAR IS A REAL CONTROL. A `<button>` the full height of the row and at least 24 px wide (WCAG 2.5.8), with an accessible name, a description (why it cannot be moved, what it depends on) and
 * `aria-disabled` when it cannot be moved. The painted bar inside is 20 px thick (dataviz: at most 24). The resize zones are 24 px wide, centred on the bar's two edges, and only on a bar
 * wide enough to leave room to grab its body (lib/gantt/layout.ts: 36 px); their grips show on hover, on focus and while the row is selected.
 *
 * AN EVENT IS DRAWN, NEVER DRAGGED. A calendar event of a project is a bar with no fill, a solid dark outline and a calendar mark, with a lock on it when it is wide enough: three things that are not
 * a colour (the fill, the outline and the icon), so it cannot be taken for a task, and a button that opens the words "Change it in Task Calendar". It has no pointer handlers and no grips.
 *
 * ONE BUTTON, WHATEVER IT IS DRAWN AS. A task's button is the same element whether it is drawn as a diamond or as a bar. That matters in one place: dragging the left zone of a diamond gives the
 * task a start date, so halfway through the drag the diamond becomes a bar, and the element that holds the pointer must not be replaced under it (a browser ends the drag when it is).
 *
 * Position is `transform: translateX()`, never `left`, and nothing on a shape carries a transition: a drag changes the target day and the shape is drawn there (no animation of width, height,
 * left or top; the moving part is the compositor's).
 */

/** The five pointer handlers of a drag (use-pointer-drag.ts builds them). */
export interface PointerProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: (event: PointerEvent<HTMLElement>) => void
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void
  onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void
}

export interface ShapeHandlers {
  /** The pointer handlers of a drag for this row's shape, or none (a milestone, a row with no task). */
  dragFor?: (item: LayoutRow) => PointerProps | undefined
  onClick?: (event: MouseEvent<HTMLElement>, item: LayoutRow) => void
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, item: LayoutRow) => void
  onFocus?: (item: LayoutRow) => void
}

export interface ShapeProps {
  item: LayoutRow
  today: Day
  rowHeight: number
  name: string
  describedBy?: string
  /** 0 for the one shape Tab arrives at (the one of the active row), -1 for every other. */
  tabIndex: 0 | -1
  /** Why this cannot be moved (the read-only sentence, or the task's own reason); null when it can. It makes the shape `aria-disabled`. */
  blockedReason: string | null
  /** The task's own lock is drawn on the bar (a calendar-owned date, a task that is not the viewer's). A read-only screen says so once, in its banner, not on every bar. */
  showLock: boolean
  selected: boolean
  /** A move of this task is on its way to the server. */
  saving: boolean
  /** The words of a drag under way ("Moved to 18 to 23 Dec"), drawn beside the shape. */
  floating: string | null
  handlers: ShapeHandlers
}

/** A late label is written inside a bar that is at least this wide, and beside it otherwise. */
export const LABEL_MIN_BAR_WIDTH = 56
/** An icon is drawn inside a bar that is at least this wide. */
export const ICON_MIN_BAR_WIDTH = 28
/** WCAG 2.5.8: a resize zone is at least 24 by 24 px even though the grip painted in it is 8 wide. */
export const GRIP_ZONE = 24

function barPaint(kind: StatusKind, late: boolean): string {
  if (late) return 'border-2 border-destructive bg-card'
  switch (kind) {
    case 'completed':
      return 'border border-muted-foreground/80 bg-muted'
    case 'in-progress':
      return 'border border-primary bg-primary/10'
    case 'on-hold':
      return 'border border-dashed border-muted-foreground/80 bg-muted-foreground/15'
    default:
      return 'border border-muted-foreground/80 bg-muted-foreground/15'
  }
}

function diamondPaint(kind: StatusKind, late: boolean): string {
  if (late) return 'bg-destructive'
  switch (kind) {
    case 'completed':
      return 'border-2 border-muted-foreground bg-card'
    case 'in-progress':
      return 'bg-primary'
    case 'on-hold':
      return 'border-2 border-dashed border-muted-foreground bg-card'
    default:
      return 'bg-muted-foreground'
  }
}

/** What every shape's button shares: a transparent hit box, the full row tall, with the focus ring drawn on the shape inside it (not around the invisible box). */
const BUTTON = 'group/shape absolute left-0 top-0 block touch-pan-y select-none border-0 bg-transparent p-0 text-left outline-none aria-disabled:cursor-default'

/** The ring of a focused shape: a 2 px gap in the surface colour, then a 2 px ring (dataviz: a surface gap, not a stroke around the mark). */
const FOCUS_RING = 'group-focus-visible/shape:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ring)]'
/** Selection is a thin accent outline and the grips; focus is the ring above. They never look alike (APG: selection and focus look different). */
const SELECTED_RING = 'group-data-[selected=true]/shape:ring-1 group-data-[selected=true]/shape:ring-primary'

function Grip({ part, left, height, label }: { part: 'resize-start' | 'resize-end' | 'add-start'; left: number; height: number; label: string }) {
  return (
    <span
      aria-hidden="true"
      data-gantt-handle={part}
      data-gantt-part={part}
      title={label}
      className="absolute top-0 flex cursor-ew-resize items-center justify-center group-aria-disabled/shape:hidden"
      style={{ left, width: GRIP_ZONE, height }}
    >
      <span className="h-[26px] w-2 rounded-[3px] border-[1.5px] border-primary bg-card opacity-0 group-hover/shape:opacity-100 group-focus-visible/shape:opacity-100 group-data-[selected=true]/shape:opacity-100" />
    </span>
  )
}

function Floating({ text, left, top }: { text: string; left: number; top: number }) {
  return (
    <span aria-hidden="true" data-gantt-floating className="absolute z-20 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-0.5 text-xs text-popover-foreground shadow-md" style={{ left, top }}>
      {text}
    </span>
  )
}

/** The one button of a shape. Its identity does not depend on how the shape is drawn, so it survives a diamond becoming a bar. */
function ShapeButton({
  props,
  kind,
  hit,
  children,
}: {
  props: ShapeProps
  kind: 'bar' | 'deadline' | 'milestone' | 'event'
  hit: Rect
  children: ReactNode
}) {
  const { item, rowHeight, name, describedBy, tabIndex, blockedReason, selected, saving, handlers } = props
  const draggable = kind !== 'milestone' && kind !== 'event'
  return (
    <button
      type="button"
      data-gantt-cell="shape"
      data-gantt-bar={kind === 'bar' ? item.key : undefined}
      data-gantt-deadline={kind === 'deadline' ? item.key : undefined}
      data-gantt-milestone={kind === 'milestone' ? item.key : undefined}
      data-gantt-event={kind === 'event' ? item.key : undefined}
      data-selected={selected}
      aria-label={name}
      aria-describedby={describedBy}
      aria-disabled={blockedReason !== null ? true : undefined}
      aria-busy={saving || undefined}
      title={name}
      tabIndex={tabIndex}
      className={cn(BUTTON, kind === 'milestone' || kind === 'event' ? 'cursor-pointer' : blockedReason === null ? 'cursor-grab' : 'cursor-default')}
      style={{ width: hit.width, height: rowHeight, transform: `translateX(${hit.x}px)` }}
      onClick={(event) => handlers.onClick?.(event, item)}
      onKeyDown={(event) => handlers.onKeyDown?.(event, item)}
      onFocus={() => handlers.onFocus?.(item)}
      {...(draggable ? handlers.dragFor?.(item) : undefined)}
    >
      {children}
    </button>
  )
}

function BarContent({ props, geometry }: { props: ShapeProps; geometry: BarGeometry }) {
  const { item, today, rowHeight, blockedReason, showLock, saving, floating } = props
  const task = taskOf(item.row)
  const kind = statusKind(task?.status)
  const { rect, hit } = geometry
  const wide = rect.width >= ICON_MIN_BAR_WIDTH
  const label = lateLabel(item, today)
  const labelInside = label !== null && rect.width >= LABEL_MIN_BAR_WIDTH
  const innerLeft = rect.x - hit.x
  const innerTop = rect.y - item.y

  return (
    <>
      <span
        aria-hidden="true"
        data-gantt-part="move"
        className={cn('absolute rounded-[4px]', barPaint(kind, item.overdue), saving && 'opacity-70', FOCUS_RING, SELECTED_RING)}
        style={{ left: innerLeft, top: innerTop, width: rect.width, height: rect.height }}
      >
        {wide && item.completed && <Check className="absolute left-1 top-[3px] size-3 text-foreground" strokeWidth={2} aria-hidden="true" />}
        {labelInside && <span className="absolute left-2 top-0 whitespace-nowrap text-xs font-medium leading-4 text-destructive">{label}</span>}
        {wide && (item.row.kind === 'ticket' || showLock) && (
          <span className="absolute right-1 top-[1px] flex items-center gap-1 text-muted-foreground">
            {item.row.kind === 'ticket' && <Ticket className="size-3" strokeWidth={1.5} aria-hidden="true" />}
            {showLock && <Lock className="size-3" strokeWidth={1.5} aria-hidden="true" />}
          </span>
        )}
      </span>
      {label !== null && !labelInside && !floating && (
        <span aria-hidden="true" className="absolute whitespace-nowrap text-xs font-medium leading-5 text-destructive" style={{ left: innerLeft + rect.width + 6, top: innerTop }}>
          {label}
        </span>
      )}
      {blockedReason === null && geometry.handles.start && <Grip part="resize-start" left={innerLeft - GRIP_ZONE / 2} height={rowHeight} label="Drag to change the start" />}
      {blockedReason === null && geometry.handles.end && <Grip part="resize-end" left={innerLeft + rect.width - GRIP_ZONE / 2} height={rowHeight} label="Drag to change the end" />}
      {floating && <Floating text={floating} left={innerLeft + rect.width + 8} top={innerTop} />}
    </>
  )
}

function DeadlineContent({ props, geometry }: { props: ShapeProps; geometry: DeadlineGeometry }) {
  const { item, today, rowHeight, blockedReason, saving, floating } = props
  const task = taskOf(item.row)
  const kind = statusKind(task?.status)
  const { hit } = geometry
  const label = lateLabel(item, today) ?? dueText(item, today)
  const centre = hit.width / 2

  return (
    <>
      <span
        aria-hidden="true"
        data-gantt-part="move"
        className={cn('absolute size-3 rotate-45 rounded-[2px]', diamondPaint(kind, item.overdue), saving && 'opacity-70', FOCUS_RING, SELECTED_RING)}
        style={{ left: centre - 6, top: rowHeight / 2 - 6 }}
      />
      {!floating && (
        <span
          aria-hidden="true"
          className={cn('absolute whitespace-nowrap font-mono text-xs leading-5', item.overdue ? 'font-medium text-destructive' : 'text-muted-foreground')}
          style={{ left: centre + 14, top: (rowHeight - 20) / 2 }}
        >
          {label}
        </span>
      )}
      {blockedReason === null && geometry.addStart && <Grip part="add-start" left={-GRIP_ZONE} height={rowHeight} label="Drag left to add a start date" />}
      {floating && <Floating text={floating} left={centre + 14} top={(rowHeight - 20) / 2} />}
    </>
  )
}

function MilestoneContent({ props, geometry }: { props: ShapeProps; geometry: MilestoneGeometry }) {
  const { item, rowHeight } = props
  const centre = geometry.hit.width / 2
  return (
    <>
      <span aria-hidden="true" className={cn('absolute flex size-5 items-center justify-center rounded-[4px]', FOCUS_RING, SELECTED_RING)} style={{ left: centre - 10, top: (rowHeight - 20) / 2 }}>
        <Flag className="size-4 text-foreground" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="absolute whitespace-nowrap text-xs leading-5 text-foreground/80" style={{ left: centre + 14, top: (rowHeight - 20) / 2 }}>
        {item.row.title}
      </span>
    </>
  )
}

function EventContent({ props, geometry }: { props: ShapeProps; geometry: EventGeometry }) {
  const { item, rowHeight } = props
  const { rect, hit } = geometry
  const innerLeft = rect.x - hit.x
  const innerTop = rect.y - item.y
  const wide = rect.width >= ICON_MIN_BAR_WIDTH
  const locked = rect.width >= LABEL_MIN_BAR_WIDTH
  return (
    <>
      <span
        aria-hidden="true"
        data-gantt-part="event"
        className={cn('absolute rounded-[4px] border border-foreground/70 bg-card', geometry.clipsLeft && 'rounded-l-none', geometry.clipsRight && 'rounded-r-none', FOCUS_RING, SELECTED_RING)}
        style={{ left: innerLeft, top: innerTop, width: rect.width, height: rect.height }}
      >
        {wide && <CalendarDays className="absolute left-1 top-[3px] size-3 text-foreground" strokeWidth={1.5} aria-hidden="true" />}
        {locked && <Lock className="absolute right-1 top-[3px] size-3 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />}
      </span>
      {!wide && <CalendarDays className="absolute size-3.5 text-foreground" strokeWidth={1.5} aria-hidden="true" style={{ left: innerLeft + rect.width + 4, top: (rowHeight - 14) / 2 }} />}
    </>
  )
}

/** A project or a workstream: the span of its dated work as a thin dark line. It is a picture of a number the left column already says, so it is not a control. */
function Summary({ item, geometry, rowHeight }: { item: LayoutRow; geometry: SummaryGeometry; rowHeight: number }) {
  const { rect } = geometry
  return (
    <span
      aria-hidden="true"
      data-gantt-summary={item.key}
      data-basis={geometry.basis}
      className={cn('absolute left-0 h-1.5 rounded-[2px]', geometry.basis === 'work' ? 'bg-foreground/80' : 'bg-muted-foreground/40', geometry.clipsLeft && 'rounded-l-none', geometry.clipsRight && 'rounded-r-none')}
      style={{ top: (rowHeight - 6) / 2, width: rect.width, transform: `translateX(${rect.x}px)` }}
    />
  )
}

/** The one shape of a row, or nothing for a row that has no dates (a ticket without a task, a task in the tray). */
export function TimelineShape(props: ShapeProps) {
  const geometry = props.item.geometry
  switch (geometry.type) {
    case 'bar':
      return (
        <ShapeButton props={props} kind="bar" hit={geometry.hit}>
          <BarContent props={props} geometry={geometry} />
        </ShapeButton>
      )
    case 'deadline':
      return (
        <ShapeButton props={props} kind="deadline" hit={geometry.hit}>
          <DeadlineContent props={props} geometry={geometry} />
        </ShapeButton>
      )
    case 'milestone':
      return (
        <ShapeButton props={props} kind="milestone" hit={geometry.hit}>
          <MilestoneContent props={props} geometry={geometry} />
        </ShapeButton>
      )
    case 'event':
      return (
        <ShapeButton props={props} kind="event" hit={geometry.hit}>
          <EventContent props={props} geometry={geometry} />
        </ShapeButton>
      )
    case 'summary':
      return <Summary item={props.item} geometry={geometry} rowHeight={props.rowHeight} />
    default:
      return null
  }
}
