'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ExternalLink, ListChecks, X } from 'lucide-react'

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
import { getLaravelContext } from '@/lib/laravel-context'
import { COMPETENCY_FRAMEWORK_ACCESS_LINK } from '@/lib/gtg-navigation'
import { approveAllQuestion, QUEUE_NOT_FOR_YOU, READ_ONLY_QUEUE_NOTE } from '@/lib/competency/approval-queue-copy'
import { recordDestination, recordHref, type RecordDestination } from '@/lib/competency/approval-record-link'
import { readsEveryone } from '@/lib/competency/record-readers'
import { isHrAdmin } from '@/types/role'
import { competencyStudioService } from '@/services/competency/studio'
import type { MappingReview } from '@/services/competency/studio'
import type { ApprovalRequest, ApprovalStatus, ApprovalSubjectType } from '@/services/competency'
import { ApprovalGatePanel } from './approval-gate-panel'
import { ApprovalRejectDialog } from './approval-reject-dialog'

const STATUSES: ApprovalStatus[] = ['pending', 'approved', 'rejected']

/**
 * The three states in the words a person uses (15 Dec 2026): the codes are `pending`, `approved` and `rejected`, and a reader should never meet them. "Rejected" is "Sent back" because that
 * is what happens: the request is not destroyed, it returns to whoever submitted it with a reason, and they can fix it and send it again.
 */
export const STATUS_WORDS: Record<ApprovalStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Sent back',
}

/**
 * THE THREE KINDS OF APPROVAL ON THIS TAB, in plain words (15 Dec 2026). "Approval" meant four things across the module (a competency, a framework, a change to a role's requirements, and
 * the assessment and development-plan approvals on other screens); this queue holds the first three, and every card now says which one it is and what approving it does.
 */
const SUBJECT_META: Record<ApprovalSubjectType, { label: string; help: string }> = {
  competency: { label: 'Competency', help: 'Approving it lets people use this competency, where your organisation requires approval.' },
  framework: { label: 'Framework', help: 'Approving it publishes this framework.' },
  'role-mapping': { label: 'Role requirement change', help: 'Approving it records this change to what a job role requires as approved.' },
}

const FILTERS: { label: string; value: ApprovalSubjectType | 'all' }[] = [
  { label: 'Everything', value: 'all' },
  { label: 'Competencies', value: 'competency' },
  { label: 'Frameworks', value: 'framework' },
  { label: 'Role requirement changes', value: 'role-mapping' },
]

/** Cards shown before "Show more": a long queue is not drawn all at once. */
const PAGE_SIZE = 48

/** Where "Open role requirements" goes for a role requirement change: the By job role view of Frameworks & Requirements. */
const ROLE_REQUIREMENTS_DESTINATION: RecordDestination = { accessLink: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: '?tab=requirements', label: 'Open role requirements' }

const competenciesOf = (n: number) => `${n} ${n === 1 ? 'competency' : 'competencies'}`

/**
 * Decisions on ROLE REQUIREMENT CHANGES (15 Dec 2026).
 *
 * These are the rows of `s_competency_mapping_reviews`, which the queue has always READ (GET /competency/approvals unions them in) but could not ACT on: the Framework screen's "Workflow &
 * review" tab did, through `/competency/mapping-reviews`. That tab is gone; this is where they are decided, through the SAME service functions it called (`reviewAction`, `bulkApprove`), so the
 * server's rules are unchanged: the chain check (403 "You are not the approver for this step", 409 when somebody else decided first) and the Framework screen's own right
 * (`capgate:/module/capability-intelligence/competency-framework@edit`) still answer. The buttons are drawn for the same people as before (`isHrAdmin`, which is `mayDecide` below and `write` there).
 */
function useRoleChangeDecisions(reload: () => Promise<void> | void) {
  const { user } = useAuth()
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Bumped after every decision, so what a card shows from the extra read (the chain step it is waiting on) is read again: a step that was just decided moves the card to the next one.
  const [version, setVersion] = useState(0)

  const run = useCallback(async (action: () => Promise<{ message: string }>, fallback: string) => {
    setSaving(true)
    setMessage(null)
    setError(null)
    try {
      const response = await action()
      setMessage(response.message)
      await reload()
      setVersion((current) => current + 1)
      return { ok: true as const }
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : fallback)
      return { ok: false as const }
    } finally {
      setSaving(false)
    }
  }, [reload])

  return {
    saving,
    message,
    error,
    version,
    decide: (id: number, decision: 'approve' | 'reject', note?: string) =>
      run(() => competencyStudioService.reviewAction(getLaravelContext(user), id, decision, note), decision === 'approve' ? 'Failed to approve.' : 'Failed to send back.'),
    approveMany: (ids: number[]) =>
      run(() => competencyStudioService.bulkApprove(getLaravelContext(user), ids), 'Failed to approve the selected changes.'),
    clear: () => {
      setMessage(null)
      setError(null)
    },
  }
}

/**
 * What the queue's own row cannot say about a role requirement change: its department, and the approval chain it is waiting on ("step 1 of 2"). The queue row carries neither, the
 * Framework screen's tab showed both, so the list is read once more for the rows on screen. Silent when it fails: the card is complete without it.
 */
function useRoleChangeDetails(status: ApprovalStatus, wanted: boolean, version: number) {
  const { user } = useAuth()
  const [byId, setById] = useState<Record<number, MappingReview>>({})

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await competencyStudioService.listReviews(getLaravelContext(user), status)
        if (!cancelled) setById(Object.fromEntries((response.data ?? []).map((review) => [review.id, review])))
      } catch {
        if (!cancelled) setById({})
      }
    })
    return () => {
      cancelled = true
    }
  }, [wanted, status, user, version])

  return byId
}

/**
 * The module's approval inbox.
 *
 * Competencies, frameworks and role requirement changes are all decided here. A role requirement change used to be read here and decided on the Framework screen (Workflow & review tab); it is
 * the same record, so there is one place now. `initialSubject` opens the queue on one kind (the Framework screen's old `?tab=workflow` link sends people to "Role requirement changes").
 *
 * `onPendingCount` hands the number of requests waiting to the screen around it (the Approvals tab shows it), each time the queue has loaded.
 *
 * Only the people who may READ the queue are shown it (`readsEveryone`: App\Support\SubjectAuthority::RECORD_READERS). `GET /competency/approvals` answers anybody else with a 403, so for them
 * nothing is requested at all and one calm sentence stands where the queue would be, instead of an error. A person who is not known yet sees nothing.
 */
export function ApprovalQueue({ onPendingCount, initialSubject = 'all' }: { onPendingCount?: (pending: number) => void; initialSubject?: ApprovalSubjectType | 'all' }) {
  const { user } = useAuth()
  if (!user) return null
  if (!readsEveryone(user.role)) {
    return (
      <EmptyState
        data-testid="queue-not-for-you"
        className="border-0"
        icon={<ListChecks className="h-10 w-10" aria-hidden="true" />}
        title={QUEUE_NOT_FOR_YOU.title}
        description={QUEUE_NOT_FOR_YOU.description}
      />
    )
  }
  return <ReadableQueue onPendingCount={onPendingCount} initialSubject={initialSubject} />
}

function ReadableQueue({ onPendingCount, initialSubject }: { onPendingCount?: (pending: number) => void; initialSubject: ApprovalSubjectType | 'all' }) {
  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink } = useSidebarNavigation()
  // "Approve all" asks first, with the project's one question dialog (Cancel holds the focus; Escape and a click outside answer no).
  const { confirm, confirmDialog } = useConfirm()
  const approveAllButton = useRef<HTMLButtonElement>(null)
  const resultBanner = useRef<HTMLDivElement>(null)

  // Who may DECIDE. The server answers a decision (approve, send back, approve all) from anybody outside the record-owner tier with a 403 (routes/api.php: `subject:record_owners`; administrator, HR manager,
  // HR executive), so those controls are drawn for that tier only (the same helper every other screen of this module asks, types/role.ts). Reading the queue is wider (the record readers).
  const mayDecide = isHrAdmin(user?.role)

  const [status, setStatus] = useState<ApprovalStatus>('pending')
  const [subject, setSubject] = useState<ApprovalSubjectType | 'all'>(initialSubject)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [rejecting, setRejecting] = useState<ApprovalRequest | null>(null)
  const [note, setNote] = useState('')

  const {
    items, counts, loading, error, saving: savingRequest,
    actionMessage, actionError, retry, decide, bulkApprove, clearMessages,
  } = useApprovalQueue(status, subject === 'all' ? undefined : subject)
  const roleChanges = useRoleChangeDecisions(retry)
  const saving = savingRequest || roleChanges.saving
  const message = [actionMessage, roleChanges.message].filter(Boolean).join(' ') || null
  const failure = actionError || roleChanges.error
  const clearAllMessages = () => {
    clearMessages()
    roleChanges.clear()
  }

  const hasRoleChanges = items.some((item) => item.source === 'mapping-review')
  const roleChangeDetails = useRoleChangeDetails(status, hasRoleChanges, roleChanges.version)

  // Every request still waiting can be decided here now, whichever table it lives in (the role requirement changes were read-only before 15 Dec 2026).
  const actionable = items.filter((item) => item.status === 'pending')
  // "Approve all" does not take a role requirement change that is waiting on an approval chain: the server's bulk route does not check the chain step (the single decision does), so a change waiting for
  // a named approver is decided one by one, on its card, where the server asks who may decide it. Before 15 Dec 2026 the Framework tab's "Bulk approve" skipped the check; this does not carry that over.
  const waitingOnChain = (item: ApprovalRequest) => item.source === 'mapping-review' && Boolean(roleChangeDetails[item.id]?.approval?.pending)
  const approvableAtOnce = actionable.filter((item) => !waitingOnChain(item))

  // The Approvals tab shows how many are waiting: the queue knows the true number every time it has loaded (and after each decision).
  useEffect(() => {
    if (!loading && !error) onPendingCount?.(counts.pending)
  }, [loading, error, counts.pending, onPendingCount])

  // The two approval switches and "Approve existing" (FO10). Hidden when the back end does not have them yet or the person may not read them: the queue works without.
  const gate = useApprovalGate(retry)

  const chooseStatus = (value: ApprovalStatus) => {
    setStatus(value)
    setLimit(PAGE_SIZE)
  }
  const chooseSubject = (value: ApprovalSubjectType | 'all') => {
    setSubject(value)
    setLimit(PAGE_SIZE)
  }

  const approveAll = async () => {
    const approvalIds = approvableAtOnce.filter((item) => item.source === 'approval').map((item) => item.id)
    const roleChangeIds = approvableAtOnce.filter((item) => item.source === 'mapping-review').map((item) => item.id)
    const total = approvalIds.length + roleChangeIds.length
    if (total === 0) return

    const answeredYes = await confirm(approveAllQuestion(total))
    if (!answeredYes) {
      // Radix gives focus back to a dialog's trigger only, and this one has none (hooks/use-return-focus.ts): it goes back to the button that asked once the dialog is gone.
      window.setTimeout(() => {
        const button = approveAllButton.current
        if (button && button.isConnected && !button.disabled) button.focus()
      }, 0)
      return
    }

    clearAllMessages()
    // The two kinds go to their own endpoints, one after the other; if the first is refused the second is not sent (nothing half-done behind a refusal the person is reading).
    const approved = approvalIds.length > 0 ? await bulkApprove(approvalIds) : { ok: true }
    if (approved.ok && roleChangeIds.length > 0) await roleChanges.approveMany(roleChangeIds)
    // After a yes the button cannot take the focus back: it is disabled while the request runs and stays disabled when nothing is left to approve. The focus goes to the result instead
    // (it is announced, and stays on screen until dismissed), so a keyboard or screen-reader user lands on what happened.
    window.setTimeout(() => resultBanner.current?.focus(), 0)
  }

  const decideOne = (item: ApprovalRequest, decision: 'approve' | 'reject', reason?: string) => {
    if (item.source === 'mapping-review') {
      clearMessages()
      return roleChanges.decide(item.id, decision, reason)
    }
    roleChanges.clear()
    return decide(item.id, decision, reason)
  }

  const confirmReject = async () => {
    // Sending back needs a reason (the server refuses an empty one too).
    if (!rejecting || note.trim() === '') return
    const result = await decideOne(rejecting, 'reject', note.trim())
    if (result.ok) {
      setRejecting(null)
      setNote('')
    }
  }

  const shown = items.slice(0, limit)
  const waitingWord = STATUS_WORDS[status].toLowerCase()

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

      <p className="text-sm text-muted-foreground" data-testid="queue-intro">
        Competencies, frameworks and changes to a role&rsquo;s requirements wait here until someone approves them or sends them back.
      </p>

      {/* Status + kind filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Status" className="flex rounded-lg bg-muted p-1">
            {STATUSES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => chooseStatus(value)}
                className={cn(
                  'rounded-md px-3 py-1 text-sm font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  status === value ? 'bg-background text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {STATUS_WORDS[value]} ({counts[value]})
              </button>
            ))}
          </div>

          <div role="group" aria-label="Kind of request" className="flex flex-wrap gap-2">
            {FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={subject === filter.value}
                onClick={() => chooseSubject(filter.value)}
                className={cn(
                  'rounded-lg px-3 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
            disabled={saving || approvableAtOnce.length === 0}
            onClick={() => {
              void approveAll()
            }}
            className="h-9 gap-2"
          >
            <ListChecks className="h-4 w-4" aria-hidden="true" /> Approve all ({approvableAtOnce.length})
          </Button>
        ) : (
          <p data-testid="read-only-queue-note" className="max-w-md text-xs text-muted-foreground">
            {READ_ONLY_QUEUE_NOTE}
          </p>
        )}
      </div>

      {(message || failure) && (
        <div
          ref={resultBanner}
          data-testid="queue-result"
          role={failure ? 'alert' : 'status'}
          tabIndex={-1}
          className={cn(
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
            failure
              ? 'border-destructive/30 bg-destructive/5 text-destructive'
              : 'border-border bg-muted/40 text-foreground',
          )}
        >
          <span>{failure || message}</span>
          <button type="button" onClick={clearAllMessages} className="rounded-sm text-xs font-medium underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Dismiss
          </button>
        </div>
      )}

      {error ? (
        <ErrorState title="Couldn't load the approval queue" description={error} retry={retry} />
      ) : loading ? (
        <div role="status" aria-label="Loading requests…" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          className="border-0"
          icon={<ListChecks className="h-10 w-10" aria-hidden="true" />}
          title={`Nothing ${waitingWord}`}
          description={
            status === 'pending'
              ? 'Competencies, frameworks and role requirement changes submitted for approval land here.'
              : status === 'approved'
                ? 'Nothing has been approved yet.'
                : 'Nothing has been sent back.'
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((item) => {
              const meta = SUBJECT_META[item.subject_type]
              const isRoleChange = item.source === 'mapping-review'
              const detail = isRoleChange ? roleChangeDetails[item.id] : undefined
              const canAct = item.status === 'pending'
              // The link goes to the real screen, or is not shown when this person's profile cannot see it (see lib/competency/approval-record-link.ts). It is drawn on a PENDING card too:
              // a reviewer has to be able to look at what they are approving before they decide. A role requirement change opens the requirements (its old "Review in Role Mapping" button led to
              // the tab these cards replace).
              const destination = isRoleChange ? ROLE_REQUIREMENTS_DESTINATION : recordDestination(item)
              const href = recordHref(destination, resolveAccessLink)
              // A rejected request's note is shown in full and labelled "Note", not "Reason": the row carries ONE note field, and the server keeps the submitter's note when the reviewer gave none
              // (ApprovalController::update, `$request->input('note') ?: $approval->note`; rejections before 5 Dec 2026 needed no reason), so the data cannot say whose words it is.
              const sentBackNote = item.status === 'rejected' ? item.note : null
              const chain = detail?.approval?.pending ? detail.approval : null

              return (
                <div
                  key={`${item.source}-${item.id}`}
                  data-testid={`request-${item.source}-${item.id}`}
                  className="flex flex-col rounded-xl border border-border bg-background p-4"
                >
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-medium text-foreground">
                        {item.subject_name || 'Untitled'}
                      </h3>
                      <p className="text-xs text-muted-foreground" data-testid="request-kind">
                        {meta?.label ?? item.subject_type}
                        {detail?.department ? ` · ${detail.department}` : ''}
                      </p>
                    </div>
                    <StatusBadge status={item.status} label={STATUS_WORDS[item.status] ?? item.status} size="sm" />
                  </div>

                  {canAct && meta && <p className="mb-3 text-xs text-muted-foreground">{meta.help}</p>}
                  {chain && (
                    <p className="mb-3 text-xs text-muted-foreground" data-testid="request-chain">
                      Waiting for {chain.step_name || chain.approver_role || 'approval'}
                      {chain.of ? ` (step ${chain.step} of ${chain.of})` : ''}
                    </p>
                  )}

                  <div className="mb-4 flex-1 space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Submitted by</span>
                      <span className="truncate font-medium text-foreground">{item.submitted_by_name || 'System'}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Submitted</span>
                      <span className="font-medium tabular-nums text-foreground">{item.submitted_at || '—'}</span>
                    </div>
                    {item.changes_count !== null && (
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Changes</span>
                        <span className="font-medium tabular-nums text-foreground">{competenciesOf(item.changes_count)}</span>
                      </div>
                    )}
                    {item.reviewer_name && (
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Reviewed by</span>
                        <span className="truncate font-medium text-foreground">{item.reviewer_name}</span>
                      </div>
                    )}
                    {sentBackNote ? (
                      <div data-testid="rejected-note" className="pt-1">
                        <p className="text-xs font-medium text-foreground">Note</p>
                        <p className="break-words text-xs text-foreground">{sentBackNote}</p>
                      </div>
                    ) : (
                      item.note && item.status !== 'rejected' && <p className="pt-1 text-xs text-muted-foreground">“{item.note}”</p>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    {canAct && mayDecide && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          disabled={saving}
                          onClick={() => {
                            void decideOne(item, 'approve')
                          }}
                          className="flex-1 gap-2"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" /> Approve
                        </Button>
                        <Button
                          variant="outline"
                          disabled={saving}
                          onClick={() => {
                            clearAllMessages()
                            setNote('')
                            setRejecting(item)
                          }}
                          className="flex-1 gap-2 text-destructive hover:text-destructive"
                        >
                          <X className="h-4 w-4" aria-hidden="true" /> Send back
                        </Button>
                      </div>
                    )}
                    {href && (
                      <Button variant="outline" onClick={() => router.push(href)} className="w-full gap-2">
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        {destination?.label}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          {items.length > shown.length && (
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted-foreground tabular-nums" data-testid="queue-count">Showing {shown.length} of {items.length}</p>
              <Button variant="outline" size="sm" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, items.length - shown.length)} more
              </Button>
            </div>
          )}
        </>
      )}

      {/* Sending back asks for a reason and will not send without one: the submitter's next move depends on it. */}
      <ApprovalRejectDialog
        open={Boolean(rejecting)}
        subjectName={rejecting?.subject_name ?? null}
        note={note}
        saving={saving}
        error={rejecting ? failure : null}
        description={rejecting?.source === 'mapping-review' ? 'The change is marked as sent back and moves to the Sent back list. You can still read it there. Say what needs to change.' : undefined}
        onNoteChange={setNote}
        onCancel={() => setRejecting(null)}
        onConfirm={confirmReject}
      />

      {confirmDialog}
    </div>
  )
}
