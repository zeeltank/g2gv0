'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookOpen, Check, ExternalLink, Layers, ListChecks, Network, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/use-auth'
import { useApprovalGate, useApprovalQueue } from '@/hooks/use-competency-approvals'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { approveAllQuestion, QUEUE_NOT_FOR_YOU, READ_ONLY_QUEUE_NOTE } from '@/lib/competency/approval-queue-copy'
import { recordDestination, recordHref } from '@/lib/competency/approval-record-link'
import { readsEveryone } from '@/lib/competency/record-readers'
import { isHrAdmin } from '@/types/role'
import type { ApprovalRequest, ApprovalStatus, ApprovalSubjectType } from '@/services/competency'
import { ApprovalGatePanel } from './approval-gate-panel'
import { ApprovalRejectDialog } from './approval-reject-dialog'

const STATUSES: ApprovalStatus[] = ['pending', 'approved', 'rejected']

const SUBJECT_META: Record<ApprovalSubjectType, { label: string; icon: typeof BookOpen }> = {
  competency: { label: 'Competency', icon: BookOpen },
  framework: { label: 'Framework', icon: Layers },
  'role-mapping': { label: 'Role Mapping', icon: Network },
}

const FILTERS: { label: string; value: ApprovalSubjectType | 'all' }[] = [
  { label: 'Everything', value: 'all' },
  { label: 'Competencies', value: 'competency' },
  { label: 'Frameworks', value: 'framework' },
  { label: 'Role Mappings', value: 'role-mapping' },
]

/**
 * The module's approval inbox.
 *
 * Competencies and frameworks are actioned here. Role-mapping reviews are shown
 * for completeness but keep their own approve/reject in Framework & Role
 * Mapping, which carries the per-competency change detail a reviewer needs.
 *
 * `onPendingCount` hands the number of requests waiting to the screen around it (the Approvals tab shows it), each time the queue has loaded.
 *
 * Only the people who may READ the queue are shown it (`readsEveryone`: App\Support\SubjectAuthority::RECORD_READERS). `GET /competency/approvals` answers anybody else with a 403, so for them
 * nothing is requested at all and one calm sentence stands where the queue would be, instead of an error. A person who is not known yet sees nothing.
 */
export function ApprovalQueue({ onPendingCount }: { onPendingCount?: (pending: number) => void }) {
  const { user } = useAuth()
  if (!user) return null
  if (!readsEveryone(user.role)) {
    return (
      <EmptyState
        data-testid="queue-not-for-you"
        className="border-0"
        icon={<ListChecks className="h-10 w-10" />}
        title={QUEUE_NOT_FOR_YOU.title}
        description={QUEUE_NOT_FOR_YOU.description}
      />
    )
  }
  return <ReadableQueue onPendingCount={onPendingCount} />
}

function ReadableQueue({ onPendingCount }: { onPendingCount?: (pending: number) => void }) {
  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink } = useSidebarNavigation()
  // "Approve all" asks first, with the project's one question dialog (Cancel holds the focus; Escape and a click outside answer no).
  const { confirm, confirmDialog } = useConfirm()
  const approveAllButton = useRef<HTMLButtonElement>(null)
  const resultBanner = useRef<HTMLDivElement>(null)

  // Who may DECIDE. The server answers a decision (approve, reject, approve all) from anybody outside the record-owner tier with a 403 (routes/api.php: `subject:record_owners`; administrator, HR manager,
  // HR executive), so those controls are drawn for that tier only (the same helper every other screen of this module asks, types/role.ts). Reading the queue is wider (the record readers).
  const mayDecide = isHrAdmin(user?.role)

  const [status, setStatus] = useState<ApprovalStatus>('pending')
  const [subject, setSubject] = useState<ApprovalSubjectType | 'all'>('all')
  const [rejecting, setRejecting] = useState<ApprovalRequest | null>(null)
  const [note, setNote] = useState('')

  const {
    items, counts, loading, error, saving,
    actionMessage, actionError, retry, decide, bulkApprove, clearMessages,
  } = useApprovalQueue(status, subject === 'all' ? undefined : subject)

  const actionable = items.filter((item) => item.source === 'approval' && item.status === 'pending')

  // The Approvals tab shows how many are waiting: the queue knows the true number every time it has loaded (and after each decision).
  useEffect(() => {
    if (!loading && !error) onPendingCount?.(counts.pending)
  }, [loading, error, counts.pending, onPendingCount])

  // The two approval switches and "Approve existing" (FO10). Hidden when the back end does not have them yet or the person may not read them: the queue works without.
  const gate = useApprovalGate(retry)

  const approveAll = async () => {
    const ids = actionable.map((item) => item.id)
    if (ids.length === 0) return

    const answeredYes = await confirm(approveAllQuestion(ids.length))
    if (!answeredYes) {
      // Radix gives focus back to a dialog's trigger only, and this one has none (hooks/use-return-focus.ts): it goes back to the button that asked once the dialog is gone.
      window.setTimeout(() => {
        const button = approveAllButton.current
        if (button && button.isConnected && !button.disabled) button.focus()
      }, 0)
      return
    }

    await bulkApprove(ids)
    // After a yes the button cannot take the focus back: it is disabled while the request runs and stays disabled when nothing is left to approve. The focus goes to the result instead
    // (it is announced, and stays on screen until dismissed), so a keyboard or screen-reader user lands on what happened.
    window.setTimeout(() => resultBanner.current?.focus(), 0)
  }

  const confirmReject = async () => {
    // A rejection needs a reason (the server refuses an empty one too).
    if (!rejecting || note.trim() === '') return
    const result = await decide(rejecting.id, 'reject', note.trim())
    if (result.ok) {
      setRejecting(null)
      setNote('')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {gate.available && (
        <ApprovalGatePanel
          settings={gate.settings}
          canEdit={gate.canEdit}
          saving={gate.saving}
          preview={gate.preview}
          message={gate.message}
          error={gate.error}
          onSetSwitch={(key, value) => {
            gate.setSwitch(key, value)
          }}
          onApproveExisting={() => {
            gate.approveExisting()
          }}
        />
      )}

      {/* Status + subject filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg bg-muted p-1">
            {STATUSES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatus(value)}
                className={cn(
                  'rounded-md px-4 py-1.5 text-sm font-bold capitalize transition-colors',
                  status === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                )}
              >
                {value} ({counts[value]})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setSubject(filter.value)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                  subject === filter.value
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-accent',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {mayDecide ? (
          <Button
            ref={approveAllButton}
            variant="outline"
            disabled={saving || actionable.length === 0}
            onClick={() => {
              void approveAll()
            }}
            className="h-9 gap-2 font-semibold"
          >
            <ListChecks className="h-4 w-4" /> Approve all ({actionable.length})
          </Button>
        ) : (
          <p data-testid="read-only-queue-note" className="max-w-md text-xs text-muted-foreground">
            {READ_ONLY_QUEUE_NOTE}
          </p>
        )}
      </div>

      {(actionMessage || actionError) && (
        <div
          ref={resultBanner}
          data-testid="queue-result"
          role={actionError ? 'alert' : 'status'}
          tabIndex={-1}
          className={cn(
            'flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
            actionError
              ? 'border-destructive/30 bg-destructive/5 text-destructive'
              : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600',
          )}
        >
          <span>{actionError || actionMessage}</span>
          <button onClick={clearMessages} className="text-xs opacity-70 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {error ? (
        <ErrorState title="Couldn't load the approval queue" description={error} retry={retry} />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          className="border-0"
          icon={<ListChecks className="h-10 w-10" />}
          title={`Nothing ${status}`}
          description={
            status === 'pending'
              ? 'Competencies and frameworks submitted for approval land here.'
              : `No ${status} requests yet.`
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const meta = SUBJECT_META[item.subject_type]
            const Icon = meta?.icon ?? BookOpen
            const canAct = item.source === 'approval' && item.status === 'pending'
            // The link goes to the real screen, or is not shown when this person's profile cannot see it (see lib/competency/approval-record-link.ts). It is drawn on a PENDING card too:
            // a reviewer has to be able to look at what they are approving before they decide.
            const destination = recordDestination(item)
            const href = recordHref(destination, resolveAccessLink)
            // A rejected request's note is shown in full and labelled "Note", not "Reason": the row carries ONE note field, and the server keeps the submitter's note when the reviewer gave none
            // (ApprovalController::update, `$request->input('note') ?: $approval->note`; rejections before 5 Dec 2026 needed no reason), so the data cannot say whose words it is.
            const rejectedNote = item.status === 'rejected' && item.source === 'approval' ? item.note : null

            return (
              <div
                key={`${item.source}-${item.id}`}
                className="flex flex-col rounded-xl border border-border bg-background p-5 shadow-sm"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-foreground">
                        {item.subject_name || 'Untitled'}
                      </h3>
                      <p className="text-xs text-muted-foreground">{meta?.label ?? item.subject_type}</p>
                    </div>
                  </div>
                  <StatusBadge status={item.status} label={item.status} size="sm" />
                </div>

                <div className="mb-4 flex-1 space-y-1.5 rounded-lg bg-muted/50 p-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Submitted by</span>
                    <span className="truncate font-medium text-foreground">{item.submitted_by_name || 'System'}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Submitted</span>
                    <span className="font-medium text-foreground">{item.submitted_at || '—'}</span>
                  </div>
                  {item.changes_count !== null && (
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Modifications</span>
                      <span className="font-bold text-primary">{item.changes_count} competencies</span>
                    </div>
                  )}
                  {item.reviewer_name && (
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Reviewed by</span>
                      <span className="truncate font-medium text-foreground">{item.reviewer_name}</span>
                    </div>
                  )}
                  {rejectedNote ? (
                    <div data-testid="rejected-note" className="pt-1">
                      <p className="text-xs font-semibold text-foreground">Note</p>
                      <p className="break-words text-xs text-foreground">{rejectedNote}</p>
                    </div>
                  ) : (
                    item.note && <p className="pt-1 text-xs italic text-muted-foreground">“{item.note}”</p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {canAct && mayDecide && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        disabled={saving}
                        onClick={() => decide(item.id, 'approve')}
                        className="flex-1 border-success/20 bg-success/10 text-success hover:bg-success/20"
                      >
                        <Check className="mr-2 h-4 w-4" /> Approve
                      </Button>
                      <Button
                        variant="outline"
                        disabled={saving}
                        onClick={() => {
                          clearMessages()
                          setNote('')
                          setRejecting(item)
                        }}
                        className="flex-1 border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/20"
                      >
                        <X className="mr-2 h-4 w-4" /> Reject
                      </Button>
                    </div>
                  )}
                  {href && (
                    <Button variant="outline" onClick={() => router.push(href)} className="w-full gap-2 font-semibold">
                      <ExternalLink className="h-4 w-4" />
                      {destination?.label}
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Reject asks for a reason and will not send without one: the submitter's next move depends on it. */}
      <ApprovalRejectDialog
        open={Boolean(rejecting)}
        subjectName={rejecting?.subject_name ?? null}
        note={note}
        saving={saving}
        error={rejecting ? actionError : null}
        onNoteChange={setNote}
        onCancel={() => setRejecting(null)}
        onConfirm={confirmReject}
      />

      {confirmDialog}
    </div>
  )
}
