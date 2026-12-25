'use client'

/**
 * Starting an implementation makes a delivery project with one task per step. The steps come from the product and can be changed for this customer first;
 * a person who may not read the product's steps starts with them unchanged (the server uses them).
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { cleanSteps, StepsEditor, stepsProblem } from './steps-editor'
import { errorMessage, isForbidden, localToday, productLabel, shownDay } from '@/lib/customer-products/format'
import { customerProductsService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProduct, CustomerProductDetail, ImplementationStepTemplate } from '@/types/customer-products'

/** `server`: the person may not read the product's steps, so none are sent and the server uses them. */
type StepsState = { phase: 'loading' } | { phase: 'ready'; isDefault: boolean } | { phase: 'server' } | { phase: 'error'; message: string }

const DEFAULT_DAYS = '20'

/** The day `days` after `day` (YYYY-MM-DD), by the calendar alone. */
export function dayAfter(day: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match || !Number.isFinite(days)) return null
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days)).toISOString().slice(0, 10)
}

export function StartImplementationDialog({ open, onOpenChange, context, record, employees, onStarted }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: LaravelContext
  record: CustomerProduct
  employees: { id: string; name: string }[]
  onStarted: (detail: CustomerProductDetail, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        {open && <StartForm context={context} record={record} employees={employees} onStarted={onStarted} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

/** Mounted only while the dialog is open, so every opening starts fresh. */
function StartForm({ context, record, employees, onStarted, onCancel }: {
  context: LaravelContext
  record: CustomerProduct
  employees: { id: string; name: string }[]
  onStarted: (detail: CustomerProductDetail, message: string) => void
  onCancel: () => void
}) {
  const [startDate, setStartDate] = useState(() => localToday())
  const [days, setDays] = useState(DEFAULT_DAYS)
  const [ownerId, setOwnerId] = useState(record.ownerId ?? '')
  const [steps, setSteps] = useState<ImplementationStepTemplate[]>([])
  const [stepsState, setStepsState] = useState<StepsState>({ phase: 'loading' })
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const loadSteps = useCallback(() => {
    setStepsState({ phase: 'loading' })
    customerProductsService.steps(context, record.productId)
      .then((response) => {
        setSteps(response.data.steps)
        setStepsState({ phase: 'ready', isDefault: response.data.isDefault })
      })
      .catch((error: unknown) => {
        setStepsState(isForbidden(error) ? { phase: 'server' } : { phase: 'error', message: errorMessage(error, 'The steps could not be loaded.') })
      })
  }, [context, record.productId])

  useEffect(() => { queueMicrotask(loadSteps) }, [loadSteps])

  const due = dayAfter(startDate, Number(days))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const length = Number(days)
    const found = !startDate ? 'Choose a start date.'
      : !Number.isInteger(length) || length < 1 || length > 730 ? 'The duration is a whole number of days from 1 to 730.'
        : !ownerId ? 'Choose who owns this implementation.'
          // No steps sent means "use the product's", so an emptied list has to be refused here.
          : stepsState.phase !== 'ready' ? null
            : steps.length === 0 ? 'Add at least one step.' : stepsProblem(steps)
    if (found) { setProblem(found); return }

    setProblem('')
    setSaving(true)
    try {
      const response = await customerProductsService.start(context, record.id, {
        startDate,
        durationDays: length,
        ownerId,
        ...(stepsState.phase === 'ready' ? { steps: cleanSteps(steps) } : {}),
        ...(context.syear ? { syear: context.syear } : {}),
      })
      onStarted(response.data, response.message || 'Implementation started.')
    } catch (error) {
      setProblem(errorMessage(error, 'The implementation could not be started.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogHeader className="shrink-0">
        <DialogTitle>Start implementation</DialogTitle>
        <DialogDescription>
          {productLabel(record.productName)} for {record.organizationName ?? 'this organisation'}. A delivery project is made with one task for each step.
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Start date" required>{(control) => <Input {...control} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />}</Field>
          <Field label="Duration (days)" required hint={due ? `Due ${shownDay(due)}` : undefined}>
            {(control) => <Input {...control} type="number" inputMode="numeric" min={1} max={730} value={days} onChange={(event) => setDays(event.target.value)} />}
          </Field>
          <Field label="Owner" required>
            {(control) => (
              <NativeSelect {...control} value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
                <option value="">Choose a person</option>
                {record.ownerId && !employees.some((employee) => employee.id === record.ownerId) && <option value={record.ownerId}>{record.ownerName ?? `User #${record.ownerId}`}</option>}
                {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </NativeSelect>
            )}
          </Field>
        </div>

        <section aria-labelledby="start-steps-title" className="space-y-2">
          <div>
            <h3 id="start-steps-title" className="text-sm font-semibold text-foreground">Steps</h3>
            <p className="text-xs text-muted-foreground">
              {stepsState.phase === 'ready' && stepsState.isDefault ? 'This product has no steps of its own, so these are the standard ones. ' : ''}
              Changes here are for this customer only.
            </p>
          </div>
          {stepsState.phase === 'loading' && (
            <div role="status" aria-label="Loading steps" className="space-y-2">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          )}
          {stepsState.phase === 'server' && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">You do not have access to this product&rsquo;s steps. The product&rsquo;s own steps will be used.</p>}
          {stepsState.phase === 'error' && (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              <p>{stepsState.message} If you start now, the product&rsquo;s own steps are used.</p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={loadSteps}>Try again</Button>
            </div>
          )}
          {stepsState.phase === 'ready' && <StepsEditor steps={steps} onChange={setSteps} />}
        </section>
      </div>
      {/* Outside the scrolling form: below the steps it could not be seen, and the button looked as if it did nothing. */}
      {problem && <p role="alert" className="mt-3 shrink-0 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{problem}</p>}
      <DialogFooter className="shrink-0 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving || stepsState.phase === 'loading'}>{saving ? 'Starting…' : 'Start implementation'}</Button>
      </DialogFooter>
    </form>
  )
}
