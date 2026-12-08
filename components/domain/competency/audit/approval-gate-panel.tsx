'use client'

import { useState } from 'react'
import { ListChecks } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { ApprovalGateSettings, ApproveExistingPreview } from '@/services/competency'

export interface ApprovalGatePanelProps {
  settings: ApprovalGateSettings
  /** May this person change the switches and approve existing competencies? Otherwise they are shown, disabled. */
  canEdit: boolean
  saving: boolean
  /** What "Approve existing" would do; null while it is not known. */
  preview: ApproveExistingPreview | null
  /** The answer of the last action, shown where the person is looking. */
  message?: string | null
  error?: string | null
  onSetSwitch: (key: keyof ApprovalGateSettings, value: boolean) => void
  onApproveExisting: () => void
}

const plural = (count: number) => (count === 1 ? 'competency' : 'competencies')

/**
 * The two approval switches and "Approve existing", for the header of the Approvals tab (FO10, DEC6 = A, 5 Dec 2026).
 *
 * Props only, so the real panel is tested with the shapes the back end sends and without the queue, a router or a login. Both switches start at today's behaviour (the gate off, people
 * allowed to approve what they submitted), so an organisation sees nothing change until somebody turns one.
 */
export function ApprovalGatePanel({ settings, canEdit, saving, preview, message, error, onSetSwitch, onApproveExisting }: ApprovalGatePanelProps) {
  const [confirming, setConfirming] = useState(false)
  const waiting = preview?.would_approve ?? 0

  return (
    <section aria-label="Approval rules" className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
      <h2 className="text-sm font-bold text-foreground">Approval rules</h2>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex items-start gap-3">
          <Switch
            checked={settings.gate_on}
            disabled={!canEdit || saving}
            onChange={(event) => onSetSwitch('gate_on', event.target.checked)}
            className="mt-0.5 shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">Only approved competencies can be used</span>
            <span className="block text-xs text-muted-foreground">
              When this is on, a competency that is not approved is not offered when someone picks one, cannot be added to a role requirement, and goes back to approval when it is edited.
              Requirements already saved stay as they are.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <Switch
            checked={settings.self_approval_allowed}
            disabled={!canEdit || saving}
            onChange={(event) => onSetSwitch('self_approval_allowed', event.target.checked)}
            className="mt-0.5 shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">People may approve what they submitted themselves</span>
            <span className="block text-xs text-muted-foreground">Turn this off so that someone else has to approve what you submit.</span>
          </span>
        </label>
      </div>

      {!canEdit && <p className="text-xs text-muted-foreground">Only an administrator or HR can change these.</p>}

      {canEdit && preview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
          {waiting > 0 ? (
            <>
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                {waiting} {plural(waiting)} {waiting === 1 ? 'is' : 'are'} not approved yet ({preview.never_submitted} never submitted, {preview.waiting} waiting for approval).
                Approve what you already use before you switch the gate on, or the pickers will have nothing to offer.
              </p>
              <Button variant="outline" disabled={saving} onClick={() => setConfirming(true)} className="h-9 gap-2 font-semibold">
                <ListChecks className="h-4 w-4" /> Approve existing ({waiting})
              </Button>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              No competencies need approving.
              {preview.held_back_own > 0 ? ` ${preview.held_back_own} you submitted yourself ${preview.held_back_own === 1 ? 'is' : 'are'} left for someone else to approve.` : ''}
            </p>
          )}
        </div>
      )}

      {(message || error) && (
        <p
          className={cn(
            'rounded-lg border px-3 py-2 text-xs font-medium',
            error ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600',
          )}
        >
          {error || message}
        </p>
      )}

      <Dialog open={confirming} onOpenChange={(open) => !open && setConfirming(false)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              Approve {waiting} {plural(waiting)}?
            </DialogTitle>
            <DialogDescription>
              These have never been submitted or are waiting for approval. Each one is approved in your name and recorded in the audit log.
            </DialogDescription>
          </DialogHeader>

          {preview && (
            <div className="flex flex-col gap-2 text-sm text-foreground">
              {preview.sample.length > 0 && (
                <p>
                  {preview.sample.join(', ')}
                  {waiting > preview.sample.length ? ` and ${waiting - preview.sample.length} more.` : '.'}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {preview.left_alone.rejected} rejected and {preview.left_alone.archived} archived are left alone.
                {preview.held_back_own > 0
                  ? ` ${preview.held_back_own} you submitted yourself ${preview.held_back_own === 1 ? 'is' : 'are'} left for someone else to approve.`
                  : ''}
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} className="font-bold">
              Cancel
            </Button>
            <Button
              disabled={saving || waiting === 0}
              onClick={() => {
                setConfirming(false)
                onApproveExisting()
              }}
              className="font-bold"
            >
              Approve {waiting}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
