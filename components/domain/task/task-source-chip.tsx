'use client'

import Link from 'next/link'
import { cn } from '@/lib/utils'
import { sourceChip } from '@/lib/task/task-source'

/**
 * "From support ticket - Open": where a task came from, and a way to the record.
 *
 * Renders nothing for a task with no `source`. `source` is data from the server, so everything it can put on the page goes through `sourceChip`: a link only when the address is a path on
 * this site, plain text otherwise. `linked={false}` is for a place that is itself a button (a board card), where a link inside would be invalid and a second click target.
 */
export function TaskSourceChip({ source, linked = true, className }: { source: unknown; linked?: boolean; className?: string }) {
  const chip = sourceChip(source)
  if (!chip) return null
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground', className)}>
      <span className="truncate">{chip.text}</span>
      {linked && chip.href && (
        <>
          <span aria-hidden="true">-</span>
          <Link
            href={chip.href}
            aria-label={chip.ariaLabel}
            // The row it sits in opens the task on click; this goes to the record instead.
            onClick={(event) => event.stopPropagation()}
            className="shrink-0 rounded-sm font-medium text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))] underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
          >
            {chip.linkText}
          </Link>
        </>
      )}
    </span>
  )
}
