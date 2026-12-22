'use client'

/**
 * The small marks the customer-implementation parts of Project Management repeat: a person, a progress track and a late count.
 *
 * State is an icon AND a word, never a colour alone (WCAG 1.4.1), and the colours that do appear are readable as text on both themes (project-look.ts). Red belongs to late and to nothing else.
 * Icons are lucide at 16 px with a 1.5 stroke, and are hidden from a screen reader because the word beside them says the same thing.
 */

import { TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import { INK_LATE } from './project-look'
import { initials } from './project-words'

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
