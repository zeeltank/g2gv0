'use client'

/**
 * The small marks the Support Projects screens repeat: a task's state, a person, a progress track, a late count, a project's status.
 *
 * State is an icon AND a word, never a colour alone (WCAG 1.4.1), and the colours that do appear are readable as text on both themes (look.ts). Red belongs to late and to nothing else on a task.
 * Icons are lucide at 16 px with a 1.5 stroke, and are hidden from a screen reader because the word beside them says the same thing.
 */

import { CircleAlert, CircleCheck, CircleDashed, CirclePause, Contrast, TriangleAlert } from 'lucide-react'
import { StatusBadge } from '@/components/ui/status-badge'
import { projectStatusVariant } from '@/components/domain/task/workstream-health'
import type { ProjectStatus } from '@/types/task-management'
import { cn } from '@/lib/utils'
import { INK_DONE, INK_LATE } from './look'
import { initials, projectStatusWord, TASK_MARK_WORD, type TaskMark } from './words'

const ICONS = { done: CircleCheck, progress: Contrast, hold: CirclePause, pending: CircleDashed, late: CircleAlert } as const

const ICON_INK: Readonly<Record<TaskMark, string>> = {
  done: INK_DONE,
  progress: 'text-primary',
  hold: 'text-muted-foreground',
  pending: 'text-muted-foreground',
  late: INK_LATE,
}

/** The icon of a task's state on its own, for a row that has the word elsewhere. */
export function TaskMarkIcon({ mark, className }: { mark: TaskMark; className?: string }) {
  const Icon = ICONS[mark]
  return <Icon className={cn('size-4 shrink-0', ICON_INK[mark], className)} strokeWidth={1.5} aria-hidden="true" />
}

/** A task's state: the icon and the word ("Late 3d" when the caller gives the days). */
export function TaskStatusMark({ mark, lateDays }: { mark: TaskMark; lateDays?: number | null }) {
  const word = mark === 'late' && lateDays ? `Late ${lateDays}d` : TASK_MARK_WORD[mark]
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-foreground">
      <TaskMarkIcon mark={mark} />
      <span className={cn(mark === 'late' && cn('font-medium', INK_LATE))}>{word}</span>
    </span>
  )
}

/** A person: the two initials in a small round mark, then the name. `muted` is for a person who is only context (a manager in a list). */
export function Person({ name, empty = 'No one yet', muted = false }: { name: string | null | undefined; empty?: string; muted?: boolean }) {
  if (!name || name.trim() === '') return <span className="text-sm text-muted-foreground">{empty}</span>
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="inline-grid size-6 shrink-0 place-items-center rounded-full border border-border bg-muted text-[10px] font-medium text-muted-foreground">{initials(name)}</span>
      <span className={cn('truncate text-sm', muted ? 'text-muted-foreground' : 'text-foreground')}>{name}</span>
    </span>
  )
}

/** How far along: a thin neutral track. Decorative (the words beside it carry the number), and not animated: a width that tweens is a layout animation. */
export function ProgressTrack({ percent, className }: { percent: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('block h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted', className)}>
      <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </span>
  )
}

/** The late count of a row: a red alert and the number when something is late, a plain muted zero when nothing is. */
export function LateCount({ count }: { count: number }) {
  if (count <= 0) return <span className="text-sm tabular-nums text-muted-foreground">0</span>
  return (
    <span className={cn('inline-flex items-center gap-1 text-sm font-medium tabular-nums', INK_LATE)}>
      <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {count}
      <span className="sr-only"> late</span>
    </span>
  )
}

/** A project's status as the product's own chip (`projectStatusVariant` is the mapping the Projects screen uses). */
export function ProjectStatusChip({ status }: { status: string }) {
  return <StatusBadge status={status} variant={projectStatusVariant(status as ProjectStatus)}>{projectStatusWord(status)}</StatusBadge>
}
