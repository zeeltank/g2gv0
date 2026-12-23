'use client'

/**
 * The pieces the three bulk dialogs (recruiter, tags, e-mail) share, so each reads the same: the frame, the refusal of a selection that cannot be used, the
 * sentence for a failure, the Retry state of a list, and the list of candidates that were left alone.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { candidatesIn, type BulkChange, type BulkFailure } from '@/services/talent/recruitment-bulk'

/** One ticked candidate, as the dialogs need them: the name to print and the tags to offer for removal. Never a bare id on screen. */
export interface BulkCandidate {
  id: string
  name: string
  tags: string[]
}

export interface BulkDialogProps {
  /** The ticked candidates. The dialog is drawn only while the person wants it, so it starts fresh each time. */
  candidates: BulkCandidate[]
  onClose: () => void
  /** Where focus goes when the dialog closes: the bar button that opened it (hooks/use-return-focus.ts). Radix only knows a trigger, and this dialog is opened from state. */
  onCloseAutoFocus?: (event: Event) => void
}

export function BulkDialogFrame({
  title,
  description,
  busy = false,
  onClose,
  onCloseAutoFocus,
  children,
  footer,
}: {
  title: string
  description: React.ReactNode
  /** While a request is on its way the dialog cannot be dismissed: the answer would have nowhere to go. */
  busy?: boolean
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
  children: React.ReactNode
  footer: React.ReactNode
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader className="mb-0">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">{children}</div>
        <DialogFooter className="mt-0 flex-wrap">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A selection that cannot start the action (nobody ticked, or too many): a sentence and a Close button, and nothing was asked of the server. */
export function BulkRefusal({ title, sentence, onClose, onCloseAutoFocus }: { title: string; sentence: string; onClose: () => void; onCloseAutoFocus?: (event: Event) => void }) {
  return (
    <BulkDialogFrame
      title={title}
      description="This cannot be started yet."
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      }
    >
      <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        {sentence}
      </p>
    </BulkDialogFrame>
  )
}

/** A refusal of the request (422) that belongs beside one of the dialog's boxes: which box, and the sentence to print there. */
export type FieldRule = { field: string; sentence: string } | null

/**
 * Which box a 422 is about.
 *
 * The server answers a 422 with ONE plain sentence and no field name (`{ status: 0, message }`), so the dialog reads the sentence: `classify` says which of its
 * boxes (`handled`) the sentence is about, or null when it is about something else (the number of candidates, say), which is then printed as a general failure.
 * A server that does name the field (a Laravel `errors` map: `add.0`, `subject`) is believed first.
 */
export function fieldRule(failure: BulkFailure | null, handled: readonly string[], classify: (sentence: string) => string | null): FieldRule {
  if (!failure || failure.kind !== 'rule') return null
  const named = Object.entries(failure.fields)
  if (named.length > 0) {
    const found = named.find(([key]) => handled.includes(key.split('.')[0]))
    return found ? { field: found[0].split('.')[0], sentence: found[1] } : null
  }
  const field = classify(failure.message)
  return field !== null && handled.includes(field) ? { field, sentence: failure.message } : null
}

/** The sentence a failed action shows at the top of the dialog, or null when it is shown beside the box it is about (`rule`). */
export function failureSentence(failure: BulkFailure | null, options: { refused: string; rule: FieldRule; unsureNote?: string }): string | null {
  if (!failure) return null
  if (failure.kind === 'refused') return options.refused
  if (options.rule) return null
  return failure.unsure && options.unsureNote ? `${failure.message} ${options.unsureNote}` : failure.message
}

export function FailureAlert({ sentence }: { sentence: string | null }) {
  if (!sentence) return null
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {sentence}
    </p>
  )
}

/** A list that could not be loaded: what failed, and Retry, except for a refusal (asking again cannot change a 403). */
export function LoadFailure({ failure, what, refused, onRetry }: { failure: BulkFailure; what: string; refused: string; onRetry: () => void }) {
  const denied = failure.kind === 'refused'
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      <span>{denied ? refused : `${what} ${failure.message}`}</span>
      {!denied && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}

/** The people an action left as they were, by name, with the server's reason in its own words. */
export function SkippedList({ change, candidates }: { change: BulkChange; candidates: BulkCandidate[] }) {
  if (change.skipped.length === 0) return null
  const nameOf = (id: number) => candidates.find((candidate) => candidate.id === String(id))?.name ?? 'A candidate'
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-foreground">Left as they were ({change.skipped.length})</p>
      <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
        {change.skipped.map((skip, index) => (
          <li key={`${skip.application_id}-${index}`}>
            <span className="font-medium text-foreground">{nameOf(skip.application_id)}</span>
            {`: ${skip.reason}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The answer to an assign or a tag change, in words. */
export function ChangeResult({ sentence, change, candidates }: { sentence: string; change: BulkChange; candidates: BulkCandidate[] }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="text-sm text-foreground">{change.updated === 0 ? 'Nothing was changed.' : sentence}</p>
      <SkippedList change={change} candidates={candidates} />
    </div>
  )
}

/** "3 candidates selected." for the line under a dialog title. */
export const selectedSentence = (count: number) => `${candidatesIn(count)} selected.`
