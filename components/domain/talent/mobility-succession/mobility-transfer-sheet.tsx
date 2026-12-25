'use client'

/**
 * ONE TRANSFER, IN FULL (UI rework of 25 Dec 2026, track T2).
 *
 * The Transfers tab was a table that said "Accounts / Accountant to Finance / Senior accountant" and nothing else: clicking a row did nothing, so nobody could see who recorded a transfer,
 * when, what it was waiting for, or what had been decided. A row now opens this drawer. It answers, in order: who is moving (and the one sentence that says it), from where to where,
 * when, who recorded it and who last changed it, where it stands in its approval chain, and what happened to it.
 *
 * The facts come from `GET /mobility/transfers/{id}`, which applies the list's own reach (a person reads their own move, HR and the readers of the organisation read every move). The approval
 * chain is sent to the people who may read it and is ABSENT for everybody else: absent says nothing here, an empty list says "no chain is set".
 *
 * The buttons at the foot are the row's own buttons (Approve and Reject when a chain step is open, Complete and Cancel otherwise), handled by the same functions as the table's; this only
 * reads again afterwards. Everything above the footer shows at once from the row that was clicked, while the rest loads.
 */

import * as React from 'react'

import { AuditTimeline } from '@/components/domain/audit/audit-timeline'
import { useCanReadRecordHistory } from '@/components/domain/audit/use-audit-facets'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { ApiError } from '@/services/core'
import { mobilityService, type MobilityTransfer, type MobilityTransferDetail, type MobilityTransferSide, type MobilityTransferStep } from '@/services/talent/mobility'
import { ScreenLoadError } from '../onboarding/screen-access'

/* ------------------------------------------------------------------ *
 * Words and dates (pure, so they are tested without a browser)
 * ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2027-01-15" (or the front of a timestamp) as "15 Jan 2027", read as written: no time zone can move a day that has none. */
export function formatDay(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')

  return match && MONTHS[Number(match[2]) - 1] ? `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}` : ''
}

/** A moment the server stamped (an ISO timestamp), as the day it falls on for the person looking: "20 Dec 2026". */
export function formatStamp(value: string | null | undefined): string {
  if (!value) return ''
  const moment = new Date(value)

  return Number.isNaN(moment.getTime()) ? '' : `${moment.getDate()} ${MONTHS[moment.getMonth()]} ${moment.getFullYear()}`
}

const ROLE_WORDS: Record<string, string> = {
  administrator: 'Administrator',
  hr_manager: 'HR manager',
  hr_executive: 'HR executive',
  reporting_manager: 'Reporting manager',
  department_head: 'Department head',
  executive: 'Executive',
  auditor: 'Auditor',
}

/** A role key as words: `hr_manager` is "HR manager". */
export function roleLabel(key: string | null | undefined): string {
  const raw = (key ?? '').trim()
  if (!raw) return ''
  if (ROLE_WORDS[raw]) return ROLE_WORDS[raw]
  const words = raw.replace(/[_-]+/g, ' ').toLowerCase()

  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** One side of a move as a phrase: "Finance (Senior accountant) at Surat Campus", whatever of it is known. */
function placeOf(side: Partial<MobilityTransferSide> | null | undefined): string {
  if (!side) return ''
  const department = (side.department ?? '').trim()
  const role = (side.jobrole ?? '').trim()
  const center = (side.center ?? '').trim()
  const place = department ? (role ? `${department} (${role})` : department) : role

  return center ? (place ? `${place} at ${center}` : center) : place
}

/** "Asha Rao moves from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027." in the tense the transfer's status calls for. */
export function transferSentence(transfer: {
  status: string
  effective_date: string | null | undefined
  employee?: { name?: string | null } | null
  from?: Partial<MobilityTransferSide> | null
  to?: Partial<MobilityTransferSide> | null
  from_department?: string | null
  from_jobrole?: string | null
  to_department?: string | null
  to_jobrole?: string | null
}): string {
  const name = transfer.employee?.name?.trim() || 'This employee'
  const from = placeOf(transfer.from ?? { department: transfer.from_department, jobrole: transfer.from_jobrole })
  const to = placeOf(transfer.to ?? { department: transfer.to_department, jobrole: transfer.to_jobrole })
  const day = formatDay(transfer.effective_date)
  const route = `${from ? `from ${from} ` : ''}to ${to || 'a new role'}${day ? ` on ${day}` : ''}`

  if (transfer.status === 'Completed') return `${name} moved ${route}.`
  if (transfer.status === 'Cancelled') return `The move of ${name} ${route} was cancelled.`

  return `${name} moves ${route}.`
}

/** "Waiting for HR manager, step 1 of 2": what a transfer that is gated by a chain is waiting for, or '' when it is waiting for nothing. */
export function waitingSentence(approval: MobilityTransfer['approval']): string {
  if (!approval?.pending) return ''
  const who = roleLabel(approval.approver_role) || (approval.step_name ?? '').trim() || 'approval'

  return `Waiting for ${who}${approval.step && approval.of ? `, step ${approval.step} of ${approval.of}` : ''}`
}

const statusVariant = (status: string) => (status === 'Completed' ? 'success' : status === 'Cancelled' ? 'default' : 'primary')

/** What a step of the chain says about itself in words. */
function stepOutcome(step: MobilityTransferStep): string {
  const when = formatStamp(step.decided_at)
  const who = step.approver_name ? ` by ${step.approver_name}` : ''

  switch (step.decision ?? step.status) {
    case 'approved': return `Approved${who}${when ? ` on ${when}` : ''}`
    case 'rejected': return `Rejected${who}${when ? ` on ${when}` : ''}`
    case 'sent_back': return `Sent back${who}${when ? ` on ${when}` : ''}`
    case 'skipped': return 'Skipped'
    case 'waiting': return 'Not yet reached'
    default: return step.approver_name ? `Waiting for ${step.approver_name}` : 'Waiting for a decision'
  }
}

/* ------------------------------------------------------------------ *
 * The drawer
 * ------------------------------------------------------------------ */

export interface MobilityTransferSheetProps {
  /** The row that was clicked, as the list holds it. `null` keeps the drawer closed. */
  transfer: MobilityTransfer | null
  onClose: () => void
  /** `useReturnFocus().onCloseAutoFocus`: focus goes back to the row that opened the drawer. */
  onCloseAutoFocus?: (event: Event) => void
  /** The table's own handlers: each answers `null` when it worked, or the sentence for why it did not. */
  onDecide: (id: number, decision: 'approve' | 'reject') => Promise<string | null>
  onSetStatus: (id: number, status: 'Completed' | 'Cancelled') => Promise<string | null>
}

type Loaded = { id: number; detail: MobilityTransferDetail } | null

export function MobilityTransferSheet({ transfer, onClose, onCloseAutoFocus, onDecide, onSetStatus }: MobilityTransferSheetProps) {
  const id = transfer?.id ?? null
  const [loaded, setLoaded] = React.useState<Loaded>(null)
  const [loading, setLoading] = React.useState(false)
  const [failure, setFailure] = React.useState<{ id: number; message: string; gone: boolean } | null>(null)
  const [reload, setReload] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [actionFailure, setActionFailure] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (id === null) return
    let current = true

    void (async () => {
      await Promise.resolve()
      if (!current) return
      setLoading(true)
      setFailure(null)
      try {
        const response = await mobilityService.getTransfer(id)
        if (!current) return
        if (response.status === 1 && response.data) setLoaded({ id, detail: response.data })
        else setFailure({ id, message: (response as { message?: string }).message || 'This transfer could not be loaded.', gone: false })
      } catch (cause) {
        if (!current) return
        const gone = cause instanceof ApiError && cause.status === 404
        setFailure({ id, message: cause instanceof Error && cause.message ? cause.message : 'This transfer could not be loaded.', gone })
      } finally {
        if (current) setLoading(false)
      }
    })()

    return () => {
      current = false
    }
  }, [id, reload])

  const detail = loaded && loaded.id === id ? loaded.detail : null
  const problem = failure && failure.id === id ? failure : null
  // The row is what is known at once; the detail replaces it as soon as it is read.
  const known = detail ?? transfer
  const employee = known?.employee ?? null
  const waiting = known ? waitingSentence(known.approval) : ''

  const act = async (action: () => Promise<string | null>) => {
    setBusy(true)
    setActionFailure(null)
    const refusal = await action()
    setBusy(false)
    if (refusal) setActionFailure(refusal)
    else setReload((count) => count + 1)
  }

  const open = transfer !== null
  const canDecide = Boolean(known && known.status === 'Pending' && known.approval?.pending)
  const canComplete = Boolean(known && known.status === 'Pending' && !known.approval?.pending)

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        {known && (
          <>
            <SheetHeader className="mb-0 gap-3 border-b border-border p-6 pr-14 text-left">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
                  {employee?.initials || 'EM'}
                </span>
                <div className="min-w-0">
                  <SheetTitle className="truncate text-xl font-medium leading-tight tracking-normal">{employee?.name || 'Transfer'}</SheetTitle>
                  <p className="truncate text-sm text-muted-foreground">
                    {[employee?.employee_no, employee?.designation].filter(Boolean).join(' · ') || 'Internal transfer'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge variant={statusVariant(known.status)}>{known.status}</StatusBadge>
                {waiting && <span className="text-sm text-muted-foreground">{waiting}</span>}
              </div>
              <SheetDescription className="text-sm text-foreground">{transferSentence(detail ?? known)}</SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {problem ? (
                problem.gone ? (
                  <p role="alert" className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
                    This transfer is not available any more. It may have been removed. Close this panel and refresh the list.
                  </p>
                ) : (
                  <ScreenLoadError screen="this transfer" message={problem.message} onRetry={() => setReload((count) => count + 1)} compact />
                )
              ) : !detail ? (
                <div className="space-y-4" aria-busy={loading} aria-label="Loading the transfer">
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : (
                <TransferBody detail={detail} />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-4">
              {actionFailure && (
                <p role="alert" className="mr-auto rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground">
                  {actionFailure}
                </p>
              )}
              {canDecide && !problem && (
                <>
                  <Button variant="outline" disabled={busy} onClick={() => void act(() => onDecide(known.id, 'reject'))}>Reject</Button>
                  <Button disabled={busy} onClick={() => void act(() => onDecide(known.id, 'approve'))}>Approve</Button>
                </>
              )}
              {canComplete && !problem && (
                <>
                  <Button variant="outline" disabled={busy} onClick={() => void act(() => onSetStatus(known.id, 'Cancelled'))}>Cancel transfer</Button>
                  <Button disabled={busy} onClick={() => void act(() => onSetStatus(known.id, 'Completed'))}>Complete</Button>
                </>
              )}
              <Button variant="outline" onClick={onClose}>Close</Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ *
 * The body: from and to, when, the approval chain, remarks, what happened
 * ------------------------------------------------------------------ */

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-foreground">{children}</dd>
    </div>
  )
}

function SideBlock({ title, side }: { title: string; side: MobilityTransferSide }) {
  return (
    <section aria-label={title} className="rounded-lg border border-border p-4">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <dl className="mt-2 divide-y divide-border">
        <Fact label="Department">{side.department || 'Not recorded'}</Fact>
        <Fact label="Role">{side.jobrole || 'Not recorded'}</Fact>
        {'center' in side && <Fact label="Center">{side.center || 'Not recorded'}</Fact>}
      </dl>
    </section>
  )
}

/**
 * The audit trail of this transfer, for the people who may read the history of a record that is not a person: the full tier (administrator, auditor) with the Audit right. HR managers are
 * not in it, so they get no section at all (the server would answer "not found"). Mounted only inside an open drawer, so nothing is asked until a transfer is opened.
 */
function TransferHistory({ id }: { id: number }) {
  const { allowed } = useCanReadRecordHistory()

  if (!allowed) return null

  return (
    <section aria-label="History">
      <h3 className="text-sm font-medium text-foreground">History</h3>
      <div className="mt-2">
        <AuditTimeline subjectType="mobility_transfer" subjectId={id} label={`History of transfer ${id}`} />
      </div>
    </section>
  )
}

function TransferBody({ detail }: { detail: MobilityTransferDetail }) {
  const recorded = [formatStamp(detail.created_at), detail.requested_by?.name ? `by ${detail.requested_by.name}` : ''].filter(Boolean).join(' ')
  const changed = detail.updated_at && detail.updated_at !== detail.created_at
    ? [formatStamp(detail.updated_at), detail.updated_by?.name ? `by ${detail.updated_by.name}` : ''].filter(Boolean).join(' ')
    : ''
  // `chain` is absent for a person who may not read it, and an empty list for HR when none is set.
  const chain = Array.isArray(detail.chain) ? detail.chain : null

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SideBlock title="From" side={detail.from} />
        <SideBlock title="To" side={detail.to} />
      </div>

      <section aria-label="When">
        <h3 className="text-sm font-medium text-foreground">When</h3>
        <dl className="mt-1 divide-y divide-border">
          <Fact label="Takes effect">{formatDay(detail.effective_date) || 'Not set'}</Fact>
          <Fact label="Recorded">{recorded || 'Not recorded'}</Fact>
          {changed && <Fact label="Last updated">{changed}</Fact>}
        </dl>
      </section>

      {chain && (
        <section aria-label="Approval chain">
          <h3 className="text-sm font-medium text-foreground">Approval chain</h3>
          {chain.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No approval chain is set; HR completes transfers directly.</p>
          ) : (
            <ol className="mt-2 divide-y divide-border">
              {chain.map((step) => (
                <li key={step.step} className="py-2 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="text-foreground">
                      Step {step.step}: {step.step_name || roleLabel(step.approver_role) || 'Approval'}
                    </span>
                    <span className="text-muted-foreground">{stepOutcome(step)}</span>
                  </div>
                  {step.step_name && step.approver_role && <p className="text-muted-foreground">{roleLabel(step.approver_role)}</p>}
                  {step.comment && <p className="mt-1 text-foreground">{`“${step.comment}”`}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section aria-label="Remarks">
        <h3 className="text-sm font-medium text-foreground">Remarks</h3>
        <p className="mt-2 whitespace-pre-line break-words text-sm text-foreground">{detail.remarks?.trim() || 'No remarks were recorded.'}</p>
      </section>

      {detail.events.length > 0 && (
        <section aria-label="What happened">
          <h3 className="text-sm font-medium text-foreground">What happened</h3>
          <ol className="mt-2 divide-y divide-border">
            {detail.events.map((event, index) => (
              <li key={`${event.at}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-sm">
                <span className="text-foreground">{event.label}{event.by ? ` by ${event.by}` : ''}</span>
                <span className="text-muted-foreground">{formatStamp(event.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <TransferHistory id={detail.id} />
    </>
  )
}
