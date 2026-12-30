'use client'

/**
 * Talent Management -> Offboarding -> an exit case: the DRAFT final dues.
 *
 * What the organisation would owe the person and what the person would owe it, line by line, as the server worked it out from the exit case and the rules of "Leaving the company": each line says
 * what it comes to and how, a line that cannot be worked out yet says "Needs HR input" and what HR has to provide, and a person who owes the organisation reads as "taken off". The total is shown
 * ONLY once no line is open (until then the server's reason is shown, and quietly what the other lines come to so far), and what the draft leaves out is ALWAYS listed under the lines.
 *
 * It is read only. There is no way to save, send, post or export anything here: the draft is for HR to check, and the label that says so comes first. Its four states: loading, nothing to show
 * (the server will not work it out: a withdrawn exit says so in its own sentence), failed (the server's own sentence and "Try again"), and no permission (one plain sentence).
 */

import * as React from 'react'
import { ClipboardList, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { LaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { NOT_INCLUDED_TITLE, NO_LINES, duesFailure, duesView, type DuesFailure, type LineView } from '@/lib/talent/final-dues'
import { exitAccessService, type ExitAccessService, type FinalDues } from '@/services/talent/exit-access'

type Loaded = { caseId: string; phase: 'ready'; data: FinalDues } | { caseId: string; phase: 'failed'; failure: DuesFailure }

function Line({ line }: { line: LineView }) {
  return (
    <li className="flex min-w-0 flex-col gap-1 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 break-words text-sm font-semibold text-foreground">{line.title}</span>
        {line.amount !== null && (
          <span className={cn('text-sm tabular-nums', line.needsInput ? 'font-medium text-muted-foreground' : 'font-semibold text-foreground')}>{line.amount}</span>
        )}
      </div>
      {line.working && <p className="break-words text-sm text-muted-foreground">{line.working}</p>}
      {line.needs.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
          {line.needs.map((need) => (
            <li key={need} className="break-words">
              {need}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export interface FinalDuesCardProps {
  context: LaravelContext
  /** The exit case this is about (the id the offboarding endpoints take). */
  caseId: string | number
  /** Another service, for a test. */
  service?: ExitAccessService
}

export function FinalDuesCard({ context, caseId, service = exitAccessService }: FinalDuesCardProps) {
  const key = String(caseId)
  const notIncludedId = React.useId()

  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    let alive = true

    service.getFinalDues(context, key).then(
      (response) => {
        if (alive) setLoaded({ caseId: key, phase: 'ready', data: response.data })
      },
      (error: unknown) => {
        if (alive) setLoaded({ caseId: key, phase: 'failed', failure: duesFailure(error) })
      },
    )

    return () => {
      alive = false
    }
  }, [service, context, key, attempt])

  // What is on screen is the answer for THIS case; for any other it is still loading.
  const current = loaded !== null && loaded.caseId === key ? loaded : null

  const retry = () => {
    setLoaded(null)
    setAttempt((count) => count + 1)
  }

  if (current === null) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading final dues" className="flex flex-col gap-3">
        <Skeleton className="h-14 w-full motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </div>
    )
  }

  if (current.phase === 'failed') {
    const { failure } = current

    if (failure.kind === 'permission') {
      return (
        <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{failure.sentence}</span>
        </p>
      )
    }

    // The server will not work it out (a withdrawn exit) or the case is not there: said in its own words, calmly. Trying again cannot change it.
    if (failure.kind === 'refused' || failure.kind === 'missing') {
      return (
        <p role="status" className="break-words text-sm text-foreground">
          {failure.sentence}
        </p>
      )
    }

    return (
      <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="break-words text-sm text-foreground">{failure.sentence}</p>
        <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" onClick={retry}>
          Try again
        </Button>
      </div>
    )
  }

  const view = duesView(current.data)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
        <ClipboardList className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="min-w-0 break-words text-base font-semibold text-foreground">{view.label}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        {view.person && <p className="break-words text-sm font-semibold text-foreground">{view.person}</p>}
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {view.facts.map((fact) => (
            <React.Fragment key={fact.term}>
              <dt className="text-muted-foreground">{fact.term}</dt>
              <dd className="font-medium text-foreground">{fact.detail}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>

      {view.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{NO_LINES}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card p-4">
          {view.lines.map((line) => (
            <Line key={line.key} line={line} />
          ))}
        </ul>
      )}

      {(view.info.length > 0 || view.quiet.length > 0) && (
        <div className="flex flex-col gap-1">
          {view.info.map((text) => (
            <p key={text} className="break-words text-xs text-muted-foreground">
              {text}
            </p>
          ))}
          {view.quiet.map((text) => (
            <p key={text} className="break-words text-xs text-muted-foreground">
              {text}
            </p>
          ))}
        </div>
      )}

      {view.total.open ? (
        <div className="flex flex-col gap-1">
          <p className="break-words text-sm font-medium text-foreground">{view.total.reason}</p>
          {view.total.soFar && <p className="text-xs text-muted-foreground">{view.total.soFar}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <span className="text-sm font-semibold text-foreground">Total</span>
          <span className="text-base font-semibold tabular-nums text-foreground">{view.total.words}</span>
        </div>
      )}

      <section aria-labelledby={notIncludedId} className="flex flex-col gap-1.5">
        <h5 id={notIncludedId} className="text-sm font-semibold text-foreground">
          {NOT_INCLUDED_TITLE}
        </h5>
        {view.notIncluded.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
            {view.notIncluded.map((item) => (
              <li key={item} className="break-words">
                {item}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
