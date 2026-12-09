'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { WorkspaceTask } from '@/types/task-management'

/**
 * SENDING A TASK BACK MUST CARRY ITS REASON (the assignee is shown it, and it is kept on the record), so it is asked for here.
 *
 * Shared by the Approvals rows and the task panel. The answer's failure is shown INSIDE the dialog (it used to land in a banner behind it, out of sight), and the button says it
 * is working while the request runs. The form is its own component so the reason starts empty every time the dialog opens.
 */
export function SendBackDialog({ task, busy, error, onClose, onSubmit }: {
  task: WorkspaceTask | null
  busy: boolean
  error: string
  onClose: () => void
  onSubmit: (reason: string) => void
}) {
  return (
    <Dialog open={!!task} onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send back for rework</DialogTitle>
          <DialogDescription>Why is “{task?.title}” being sent back? The assignee is shown this, and it is kept on the record.</DialogDescription>
        </DialogHeader>
        <SendBackForm busy={busy} error={error} onClose={onClose} onSubmit={onSubmit} />
      </DialogContent>
    </Dialog>
  )
}

function SendBackForm({ busy, error, onClose, onSubmit }: { busy: boolean; error: string; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const [attempted, setAttempted] = useState(false)
  const missing = attempted && !reason.trim()
  return (
    <>
      <textarea
        name="reason" autoComplete="off" value={reason} onChange={(event) => setReason(event.target.value)} aria-label="Reason" aria-invalid={missing} autoFocus
        className={cn('min-h-24 w-full rounded-lg border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/40', missing ? 'border-destructive' : 'border-input')}
      />
      {missing && <p className="text-xs text-red-700 dark:text-red-300">A reason is needed before a task goes back.</p>}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={busy} onClick={() => { setAttempted(true); if (reason.trim()) onSubmit(reason.trim()) }}>{busy ? 'Sending back…' : 'Send back'}</Button>
      </div>
    </>
  )
}
