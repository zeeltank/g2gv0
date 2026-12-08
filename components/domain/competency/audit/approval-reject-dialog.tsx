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
  onNoteChange: (value: string) => void
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Reject asks for a reason, and will not send without one (FO10, DEC6 = A): the submitter's next move depends on it, and the server refuses an empty reason too (422).
 * Props only, so the rule is tested on the real dialog without the queue, the router or a login.
 */
export function ApprovalRejectDialog({ open, subjectName, note, saving, error, onNoteChange, onCancel, onConfirm }: ApprovalRejectDialogProps) {
  const missing = note.trim() === ''

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Reject “{subjectName}”?</DialogTitle>
          <DialogDescription>
            It stays unpublished and returns to whoever submitted it. Say what they need to change.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Input
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder="Reason for rejecting"
            aria-label="Reason for rejecting"
            aria-required="true"
            className="bg-background"
          />
          <p className="text-xs text-muted-foreground">{missing ? 'A reason is required.' : ' '}</p>
          {error && <p className="text-xs font-medium text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={saving} className="font-bold">
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={saving || missing}
            className="bg-destructive font-bold text-destructive-foreground hover:bg-destructive/90"
          >
            {saving ? 'Rejecting…' : 'Reject'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
