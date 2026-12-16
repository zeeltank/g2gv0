'use client'

import { useId } from 'react'
import Link from 'next/link'

import { Button } from '@/components/ui/button'
import { dueState } from '@/lib/process/format'
import type { QueueItem } from '@/lib/process/types'
import { cn } from '@/lib/utils'
import { TEXT_DANGER } from '../tone'

/**
 * "Waiting for my role": steps that belong to a role the person holds and that nobody has taken yet. A step given to a role raises no task until one person takes it, so this
 * is the only place it can be found; it is drawn only when there is something in it.
 */
export function WaitingList({ items, onClaim, busyKey, error, runHref, now = new Date() }: { items: QueueItem[]; onClaim: (item: QueueItem) => void; busyKey: string | null; error: string | null; runHref: (runId: number) => string; now?: Date }) {
  const headingId = useId()
  if (items.length === 0) return null

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 id={headingId} className="text-sm font-medium text-foreground">
          Waiting for my role
        </h2>
        <span className="text-xs tabular-nums text-muted-foreground">{items.length}</span>
      </header>
      {error ? (
        <p role="alert" className="border-b border-border px-4 py-2 text-sm text-foreground">
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-border">
        {items.map((item) => {
          const key = `${item.run_id}:${item.node_key}`
          const due = dueState(item.due_at, now)

          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <Link href={runHref(item.run_id)} title={item.step_title} className="block truncate rounded-sm text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {item.step_title}
                </Link>
                <p className="truncate text-xs text-muted-foreground">{[item.process_name, item.subject_label ?? item.run_name, item.role_label ? `For ${item.role_label}` : null].filter(Boolean).join(' · ')}</p>
              </div>
              {due ? <span className={cn('text-xs tabular-nums', due.overdue ? `font-medium ${TEXT_DANGER}` : 'text-muted-foreground')}>{due.text}</span> : null}
              <Button type="button" size="sm" variant="outline" disabled={busyKey === key} onClick={() => onClaim(item)} aria-label={`Take this step: ${item.step_title}`}>
                {busyKey === key ? 'Taking…' : 'Take this step'}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
