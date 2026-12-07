'use client'

import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  HOW_A_PLAN_CLOSES,
  NOT_YOURS_TO_CLOSE,
  REASON_MAX,
  RE_MEASURE_SENTENCE,
  closePayload,
  closeReasonProblem,
  closingView,
  verdictWord,
  type ClosingFacts,
} from '@/lib/competency/plan-closing'

/**
 * The closing block of the plan detail (PL2b, 7 Dec 2026): "All actions are done. Re-measure to close this plan.", a Close plan action that shows the capability's own word when it is
 * refused, and - for a people manager or HR - a "Close with a reason" dialog.
 *
 * Props only - the plan detail panel owns the data and the call - so each state is rendered and tested without a server. What is drawn comes from the server's own `closing` answer for
 * this caller (lib/competency/plan-closing.ts); the server stays the authority and its own sentence is what is shown when it refuses. For a plan of an organisation that has not
 * switched the rule on, or an older back end that sends no `closing`, this draws nothing.
 */

interface CloseOutcome {
  ok: boolean
  message: string
  /** The capability's word when the refusal was about the capability (gap, unmeasured, no_target, unverified, stale); null for any other refusal. */
  verdict: string | null
}

interface PlanClosingBlockProps {
  plan: ClosingFacts
  /** Disables the buttons while a call is in flight. */
  saving: boolean
  /** The close call. Resolves with the server's own sentence when it refuses. */
  onClose: (payload: { reason?: string }) => Promise<CloseOutcome>
}

export function PlanClosingBlock({ plan, saving, onClose }: PlanClosingBlockProps) {
  const view = closingView(plan)

  const [refusal, setRefusal] = useState<{ message: string; verdict: string | null } | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!view.visible) return null

  const closeDialog = () => {
    setDialogOpen(false)
    setReason('')
    setTouched(false)
    setError(null)
  }

  const closeNow = async () => {
    setBusy(true)
    setRefusal(null)
    const result = await onClose(closePayload(''))
    setBusy(false)
    if (!result.ok) setRefusal({ message: result.message, verdict: result.verdict })
  }

  const closeWithReason = async () => {
    setTouched(true)
    if (closeReasonProblem(reason) !== null) return
    setBusy(true)
    setError(null)
    const result = await onClose(closePayload(reason))
    setBusy(false)
    if (result.ok) {
      closeDialog()
      setRefusal(null)
    } else {
      setError(result.message)
    }
  }

  const problem = touched || reason.length > REASON_MAX ? closeReasonProblem(reason) : null
  const disabled = saving || busy

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3" data-testid="plan-closing">
      <p className="text-[10px] font-bold uppercase text-muted-foreground">Closing</p>

      <p className="text-xs font-medium text-foreground">{view.awaiting ? RE_MEASURE_SENTENCE : HOW_A_PLAN_CLOSES}</p>
      {view.awaiting && !view.canClose && <p className="text-xs text-muted-foreground">{NOT_YOURS_TO_CLOSE}</p>}

      {view.canClose && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-8" disabled={disabled} onClick={closeNow}>
            Close plan
          </Button>
          {view.canOverride && refusal?.verdict && (
            <Button size="sm" variant="outline" className="h-8" disabled={disabled} onClick={() => setDialogOpen(true)}>
              Close with a reason
            </Button>
          )}
        </div>
      )}

      {refusal && (
        <div role="alert" className="flex flex-col gap-0.5 text-xs">
          {refusal.verdict && <p className="font-bold text-foreground">{verdictWord(refusal.verdict)}</p>}
          <p className="font-medium text-destructive">{refusal.message}</p>
          {view.canOverride && refusal.verdict && (
            <p className="text-muted-foreground">You can still close it with a reason. The reason is kept in the plan&apos;s history.</p>
          )}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => (open ? setDialogOpen(true) : closeDialog())}>
        <DialogContent className="max-w-md p-0 gap-0 rounded-2xl overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
            <DialogTitle className="text-lg font-bold text-foreground">Close this plan with a reason</DialogTitle>
            <DialogDescription>
              The capability does not show the gap as met. Say why you are closing the plan anyway. The reason is kept in the plan&apos;s history.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 p-6">
            <label htmlFor="plan-close-reason" className="text-sm font-semibold text-foreground">
              Reason<span className="text-destructive"> *</span>
            </label>
            <Textarea
              id="plan-close-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="For example: the person moved to another team, so this gap no longer applies."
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
            <Button onClick={closeWithReason} disabled={disabled}>
              Close plan with this reason
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
