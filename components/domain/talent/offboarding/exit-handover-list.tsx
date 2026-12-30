'use client'

/**
 * Talent Management -> Offboarding -> an exit case: what is still waiting on the person.
 *
 * Four rows, each with its real total and the first few things in it: open tasks, the people who report to them, the interviews they sit on, and the approvals waiting on them. Tasks and
 * the people who report to them can be handed to somebody else from here ("Hand over", which asks who and then asks one question before anything moves); the other two are changed where they live,
 * and the row says where. A row with nothing in it says so quietly, and when every row is empty one calm sentence says nothing is waiting.
 *
 * After a hand over the result is shown above the list (a refused task is named, with the server's reason) and the list is read again. The list has its own four states: loading, nothing
 * waiting, failed (the server's own sentence and "Try again"), and no permission (one plain sentence).
 */

import * as React from 'react'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import {
  NOTHING_WAITING,
  NOTHING_WAITING_AT_ALL,
  NO_PERMISSION_HANDOVER,
  failureLine,
  failureView,
  handoverView,
  type FailureView,
  type HandOverOutcome,
  type RowView,
} from '@/lib/talent/exit-access'
import { exitAccessService, type ExitAccessService, type ExitHandover } from '@/services/talent/exit-access'
import { ExitHandoverDialog } from './exit-handover-dialog'

type Loaded = { caseId: string; phase: 'ready'; data: ExitHandover } | { caseId: string; phase: 'failed'; failure: FailureView }

/** How many refused items are named under the result; the rest are counted. */
const FAILURES_SHOWN = 10

export interface ExitHandoverListProps {
  context: LaravelContext
  /** The exit case this is about (the id the offboarding endpoints take). */
  caseId: string | number
  /** Another service, for a test. */
  service?: ExitAccessService
  /** Changes when something beside this list changed (the card closed work access), so the list reads itself again. */
  reloadKey?: number
  /** Called after a hand over went through. */
  onHandedOver?: () => void
}

function Row({ row, onHandOver }: { row: RowView; onHandOver: (row: RowView, event: React.MouseEvent<HTMLButtonElement>) => void }) {
  const headingId = React.useId()

  return (
    <li aria-labelledby={headingId} className={cn('flex min-w-0 flex-col gap-3 rounded-lg border border-border p-4', row.quiet ? 'bg-muted/10' : 'bg-card')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h5 id={headingId} className={cn('text-sm font-semibold', row.quiet ? 'text-muted-foreground' : 'text-foreground')}>
          {row.title}
        </h5>
        {row.quiet ? <p className="text-xs text-muted-foreground">{NOTHING_WAITING}</p> : <span className="text-sm font-semibold tabular-nums text-foreground">{row.count}</span>}
      </div>

      {row.items.length > 0 && (
        <ul className="flex flex-col divide-y divide-border/60">
          {row.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 first:pt-0 last:pb-0">
              <span className="min-w-0 break-words text-sm text-foreground">{item.title}</span>
              {item.detail && <span className="text-xs text-muted-foreground">{item.detail}</span>}
            </li>
          ))}
          {row.more && <li className="pt-1.5 text-xs text-muted-foreground">{row.more}</li>}
        </ul>
      )}

      {row.note && <p className="break-words text-sm text-muted-foreground">{row.note}</p>}

      {row.canHandOver && (
        <Button type="button" variant="outline" className="h-11 w-full sm:w-auto sm:self-start" aria-label={`Hand over ${row.title.toLowerCase()}`} onClick={(event) => onHandOver(row, event)}>
          Hand over
        </Button>
      )}
    </li>
  )
}

export function ExitHandoverList({ context, caseId, service = exitAccessService, reloadKey = 0, onHandedOver }: ExitHandoverListProps) {
  const key = String(caseId)
  const headingId = React.useId()
  const focus = useReturnFocus()

  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [handing, setHanding] = React.useState<RowView | null>(null)
  const [result, setResult] = React.useState<{ outcome: HandOverOutcome; noun: string } | null>(null)

  React.useEffect(() => {
    let alive = true

    service.getExitHandover(context, key).then(
      (response) => {
        if (alive) setLoaded({ caseId: key, phase: 'ready', data: response.data })
      },
      (error: unknown) => {
        if (alive) setLoaded({ caseId: key, phase: 'failed', failure: failureView(error, 'What is waiting on this person could not be loaded.') })
      },
    )

    return () => {
      alive = false
    }
  }, [service, context, key, attempt, reloadKey])

  // What is on screen is the answer for THIS case; for any other it is still loading. A re-read keeps the old list on screen until the new one arrives.
  const current = loaded !== null && loaded.caseId === key ? loaded : null

  const retry = () => {
    setLoaded(null)
    setAttempt((count) => count + 1)
  }

  const open = (row: RowView, event: React.MouseEvent<HTMLButtonElement>) => {
    focus.remember(event.currentTarget)
    setResult(null)
    setHanding(row)
  }

  const handedOver = (outcome: HandOverOutcome, row: RowView) => {
    setResult({ outcome, noun: row.key === 'reports' ? 'Person' : 'Task' })
    setHanding(null)
    setAttempt((count) => count + 1)
    onHandedOver?.()
  }

  const view = current?.phase === 'ready' ? handoverView(current.data) : null
  const leaving = current?.phase === 'ready' ? current.data.person ?? null : null

  let body: React.ReactNode

  if (current === null) {
    body = (
      <div role="status" aria-busy="true" aria-label="Loading what is waiting" className="flex flex-col gap-3">
        <Skeleton className="h-20 w-full motion-reduce:animate-none" />
        <Skeleton className="h-20 w-full motion-reduce:animate-none" />
      </div>
    )
  } else if (current.phase === 'failed') {
    body =
      current.failure.kind === 'permission' ? (
        <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{NO_PERMISSION_HANDOVER}</span>
        </p>
      ) : (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="break-words text-sm text-foreground">{current.failure.sentence}</p>
          <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" onClick={retry}>
            Try again
          </Button>
        </div>
      )
  } else if (view && view.nothingWaiting) {
    body = <p className="text-sm text-muted-foreground">{NOTHING_WAITING_AT_ALL}</p>
  } else if (view) {
    body = (
      <ul className="flex flex-col gap-3">
        {view.rows.map((row) => (
          <Row key={row.key} row={row} onHandOver={open} />
        ))}
      </ul>
    )
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h4 id={headingId} className="text-sm font-bold text-foreground">
        Waiting on this person
      </h4>

      {result && (
        <div role="status" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <p className="break-words text-sm font-medium text-foreground">{result.outcome.sentence}</p>
          {result.outcome.failed.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {result.outcome.failed.slice(0, FAILURES_SHOWN).map((failure) => (
                <li key={failure.id} className="break-words">
                  {failureLine(failure, result.noun)}
                </li>
              ))}
              {result.outcome.failed.length > FAILURES_SHOWN && <li>{`and ${result.outcome.failed.length - FAILURES_SHOWN} more`}</li>}
            </ul>
          )}
        </div>
      )}

      {body}

      {handing && (
        <ExitHandoverDialog
          row={handing}
          from={{ id: leaving ? String(leaving.id) : null, name: leaving?.name?.trim() || 'this person' }}
          context={context}
          service={service}
          onClose={() => setHanding(null)}
          onDone={handedOver}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
    </section>
  )
}
