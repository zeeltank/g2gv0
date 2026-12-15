'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export interface ApprovalRejectDialogProps {
  open: boolean
  subjectName: string | null
  note: string
  saving: boolean
  /** The server's refusal, shown where the person is looking (the page behind the dialog is dimmed). */
  error?: string | null
  /** What happens when it is sent back, when that is not the usual "it returns to whoever submitted it" (a role requirement change is only marked as sent back). */
  description?: string
  onNoteChange: (value: string) => void
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Sending back asks for a reason, and will not send without one (FO10, DEC6 = A): the submitter's next move depends on it, and the server refuses an empty reason too (422).
 * "Send back" is the plain word for what the server calls a rejection (15 Dec 2026): nothing is destroyed or archived, the request returns to whoever submitted it.
 * Props only, so the rule is tested on the real dialog without the queue, the router or a login.
 */
export function ApprovalRejectDialog({ open, subjectName, note, saving, error, description, onNoteChange, onCancel, onConfirm }: ApprovalRejectDialogProps) {
  const missing = note.trim() === ''

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Send back “{subjectName}”?</DialogTitle>
          <DialogDescription>
            {description ?? 'It stays unpublished and returns to whoever submitted it. Say what they need to change.'}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <Input
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder="Reason for sending it back…"
            aria-label="Reason for sending it back"
            aria-required="true"
            className="bg-background"
          />
          <p className="text-xs text-muted-foreground">{missing ? 'A reason is required.' : ' '}</p>
          {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={saving || missing}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {saving ? 'Sending back…' : 'Send back'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
