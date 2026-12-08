'use client'

import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import { calendarOngoingTitle } from '@/lib/task/ongoing-display'
import type { WorkspaceTask } from '@/types/task-management'
import { TaskSourceChip } from './task-source-chip'

/**
 * "Ongoing responsibilities (N)": the standing duties beside the Task Calendar's grid (CONTRACT C9, C10.6).
 *
 * A responsibility has no date, so it is never a chip in a day cell and never counted as scheduled work; it is listed here instead, one row each, and a row opens the same task panel
 * every other task opens. A native <details> is the collapse: it is keyboard- and screen-reader-operable without any script, and it stays closed by default so twenty rows do not push
 * the grid out of sight. Nothing is drawn when the person has none.
 */
export function OngoingSection({ tasks, total, error, showAssignee, onOpen, className }: {
  tasks: readonly WorkspaceTask[]
  /** How many there are in all, when the list was cut short. */
  total: number
  /** A sentence when the list could not be loaded; shown small, because the calendar itself still works. */
  error: string
  /** In a shared view the rows belong to different people. */
  showAssignee: boolean
  onOpen: (taskId: string) => void
  className?: string
}) {
  if (error) return <p role="status" className={cn('rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground', className)}>{error}</p>
  if (tasks.length === 0) return null

  return (
    <details className={cn('rounded-lg border bg-muted/20', className)}>
      <summary className="cursor-pointer select-none rounded-lg px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {calendarOngoingTitle(tasks.length, total)}
      </summary>
      <ul className="max-h-72 divide-y overflow-y-auto border-t">
        {tasks.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="flex min-w-0 flex-col items-start gap-1">
              <button
                type="button"
                data-task-open={task.id}
                onClick={() => onOpen(task.id)}
                className="max-w-full truncate rounded-sm text-left font-medium text-foreground outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {task.title}
              </button>
              <TaskSourceChip source={task.source} />
            </span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
              {showAssignee && task.assignee && <span>{task.assignee}</span>}
              <StatusBadge status={task.status} label={task.status_label || undefined} size="sm" />
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}
