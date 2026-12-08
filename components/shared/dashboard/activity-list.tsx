import * as React from 'react'
import { cn } from '@/lib/utils'

export interface ActivityRow {
  id: string | number
  /** Who did it. */
  actor: string
  /** What they did. */
  action: string
  /** When, already worded ("2 hours ago"). */
  time: string
}

export interface ActivityListProps {
  rows: ActivityRow[]
  emptyText: string
  ariaLabel: string
  className?: string
}

/** The latest things that happened: who, what and when, one line each. No avatars, no decoration. */
export function ActivityList({ rows, emptyText, ariaLabel, className }: ActivityListProps) {
  if (rows.length === 0) return <p className={cn('text-sm text-muted-foreground', className)}>{emptyText}</p>

  return (
    <ul aria-label={ariaLabel} className={cn('flex flex-col gap-3', className)}>
      {rows.map((row) => (
        <li key={row.id} className="flex flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm text-foreground">{row.actor}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{row.time}</span>
          </span>
          <span title={row.action} className="line-clamp-2 text-xs text-muted-foreground">{row.action}</span>
        </li>
      ))}
    </ul>
  )
}
