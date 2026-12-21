'use client'

import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export type ManualAction = 'skip' | 'acknowledge'

const WORDS: Record<ManualAction, { title: string; description: string; noteLabel: string; confirm: string }> = {
  skip: {
    title: 'Skip this step?',
    description: 'It will not count toward the progress, and it stays on the list so you can bring it back.',
    noteLabel: 'Reason (optional)',
    confirm: 'Skip step',
  },
  acknowledge: {
    title: 'Mark this step as done?',
    description: 'Nothing can be checked automatically for this step, so the page goes by your word.',
    noteLabel: 'Note (optional)',
    confirm: 'Mark as done',
  },
}

/**
 * Asks before a step is skipped or marked done by hand, with an optional note. It stays open when the server refuses, and shows the server's own sentence, so the person can
 * change their mind or try again; nothing on the page changes until the server has said yes (the step is then read again, never edited here).
 */
export function StepActionDialog({ mode, stepTitle, busy, error, onCancel, onConfirm }: {
  mode: ManualAction
  stepTitle: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (note: string) => void
}) {
  const [note, setNote] = useState('')
  const noteId = useId()
  const words = WORDS[mode]

  return (
    <AlertDialog open onOpenChange={(next) => { if (!next && !busy) onCancel() }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{words.title}</AlertDialogTitle>
          <AlertDialogDescription>{`${stepTitle}. ${words.description}`}</AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-2">
          <Label htmlFor={noteId}>{words.noteLabel}</Label>
          <Textarea
            id={noteId}
            name="note"
            autoComplete="off"
            maxLength={255}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={busy}
            className="min-h-20"
          />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-2">
          <AlertDialogCancel asChild>
            <Button variant="outline" className="min-h-10 w-full sm:w-auto" disabled={busy}>Cancel</Button>
          </AlertDialogCancel>
          <Button className="min-h-10 w-full sm:w-auto" disabled={busy} onClick={() => onConfirm(note)}>
            {busy ? 'Working…' : words.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
