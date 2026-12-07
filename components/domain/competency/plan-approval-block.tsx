'use client'

import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  REASON_MAX,
  approvalChip,
  decisionButtons,
  decisionPayload,
  reasonProblem,
  type PlanApprovalFacts,
  type PlanViewer,
  type TickRule,
} from '@/lib/competency/plan-approval'

/**
 * The approval block of the plan detail, and the status control of an action (PL2a, 7 Dec 2026; owner decision DEC20).
 *
 * Props only - the plan detail panel owns the data and the calls - so each state is rendered and tested without a server. Which buttons appear is decided by the pure
 * rules in lib/competency/plan-approval.ts, which mirror the server's; the server stays the authority and its own sentence is shown when it refuses.
 */

interface MutationResult {
  ok: boolean
  message: string
}

interface PlanApprovalBlockProps {
  plan: PlanApprovalFacts
  viewer: PlanViewer
  /** Disables the buttons while a call is in flight. */
  saving: boolean
  /** The approval call. Resolves with the server's own message when it refuses. */
  onDecide: (payload: { decision: 'approve' | 'reject'; reason?: string }) => Promise<MutationResult>
}

export function PlanApprovalBlock({ plan, viewer, saving, onDecide }: PlanApprovalBlockProps) {
  const chip = approvalChip(plan)
  const buttons = decisionButtons(plan, viewer)

  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const closeDialog = () => {
    setRejecting(false)
    setReason('')
    setTouched(false)
    setError(null)
  }

  const approve = async () => {
    setBusy(true)
    setError(null)
    const result = await onDecide(decisionPayload('approve', ''))
    setBusy(false)
    if (!result.ok) setError(result.message)
  }

  const reject = async () => {
    setTouched(true)
    if (reasonProblem(reason) !== null) return
    setBusy(true)
    setError(null)
    const result = await onDecide(decisionPayload('reject', reason))
    setBusy(false)
    if (result.ok) closeDialog()
    else setError(result.message)
  }

  const problem = touched || reason.length > REASON_MAX ? reasonProblem(reason) : null
  const disabled = saving || busy

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3" data-testid="plan-approval">
      <p className="text-[10px] font-bold uppercase text-muted-foreground">Approval</p>

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge variant={chip.tone} label={chip.label} className="h-auto whitespace-normal text-left" />

        {buttons.approve && (
          <Button size="sm" className="h-8" disabled={disabled} onClick={approve}>
            Approve
          </Button>
        )}
        {buttons.reject && (
          <Button size="sm" variant="outline" className="h-8" disabled={disabled} onClick={() => setRejecting(true)}>
            Reject
          </Button>
        )}
      </div>

      {error && !rejecting && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}

      <Dialog open={rejecting} onOpenChange={(open) => (open ? setRejecting(true) : closeDialog())}>
        <DialogContent className="max-w-md p-0 gap-0 rounded-2xl overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
            <DialogTitle className="text-lg font-bold text-foreground">Reject this plan</DialogTitle>
            <DialogDescription>Say why. The reason is kept with the decision and shown on the plan.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 p-6">
            <label htmlFor="plan-reject-reason" className="text-sm font-semibold text-foreground">
              Reason<span className="text-destructive"> *</span>
            </label>
            <Textarea
              id="plan-reject-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="For example: too broad, narrow it to one competency."
              aria-invalid={problem !== null}
              className="min-h-[100px] bg-background border-border"
            />
            <div className="flex items-start justify-between gap-3">
              <p role={problem ? 'alert' : undefined} className="text-xs font-medium text-destructive">
                {problem ?? error ?? ''}
              </p>
              <p className="shrink-0 text-xs text-muted-foreground">
                {reason.trim().length} / {REASON_MAX}
              </p>
            </div>
          </div>

          <DialogFooter className="p-6 pt-4 border-t border-primary/5 bg-muted/10 m-0">
            <Button variant="outline" onClick={closeDialog} disabled={disabled}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={reject} disabled={disabled}>
              Reject plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const ACTION_STATUSES = [
  { label: 'Pending', value: 'pending' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
  { label: 'Blocked', value: 'blocked' },
]

interface PlanActionStatusProps {
  /** The action's title: names the control for a screen reader. */
  title: string
  status: string
  rule: TickRule
  saving: boolean
  onChange: (status: string) => void
}

/**
 * The status control of one action for the plan's own person: a list of the four statuses, enabled when the server would allow the change. When it would not, the control is
 * shown disabled and says why in its tooltip (the one sentence is also printed once above the list by the panel).
 */
export function PlanActionStatus({ title, status, rule, saving, onChange }: PlanActionStatusProps) {
  return (
    <div title={rule.allowed ? undefined : (rule.reason ?? undefined)} className="w-full shrink-0 sm:w-36">
      <Select
        aria-label={`Status of ${title}`}
        value={status}
        onChange={onChange}
        options={ACTION_STATUSES}
        disabled={!rule.allowed || saving}
        className="h-8 bg-background border-border"
      />
    </div>
  )
}
