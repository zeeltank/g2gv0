'use client'

/**
 * One bought product of one organisation: where setting it up stands, the plan and what the customer is shown of it, and the steps. Writing needs the right to
 * edit organisations; everything else is read.
 */

import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Eye, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { ProgressBar } from '@/components/ui/progress-bar'
import { StatusBadge } from '@/components/ui/status-badge'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect, useConfirm } from '@/components/shared/scaffolds'
import { ReadField, SectionCard } from '@/components/shared/business/shared'
import { projectHref, PROJECTS_ACCESS_LINK } from '@/components/domain/task/project-link'
import { OpenProductTicketsContext } from '@/components/domain/crm/organization-tickets-tab'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { errorMessage, isForbidden, ITEM_STATE, ITEM_STATE_OPTIONS, PRODUCT_STATUS, PRODUCT_STATUS_OPTIONS, productLabel, progressText, shownDay } from '@/lib/customer-products/format'
import { customerProductsService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProductChanges, CustomerProductDetail, CustomerProductStatus, ImplementationItem, ImplementationItemState, UnlistedTask } from '@/types/customer-products'
import { CustomerViewDialog } from './customer-view-dialog'
import { ItemDialog, type ItemDialogRequest } from './item-dialog'
import { StartImplementationDialog } from './start-implementation-dialog'
import { Chip, ListSkeleton, NoRight, Notice, type NoticeValue } from './states'

const OPPORTUNITIES_LINK = '/module/crm/sales/opportunities'

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; detail: CustomerProductDetail }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function CustomerProductPanel({ context, recordId, canEdit, employees, onChanged, onRemoved }: {
  context: LaravelContext
  recordId: string
  canEdit: boolean
  employees: { id: string; name: string }[]
  onChanged: (detail: CustomerProductDetail) => void
  onRemoved: (recordId: string) => void
}) {
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [starting, setStarting] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [itemRequest, setItemRequest] = useState<ItemDialogRequest | null>(null)
  const [unlisted, setUnlisted] = useState<UnlistedTask[]>([])
  const [busyItem, setBusyItem] = useState<string | null>(null)
  const { confirm, confirmDialog } = useConfirm()
  const { resolveAccessLink } = useSidebarNavigation()
  const openTickets = useContext(OpenProductTicketsContext)

  const load = useCallback(() => {
    setState({ phase: 'loading' })
    customerProductsService.get(context, recordId)
      .then((response) => setState({ phase: 'ready', detail: response.data }))
      .catch((error: unknown) => setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'This product could not be loaded.') }))
  }, [context, recordId])

  useEffect(() => { queueMicrotask(load) }, [load])

  const detail = state.phase === 'ready' ? state.detail : null
  // Read again when the list of steps changes: a task just put in the list is no longer outside it.
  const projectKey = detail?.projectId && canEdit ? `${detail.projectId}:${detail.items.length}` : ''

  useEffect(() => {
    if (!projectKey) return
    let current = true
    customerProductsService.unlistedTasks(context, recordId)
      .then((response) => { if (current) setUnlisted(response.data) })
      .catch(() => { if (current) setUnlisted([]) })
    return () => { current = false }
  }, [context, recordId, projectKey])

  if (state.phase === 'loading') return <ListSkeleton label="Loading the product" rows={4} />
  if (state.phase === 'forbidden') return <NoRight title="You cannot see this product" body="Your role does not include View on Organizations. Ask an administrator to give it in Role & Permissions." />
  if (state.phase === 'error') return <ErrorState title="Product not loaded" description={state.message} retry={load} />
  if (!detail) return null

  const apply = (next: CustomerProductDetail, message?: string) => {
    setState({ phase: 'ready', detail: next })
    if (message) setNotice({ tone: 'success', text: message })
    onChanged(next)
  }
  const fail = (error: unknown, fallback: string) => setNotice({ tone: 'error', text: errorMessage(error, fallback) })

  const setItemState = async (item: ImplementationItem, value: ImplementationItemState) => {
    setBusyItem(item.id)
    try {
      const response = await customerProductsService.updateItem(context, item.id, { state: value })
      apply(response.data, response.message)
    } catch (error) {
      fail(error, 'The step could not be saved.')
    } finally {
      setBusyItem(null)
    }
  }

  const removeItem = async (item: ImplementationItem) => {
    const agreed = await confirm({
      title: `Remove “${item.title}”?`,
      description: item.taskId ? 'It leaves this list and the customer no longer sees it. Its task stays where it is.' : 'It leaves this list and the customer no longer sees it.',
      confirmLabel: 'Remove step',
    })
    if (!agreed) return
    setBusyItem(item.id)
    try {
      const response = await customerProductsService.removeItem(context, item.id)
      apply(response.data, response.message || 'Step removed.')
    } catch (error) {
      fail(error, 'The step could not be removed.')
    } finally {
      setBusyItem(null)
    }
  }

  const removeProduct = async () => {
    const agreed = await confirm({
      title: `Remove ${productLabel(detail.productName)}?`,
      // The server never adds a product again for the deal it was removed from; a product added by hand has no such deal.
      description: `It leaves this organisation and the customer no longer sees it. The delivery project and its tasks stay.${detail.opportunityId ? ' Its deal does not add it again.' : ''}`,
      confirmLabel: 'Remove product',
    })
    if (!agreed) return
    try {
      await customerProductsService.remove(context, detail.id)
      onRemoved(detail.id)
    } catch (error) {
      fail(error, 'The product could not be removed.')
    }
  }

  const projects = resolveAccessLink(PROJECTS_ACCESS_LINK)
  const opportunities = resolveAccessLink(OPPORTUNITIES_LINK)
  const canStart = canEdit && !detail.projectId && detail.status !== 'cancelled' && detail.status !== 'live'
  const planKey = [detail.status, detail.ownerId, detail.targetDate, detail.delayReason, detail.portalVisible, detail.notes].join('|')

  return (
    <div className="space-y-4" data-customer-product={detail.id}>
      <Notice notice={notice} />

      <SectionCard
        title={productLabel(detail.productName)}
        actions={
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setPreviewing(true)}><Eye className="mr-1 size-4" aria-hidden="true" />View as customer</Button>
            {canStart && <Button size="sm" onClick={() => setStarting(true)}><Play className="mr-1 size-4" aria-hidden="true" />Start implementation</Button>}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge size="sm" variant={PRODUCT_STATUS[detail.status]?.variant ?? 'inactive'}>{detail.statusLabel}</StatusBadge>
            {detail.overdue && <Chip tone="caution">Past its expected date</Chip>}
            {detail.waitingOnCustomer > 0 && <Chip tone="info">Waiting on the customer: {detail.waitingOnCustomer}</Chip>}
            {detail.openTickets > 0 && (openTickets ? (
              // On an organization's page the chip opens that organization's Tickets tab on this product's open tickets.
              <button
                type="button"
                data-open-tickets
                aria-label={`Open tickets: ${detail.openTickets}. Show them in the Tickets tab`}
                onClick={() => openTickets({ id: detail.id, name: detail.productName })}
                className="rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Chip className="cursor-pointer underline underline-offset-2 hover:bg-muted">Open tickets: {detail.openTickets}</Chip>
              </button>
            ) : <Chip>Open tickets: {detail.openTickets}</Chip>)}
            {!detail.portalVisible && <Chip tone="muted">Hidden from the customer</Chip>}
          </div>
          <div className="space-y-1">
            <ProgressBar aria-hidden="true" value={detail.progress.percent} size="sm" />
            <p className="text-sm text-muted-foreground">
              {progressText(detail.progress)}
              {detail.work.total > 0 ? ` · Project tasks: ${detail.work.done} of ${detail.work.total} done` : ''}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <ReadField label="Bought on" value={shownDay(detail.purchasedOn)} />
            <ReadField label="Started" value={shownDay(detail.startDate)} />
            <ReadField label="Promised" value={shownDay(detail.promisedDate)} />
            <ReadField label={detail.wentLiveOn ? 'Went live' : 'Expected'} value={shownDay(detail.wentLiveOn ?? detail.targetDate)} />
            <ReadField label="Owner" value={detail.ownerName ?? 'Not chosen'} />
            <ReadField
              label="Delivery project"
              value={detail.projectId ? (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="break-words">{detail.projectName ?? detail.projectCode ?? 'Project'}</span>
                  {projects !== '/dashboard' && (
                    <>
                      <Link className="text-primary underline-offset-4 hover:underline" href={projectHref(detail.projectId, projects)}>Open project</Link>
                      <Link className="text-primary underline-offset-4 hover:underline" href={projectHref(detail.projectId, projects, 'timeline')}>Gantt</Link>
                    </>
                  )}
                </span>
              ) : 'Not started'}
            />
            <ReadField
              label="Opportunity"
              value={detail.opportunityId && opportunities !== '/dashboard'
                ? <Link className="break-words text-primary underline-offset-4 hover:underline" href={`${opportunities}/${detail.opportunityId}`}>{detail.opportunityName ?? 'Open'}</Link>
                : detail.opportunityName ?? '—'}
            />
          </dl>
          {detail.delayReason && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">Reason for the delay (the customer reads it): {detail.delayReason}</p>}
        </div>
      </SectionCard>

      {canEdit ? (
        <SectionCard title="Plan and visibility">
          <PlanForm key={planKey} context={context} detail={detail} employees={employees} onSaved={apply} />
        </SectionCard>
      ) : detail.notes ? (
        <SectionCard title="Internal notes"><p className="whitespace-pre-line break-words text-sm text-foreground">{detail.notes}</p></SectionCard>
      ) : null}

      <SectionCard
        title="Steps"
        actions={canEdit ? <Button size="sm" variant="outline" onClick={() => setItemRequest({ item: null })}><Plus className="mr-1 size-4" aria-hidden="true" />Add step</Button> : undefined}
      >
        {detail.items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            {canStart ? 'No steps yet. Start the implementation to create them from the product, or add one by hand.' : 'No steps yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {detail.items.map((item) => (
              <li key={item.id} data-item={item.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-medium text-foreground">{item.title}</p>
                  {item.customerVisible && item.customerLabel && <p className="break-words text-xs text-muted-foreground">Customer reads: {item.customerLabel}</p>}
                  {item.customerNote && <p className="whitespace-pre-line break-words text-xs text-muted-foreground">Note to the customer: {item.customerNote}</p>}
                  <p className="text-xs text-muted-foreground">
                    {[item.assigneeName, item.state === 'done' && item.doneOn ? `Done ${shownDay(item.doneOn)}` : item.dueDate ? `Due ${shownDay(item.dueDate)}` : null].filter(Boolean).join(' · ') || 'No date'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {item.needsCustomer && <Chip tone="caution">Needs the customer</Chip>}
                    {!item.customerVisible && <Chip tone="muted">Hidden from the customer</Chip>}
                    {item.stateSource === 'task' && <Chip>Follows its task</Chip>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {canEdit && item.stateSource === 'manual' ? (
                    <NativeSelect className="w-36" aria-label={`Status of ${item.title}`} value={item.state} disabled={busyItem === item.id} onChange={(event) => void setItemState(item, event.target.value as ImplementationItemState)}>
                      {ITEM_STATE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </NativeSelect>
                  ) : (
                    <StatusBadge size="sm" variant={ITEM_STATE[item.state]?.variant ?? 'inactive'}>{ITEM_STATE[item.state]?.label ?? item.state}</StatusBadge>
                  )}
                  {canEdit && (
                    <>
                      <Button size="icon-sm" variant="ghost" aria-label={`Edit ${item.title}`} disabled={busyItem === item.id} onClick={() => setItemRequest({ item })}><Pencil className="size-4" aria-hidden="true" /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label={`Remove ${item.title}`} disabled={busyItem === item.id} onClick={() => void removeItem(item)}><Trash2 className="size-4" aria-hidden="true" /></Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canEdit && detail.projectId && unlisted.length > 0 && (
          <details className="mt-3 rounded-lg border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-foreground">Project tasks not in this list ({unlisted.length})</summary>
            <ul className="mt-2 divide-y divide-border">
              {unlisted.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm text-foreground">{task.title}</p>
                    <p className="text-xs text-muted-foreground">{[task.assigneeName, task.dueDate ? `Due ${shownDay(task.dueDate)}` : null, ITEM_STATE[task.state]?.label].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setItemRequest({ item: null, task })}>Add to list</Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </SectionCard>

      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={() => void removeProduct()}><Trash2 className="mr-1 size-4" aria-hidden="true" />Remove product</Button>
        </div>
      )}

      <StartImplementationDialog
        open={starting}
        onOpenChange={setStarting}
        context={context}
        record={detail}
        employees={employees}
        onStarted={(next, message) => { setStarting(false); apply(next, message) }}
      />
      <CustomerViewDialog open={previewing} onOpenChange={setPreviewing} context={context} customerProductId={detail.id} />
      <ItemDialog
        request={itemRequest}
        onClose={() => setItemRequest(null)}
        context={context}
        customerProductId={detail.id}
        unlisted={unlisted}
        employees={employees}
        onSaved={(next, message) => { setItemRequest(null); apply(next, message) }}
      />
      {confirmDialog}
    </div>
  )
}

function PlanForm({ context, detail, employees, onSaved }: {
  context: LaravelContext
  detail: CustomerProductDetail
  employees: { id: string; name: string }[]
  onSaved: (detail: CustomerProductDetail, message: string) => void
}) {
  const [status, setStatus] = useState<CustomerProductStatus>(detail.status)
  const [ownerId, setOwnerId] = useState(detail.ownerId ?? '')
  const [targetDate, setTargetDate] = useState(detail.targetDate ?? '')
  const [reason, setReason] = useState(detail.delayReason ?? '')
  const [visible, setVisible] = useState(detail.portalVisible)
  const [notes, setNotes] = useState(detail.notes ?? '')
  const [problem, setProblem] = useState('')
  const [reasonProblem, setReasonProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const reasonField = useRef<HTMLTextAreaElement>(null)

  const late = Boolean(detail.promisedDate && targetDate && targetDate > detail.promisedDate)
  const movedLater = late && targetDate !== (detail.targetDate ?? '') && (!detail.targetDate || targetDate > detail.targetDate)

  const changes: CustomerProductChanges = {
    ...(status !== detail.status ? { status } : {}),
    ...(ownerId !== (detail.ownerId ?? '') ? { ownerId: ownerId || null } : {}),
    ...(targetDate !== (detail.targetDate ?? '') ? { targetDate: targetDate || null } : {}),
    ...(late && reason.trim() !== (detail.delayReason ?? '') ? { delayReason: reason.trim() || null } : {}),
    ...(visible !== detail.portalVisible ? { portalVisible: visible } : {}),
    ...(notes.trim() !== (detail.notes ?? '') ? { notes: notes.trim() || null } : {}),
  }
  const dirty = Object.keys(changes).length > 0

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setProblem('')
    if (movedLater && (!reason.trim() || reason.trim() === (detail.delayReason ?? ''))) {
      setReasonProblem('Say why the date has moved later.')
      reasonField.current?.focus()
      return
    }
    setReasonProblem('')
    setSaving(true)
    try {
      const response = await customerProductsService.update(context, detail.id, changes)
      onSaved(response.data, response.message || 'Saved.')
    } catch (error) {
      setProblem(errorMessage(error, 'The changes could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Status">
          {(control) => (
            <NativeSelect {...control} value={status} onChange={(event) => setStatus(event.target.value as CustomerProductStatus)}>
              {PRODUCT_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Owner">
          {(control) => (
            <NativeSelect {...control} value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">Not chosen</option>
              {detail.ownerId && !employees.some((employee) => employee.id === detail.ownerId) && <option value={detail.ownerId}>{detail.ownerName ?? `User #${detail.ownerId}`}</option>}
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Expected date" hint={detail.targetDate && targetDate !== detail.targetDate ? 'Saving sends the customer an update about the new date.' : undefined}>
          {(control) => <Input {...control} type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />}
        </Field>
      </div>
      {late && (
        <Field label="Reason for the delay" hint="The customer reads this." required={movedLater} error={movedLater ? reasonProblem : undefined}>
          {(control) => <Textarea {...control} ref={reasonField} rows={2} maxLength={500} value={reason} onChange={(event) => { setReason(event.target.value); setReasonProblem('') }} />}
        </Field>
      )}
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-foreground">Customer can see this product</span>
          <span className="block text-xs text-muted-foreground">Turn off to hide it, its steps and its updates in the portal.</span>
        </span>
        <Switch checked={visible} onChange={(event) => setVisible(event.target.checked)} />
      </label>
      <Field label="Internal notes" hint="Only your team sees these.">
        {(control) => <Textarea {...control} rows={3} maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />}
      </Field>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
      </div>
    </form>
  )
}
