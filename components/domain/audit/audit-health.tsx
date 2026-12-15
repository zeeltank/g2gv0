'use client'

import { useEffect, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { describeHealth } from '@/lib/audit/format'
import { auditService } from '@/services/audit'
import type { AuditHealth } from '@/services/audit'

/**
 * A single quiet line: is the log being written, how fresh is it, is anything waiting. Read from `/health`.
 *
 * It is a convenience, never a gate: if the status cannot be read the strip is simply absent, so a problem with the status call does not read as a problem with the
 * log. "Needs attention" appears only for something a person could act on (a failed write, events waiting in the spool, a failed integrity check); a quiet day is not one.
 */
export function AuditHealthStrip() {
  const [state, setState] = useState<{ health: AuditHealth | null; done: boolean }>({ health: null, done: false })

  useEffect(() => {
    let cancelled = false

    auditService
      .health()
      .then((health) => {
        if (!cancelled) setState({ health, done: true })
      })
      .catch(() => {
        if (!cancelled) setState({ health: null, done: true })
      })

    return () => {
      cancelled = true
    }
  }, [])

  if (!state.done) return <Skeleton aria-hidden="true" className="h-10 w-full" />
  if (!state.health) return null

  const summary = describeHealth(state.health)

  return (
    <section
      aria-label="Audit log status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-card px-4 py-3 text-xs text-muted-foreground"
    >
      <span className="inline-flex items-center gap-2 font-medium text-foreground">
        <span aria-hidden="true" className={cn('size-2 rounded-full', summary.tone === 'ok' ? 'bg-success' : 'bg-warning')} />
        {summary.headline}
      </span>
      {summary.facts.map((fact) => (
        <span key={fact} className="tabular-nums">
          {fact}
        </span>
      ))}
    </section>
  )
}
