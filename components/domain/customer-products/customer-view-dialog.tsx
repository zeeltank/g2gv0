'use client'

/** The product as the customer is shown it in the portal, read from the same rules the portal uses. Nothing here can be changed. */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { StepGantt } from '@/components/portal/ui/step-gantt'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { ProgressBar } from '@/components/ui/progress-bar'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { errorMessage, ITEM_STATE, PRODUCT_STATUS, progressText, shownDay } from '@/lib/customer-products/format'
import { todayDay } from '@/lib/gantt/dates'
import { buildPlan } from '@/lib/portal/timeline'
import { customerProductsService } from '@/services/crm/customer-products'
import { ApiError } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerView } from '@/types/customer-products'

type State = { phase: 'loading' } | { phase: 'ready'; view: CustomerView } | { phase: 'hidden'; message: string } | { phase: 'error'; message: string }

export function CustomerViewDialog({ open, onOpenChange, context, customerProductId }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: LaravelContext
  customerProductId: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-3xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>What the customer sees</DialogTitle>
          <DialogDescription>A preview of this product in their portal. Nothing here can be changed.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-1">{open && <Preview context={context} customerProductId={customerProductId} />}</div>
      </DialogContent>
    </Dialog>
  )
}

function Preview({ context, customerProductId }: { context: LaravelContext; customerProductId: string }) {
  const [state, setState] = useState<State>({ phase: 'loading' })

  const load = useCallback(() => {
    setState({ phase: 'loading' })
    customerProductsService.customerView(context, customerProductId)
      .then((response) => setState({ phase: 'ready', view: response.data }))
      .catch((error: unknown) => setState(
        error instanceof ApiError && error.status === 404
          ? { phase: 'hidden', message: error.message }
          : { phase: 'error', message: errorMessage(error, 'The preview could not be loaded.') },
      ))
  }, [context, customerProductId])

  useEffect(() => { queueMicrotask(load) }, [load])

  const plan = useMemo(() => (state.phase === 'ready' ? buildPlan(state.view, todayDay()) : null), [state])

  if (state.phase === 'loading') {
    return (
      <div role="status" aria-label="Loading preview" className="space-y-3">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }
  if (state.phase === 'hidden') return <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{state.message}</p>
  if (state.phase === 'error') return <ErrorState title="Preview not available" description={state.message} retry={load} />

  const { view } = state
  const dates: [string, string | null][] = [
    ['Bought on', view.purchasedOn], ['Started', view.startDate], ['Promised', view.promisedDate], ['Expected', view.targetDate], ['Went live', view.wentLiveOn],
  ]

  return (
    <div className="space-y-5 pb-1">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-foreground">{view.productName}</h3>
          <StatusBadge size="sm" variant={PRODUCT_STATUS[view.status]?.variant ?? 'inactive'}>{view.statusLabel}</StatusBadge>
        </div>
        <ProgressBar aria-hidden="true" value={view.progress.percent} size="sm" />
        <p className="text-sm text-muted-foreground">{progressText(view.progress)}</p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        {dates.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium text-foreground">{shownDay(value)}</dd>
          </div>
        ))}
        {view.nextStep && (
          <div>
            <dt className="text-xs text-muted-foreground">Next step</dt>
            <dd className="font-medium text-foreground">{view.nextStep.title}{view.nextStep.dueDate ? `, ${shownDay(view.nextStep.dueDate)}` : ''}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted-foreground">Waiting on them</dt>
          <dd className="font-medium text-foreground">{view.waitingOnYou}</dd>
        </div>
      </dl>
      {view.delayReason && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">Reason for the delay: {view.delayReason}</p>}

      {plan && (
        <section aria-labelledby="preview-timeline">
          <h3 id="preview-timeline" className="mb-2 text-sm font-semibold text-foreground">Timeline</h3>
          <StepGantt plan={plan} />
        </section>
      )}

      <section aria-labelledby="preview-steps">
        <h3 id="preview-steps" className="mb-2 text-sm font-semibold text-foreground">Steps</h3>
        {view.steps.length === 0 ? <p className="text-sm text-muted-foreground">No steps are shown to the customer.</p> : (
          <ol className="divide-y divide-border rounded-lg border border-border">
            {view.steps.map((step) => (
              <li key={step.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{step.title}</p>
                  {step.note && <p className="whitespace-pre-line text-sm text-muted-foreground">{step.note}</p>}
                  <p className="text-xs text-muted-foreground">
                    {step.doneOn ? `Done on ${shownDay(step.doneOn)}` : step.dueDate ? `Due ${shownDay(step.dueDate)}` : 'No date'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {step.needsYou && <StatusBadge size="sm" variant="warning">Needs them</StatusBadge>}
                  <StatusBadge size="sm" variant={ITEM_STATE[step.state]?.variant ?? 'inactive'}>{ITEM_STATE[step.state]?.label ?? step.state}</StatusBadge>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="preview-updates">
        <h3 id="preview-updates" className="mb-2 text-sm font-semibold text-foreground">Updates</h3>
        {view.updates.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has been published yet.</p> : (
          <ul className="space-y-3">
            {view.updates.map((update) => (
              <li key={update.id} className="rounded-lg border border-border px-3 py-2">
                <p className="text-sm font-medium text-foreground">{update.title}</p>
                <p className="text-xs text-muted-foreground">{shownDay(update.date)}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-foreground">{update.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
