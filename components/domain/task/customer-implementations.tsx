'use client'

/**
 * "Customer implementations": the projects that are part of this one, one for each customer, on this project's own page.
 *
 * One quiet line says how many are active and how many are late ("3 active, 1 late"); the list under it (opened with one press) names each with its customer, who runs it, how far along it is,
 * when it is due and what is late. The project's own percentage is NOT changed by them: they are shown beside it. Each opens in this same screen. A person who may start one also sees the button
 * that starts one with this project already chosen as the project it is part of.
 *
 * It costs nothing on a project that has none (nothing is drawn: a project with none starts one from the actions menu in its header) and it never breaks the page it sits on: a server that does
 * not know the route (a front end ahead of its back end) answers 404 and the section is simply absent; any other failure is one muted line with Retry.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Building2, ChevronRight, Plus, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { isMissingRoute, projectLinksService } from '@/services/task/project-links'
import type { ImplementationsData, SupportProjectListItem } from '@/types/project-links'
import { cn } from '@/lib/utils'
import { isPlainClick, projectHref } from './project-link'
import { CONTROL_TOUCH, INK_LATE } from './project-look'
import { LateCount, Person, ProgressTrack } from './project-marks'
import { dayText, explain, progressPercent, progressText } from './project-words'

type Phase = 'loading' | 'ready' | 'absent' | 'error'

/** "3 active, 1 late": what the line says, with nothing about a count that is zero. */
export function implementationsSummary(summary: ImplementationsData['summary']): { active: string; late: string | null } {
  return {
    active: `${summary.active} active`,
    late: summary.late > 0 ? `${summary.late} late` : null,
  }
}

/** One line of the list, written the way it is shown. */
export function implementationRow(item: SupportProjectListItem) {
  return {
    id: String(item.id),
    name: item.name,
    customer: item.customer?.name ?? null,
    manager: item.manager?.name ?? null,
    progress: progressText(item.progress),
    percent: progressPercent(item.progress),
    due: dayText(item.due ?? item.due_date),
    late: Math.max(0, item.counts?.overdue ?? 0),
  }
}

export function CustomerImplementations({ projectId, canStart, onStart, onOpenProject }: {
  projectId: string
  /** The person may start one under this project (the project is not itself a customer implementation, is not archived, and they may edit it). */
  canStart: boolean
  /** Opens the project form with this project already chosen as the one the new work is part of. */
  onStart: () => void
  /** Opens another project in this same screen on a plain click; any other click (a new tab, a copied link) goes to the project's address. */
  onOpenProject?: (id: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [phase, setPhase] = useState<Phase>('loading')
  const [data, setData] = useState<ImplementationsData | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setPhase('absent'); return }
      projectLinksService.getImplementations(context, projectId)
        .then((response) => { if (active) { setData(response.data); setPhase('ready') } })
        .catch((reason: unknown) => {
          if (!active) return
          if (isMissingRoute(reason)) { setPhase('absent'); return }
          setError(explain(reason, 'The customer implementations could not be loaded.'))
          setPhase('error')
        })
    })
    return () => { active = false }
  }, [context, projectId, attempt])

  if (phase === 'loading' || phase === 'absent') return null

  if (phase === 'error') {
    return (
      <div role="alert" className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
        <span>{error}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => { setPhase('loading'); setAttempt((value) => value + 1) }}>Retry</Button>
      </div>
    )
  }

  const summary = data?.summary ?? { total: 0, active: 0, late: 0 }
  const list = data?.implementations ?? []
  if (summary.total === 0) return null

  const words = implementationsSummary(summary)
  const listId = `implementations-${projectId}`

  return (
    <section aria-label="Customer implementations" className="shrink-0 rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
        <h2 className="text-sm font-medium text-foreground">Customer implementations</h2>
        <span className="inline-flex flex-wrap items-center gap-x-3 text-sm tabular-nums text-muted-foreground">
          <span>{words.active}</span>
          {words.late && (
            <span className={cn('inline-flex items-center gap-1 font-medium', INK_LATE)}>
              <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              {words.late}
            </span>
          )}
        </span>
        <span className="grow" />
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((value) => !value)}>
          <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-90')} strokeWidth={1.5} aria-hidden="true" />
          {open ? 'Hide' : 'Show'}
        </Button>
        {canStart && (
          <Button type="button" variant="outline" size="sm" className={CONTROL_TOUCH} onClick={onStart}>
            <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
            New customer implementation
          </Button>
        )}
      </div>

      {open && (
        <ul id={listId} className="max-h-60 divide-y divide-border overflow-y-auto overscroll-contain border-t border-border">
          {list.map((item) => {
            const row = implementationRow(item)
            const nameClass = 'rounded-sm text-left text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
            return (
              <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto_auto]">
                <div className="min-w-0">
                  <Link
                    href={projectHref(row.id)}
                    className={nameClass}
                    onClick={onOpenProject ? (event) => { if (isPlainClick(event)) { event.preventDefault(); onOpenProject(row.id) } } : undefined}
                  >
                    {row.name}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Building2 className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    <span className="truncate">{row.customer ?? '—'}</span>
                  </p>
                </div>
                <div className="hidden min-w-0 sm:block"><Person name={row.manager} empty="—" muted /></div>
                <span className="inline-flex items-center gap-2 text-sm tabular-nums text-muted-foreground">
                  {item.progress.total > 0 && <ProgressTrack percent={row.percent} className="w-16" />}
                  {row.progress}
                </span>
                <span className="hidden text-sm tabular-nums text-foreground sm:inline">{row.due}</span>
                <span className="hidden text-right sm:inline"><LateCount count={row.late} /></span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
