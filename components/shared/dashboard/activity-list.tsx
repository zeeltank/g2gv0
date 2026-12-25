import * as React from 'react'
import { cn } from '@/lib/utils'
import { RowShell } from './row-shell'

export interface ActivityRow {
  id: string | number
  /** Who did it. */
  actor: string
  /** What they did. */
  action: string
  /** When, already worded ("2 hours ago"). */
  time: string
  /** Opens what the row is about. When it is given the whole row is one button; without it the row is plain text, as it always was. */
  onSelect?: () => void
  /** A mark before the first line (a small icon with a visually hidden word), for a row whose meaning a colour alone would carry. */
  meta?: React.ReactNode
  /** The full date and time, said on hover over `time` ("21 Dec 2026, 10:30 am"). */
  timeTitle?: string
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

  // A list whose rows open something sits inside the card's padding, like ActionList: the hover fill reaches the card's inner edge.
  const interactive = rows.some((row) => row.onSelect)

  return (
    <ul aria-label={ariaLabel} className={cn('flex flex-col', interactive ? '-mx-3 gap-1' : 'gap-3', className)}>
      {rows.map((row) => {
        // A row that opens something or carries a mark may run to two lines (a sentence is not a name); a plain row stays on one.
        const wraps = Boolean(row.onSelect || row.meta)
        const lines = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className={cn('min-w-0 text-sm text-foreground', wraps ? 'line-clamp-2' : 'truncate')}>{row.meta}{row.actor}</span>
              <span title={row.timeTitle} className="shrink-0 text-xs text-muted-foreground">{row.time}</span>
            </span>
            <span title={row.action} className="line-clamp-2 text-xs text-muted-foreground">{row.action}</span>
          </>
        )

        return (
          <li key={row.id} className={row.onSelect ? undefined : 'flex flex-col gap-0.5'}>
            {row.onSelect ? (
              <RowShell onSelect={row.onSelect} className="flex flex-col gap-0.5">{lines}</RowShell>
            ) : (
              lines
            )}
          </li>
        )
      })}
    </ul>
  )
}
