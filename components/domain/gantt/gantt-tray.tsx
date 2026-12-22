'use client'

import { useRef, useState } from 'react'
import { GripVertical, Lock } from 'lucide-react'
import type { Day } from '@/lib/gantt/dates'
import type { UnscheduledItem } from '@/lib/gantt/layout'
import { cn } from '@/lib/utils'
import type { AbortReason, Point } from './drag'
import { usePointerDrag } from './use-pointer-drag'

/**
 * THE UNSCHEDULED TRAY (CONTRACT D8; the approved mock-up): the tasks that have no due date, as chips under the chart. A chip is dragged onto a day and sets the due date, and only the due
 * date (DT-24: no start, no default duration is invented, SP-13/14). The old read-only chart hid 19 undated deliverables behind four identical bars; here they are said, counted and reachable.
 *
 * TWO WAYS, BECAUSE DRAGGING IS NOT ALWAYS POSSIBLE (WCAG 2.5.7): each chip has a Schedule button, a real button with the task's name, that opens the same dates popover a bar opens; a plain
 * click on the chip's body does the same. The drag is real pointer events (use-pointer-drag.ts): a ghost of the chip follows the pointer (moved with `transform`, no re-render per pixel), the
 * column under it is drawn on the chart, and a drop anywhere but on the timeline changes nothing and says so. `touch-action: none` is on the chip because a finger that begins on it means "drag".
 */

export interface TrayProps {
  id: string
  open: boolean
  items: readonly UnscheduledItem[]
  /** Why a chip cannot be dragged (read-only, not the viewer's task), or null. */
  blockedReasonFor: (item: UnscheduledItem) => string | null
  /** The day under a point of the screen, or null when the point is not over the timeline. */
  dayAtPoint: (x: number, y: number) => Day | null
  /** The day a chip is over, or null; the chart draws that column. */
  onOver: (day: Day | null) => void
  /** A chip was let go: on a day, or (null) on nothing. */
  onDrop: (taskId: string, day: Day | null) => void
  /** A drag ended some other way (Escape, a second finger, the window losing focus). */
  onAborted: (reason: AbortReason) => void
  /** Open the dates popover for a task from the tray; `button` is what it hangs from. */
  onSchedule: (taskId: string, button: HTMLElement | null) => void
  /** Added to the tray's own classes (a host that gives the chart all the height caps the tray's). */
  className?: string
}

interface ChipContext {
  taskId: string
  title: string
}

function pathText(item: UnscheduledItem): string {
  return item.path.length > 0 ? `${item.title}, in ${item.path.join(', ')}` : item.title
}

export function GanttTray({ id, open, items, blockedReasonFor, dayAtPoint, onOver, onDrop, onAborted, onSchedule, className }: TrayProps) {
  const [ghost, setGhost] = useState<ChipContext | null>(null)
  const ghostElement = useRef<HTMLDivElement | null>(null)
  const last = useRef<Point>({ x: 0, y: 0 })
  const over = useRef<Day | null>(null)
  const buttons = useRef(new Map<string, HTMLElement>())

  const follow = (at: Point) => {
    last.current = at
    if (ghostElement.current) ghostElement.current.style.transform = `translate(${at.x + 12}px, ${at.y + 12}px)`
    const day = dayAtPoint(at.x, at.y)
    if (day !== over.current) {
      over.current = day
      onOver(day)
    }
  }
  const clear = () => {
    over.current = null
    setGhost(null)
    onOver(null)
  }

  const { dragProps } = usePointerDrag<ChipContext>({
    onStarted: (context, _deltaX, at) => {
      setGhost(context)
      follow(at)
    },
    onMoved: (_context, _deltaX, at) => follow(at),
    onCommitted: (context, _deltaX, at) => {
      const day = dayAtPoint(at.x, at.y)
      clear()
      onDrop(context.taskId, day)
    },
    onClicked: (context) => onSchedule(context.taskId, buttons.current.get(context.taskId) ?? null),
    onAborted: (_context, reason, wasDragging) => {
      clear()
      if (wasDragging) onAborted(reason)
    },
  })

  if (items.length === 0) return null
  return (
    <section id={id} hidden={!open} aria-label="Unscheduled tasks" data-gantt-tray className={cn('rounded-lg border border-dashed border-border bg-card p-3', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          Unscheduled
          <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-foreground px-1 text-[11px] font-medium tabular-nums text-background">{items.length}</span>
        </p>
        <ul className="flex min-w-0 flex-1 flex-wrap gap-2">
          {items.map((item) => {
            const blocked = blockedReasonFor(item)
            return (
              <li key={item.key} data-gantt-chip={item.taskId} className="flex min-h-7 max-w-full items-center rounded-md border border-input bg-card text-sm">
                <span
                  title={blocked ?? pathText(item)}
                  className={cn('flex min-w-0 select-none items-center gap-1.5 py-0.5 pl-1.5 pr-2', blocked === null ? 'cursor-grab touch-none' : 'cursor-default')}
                  {...(blocked === null ? dragProps(() => ({ taskId: item.taskId, title: item.title })) : {})}
                >
                  {blocked === null ? <GripVertical className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" /> : <Lock className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />}
                  <span className="min-w-0 truncate">{item.title}</span>
                </span>
                <button
                  type="button"
                  ref={(element) => {
                    if (element) buttons.current.set(item.taskId, element)
                    else buttons.current.delete(item.taskId)
                  }}
                  aria-label={`Schedule ${item.title}`}
                  data-gantt-schedule={item.taskId}
                  className="h-7 shrink-0 rounded-r-md border-l border-input px-2 text-xs font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={(event) => onSchedule(item.taskId, event.currentTarget)}
                >
                  Schedule
                </button>
              </li>
            )
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Drag a task onto a day to set its due date</p>
      </div>
      {ghost && (
        <div
          ref={(element) => {
            ghostElement.current = element
            if (element) element.style.transform = `translate(${last.current.x + 12}px, ${last.current.y + 12}px)`
          }}
          aria-hidden="true"
          data-gantt-ghost
          className="pointer-events-none fixed left-0 top-0 z-[70] max-w-64 truncate rounded-md border border-primary bg-card px-2 py-1 text-sm shadow-md"
        >
          {ghost.title}
        </div>
      )}
    </section>
  )
}
