'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * REJECTING A CREDENTIAL ASKS WHY (PL4a, 7 Dec 2026).
 *
 * A person can now submit their own credential for HR to verify. When HR rejects it the person reads the reason on their own page, so a rejection with no word is a dead end for
 * them. The server keeps the reason as a dated line in the credential's notes (no column) and accepts a rejection without one, so an older screen still works; this screen asks.
 * Props-only, so it is tested without a server.
 */
export const REASON_MAX = 500

export interface CredentialRejectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** How many credentials are being rejected (1 from a row or the panel, more from the bulk menu). */
  count: number
  saving: boolean
  onSubmit: (reason: string) => Promise<{ ok: boolean; message: string }>
}

export function CredentialRejectDialog({ open, onOpenChange, count, saving, onSubmit }: CredentialRejectDialogProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Start empty every time the dialog opens. Derived during render (not in an effect), like the other dialogs of this screen.
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setReason('')
      setError(null)
    }
  }

  const many = count > 1

  const submit = async () => {
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('Say why, so the person can fix it.')
      return
    }
    if (trimmed.length > REASON_MAX) {
      setError(`Keep the reason to ${REASON_MAX} characters or fewer.`)
      return
    }
    const result = await onSubmit(trimmed)
    if (result.ok) {
      onOpenChange(false)
    } else {
      setError(result.message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="reject-dialog">
        <DialogHeader>
          <DialogTitle>{many ? `Reject ${count} credentials` : 'Reject this credential'}</DialogTitle>
          <DialogDescription>
            {many
              ? 'Each person sees this reason on their own My Certifications page. A rejected credential can no longer be changed by the person; they add it again with the right details.'
              : 'The person sees this reason on their own My Certifications page. A rejected credential can no longer be changed by the person; they add it again with the right details.'}
          </DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="reject-reason" className="text-xs font-semibold text-muted-foreground">Reason *</label>
          <Textarea
            id="reject-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="e.g. The certificate belongs to a different person."
            className="mt-1"
          />
          <p className="mt-1 text-xs text-muted-foreground">{reason.length} of {REASON_MAX} characters</p>
        </div>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={saving}>
            {saving ? 'Rejecting...' : many ? `Reject ${count}` : 'Reject'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
