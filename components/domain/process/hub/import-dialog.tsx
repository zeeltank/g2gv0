'use client'

import { useEffect, useId, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { previewImport } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { plural, stepTypeLabel } from '@/lib/process/labels'
import type { ImportPreview } from '@/lib/process/types'
import { Glyph } from '../glyph'
import { Notice } from '../notice'
import { TEXT_DANGER } from '../tone'

export const IMPORT_DELAY_MS = 400

interface Answered {
  text: string
  scope: string
  preview: ImportPreview | null
  error: string | null
}

/**
 * "Paste a list": the way a written list of steps becomes a process.
 *
 * What a person pastes is read by the server, and what comes back is shown as it was read: each step in order, and, for every line that could not be used, the number of
 * the line, what it said and what to do about it. Nothing is hidden or guessed: a line that was not read as a step is on the screen, not quietly missing from the process.
 * A line the server read with a caveat (`note`: a tag it took for another, a name it had to cut) was read, so it is not counted among the lines not read; the caveat is shown
 * apart, in a quiet notice, so the person can check it was what they meant. The reading is repeated a moment after typing stops. Pressing "Open in the editor" makes the
 * process and opens it, with the steps that were read.
 */
export function ImportDialog({
  open,
  onClose,
  source,
  onSourceChange,
  name,
  onNameChange,
  where,
  scope,
  blocked,
  busy,
  error,
  onOpenEditor,
  delayMs = IMPORT_DELAY_MS,
}: {
  open: boolean
  onClose: () => void
  source: string
  onSourceChange: (text: string) => void
  name: string
  onNameChange: (name: string) => void
  /** Where the process will belong, in words. */
  where: string
  /** What the reader needs to know about the place (`scope_type`, `department_id`). */
  scope: { scope_type?: string; department_id?: number }
  /** Why the button cannot be pressed yet when it is not the list's fault (no place chosen). */
  blocked: string | null
  busy: boolean
  error: string | null
  onOpenEditor: () => void
  delayMs?: number
}) {
  const listId = useId()
  const nameId = useId()
  const [answered, setAnswered] = useState<Answered | null>(null)
  const text = source.trim()
  const scopeKey = JSON.stringify(scope)

  useEffect(() => {
    if (!open || text === '') return
    let cancelled = false

    const timer = setTimeout(() => {
      previewImport(text, scope)
        .then((preview) => {
          if (!cancelled) setAnswered({ text, scope: scopeKey, preview, error: null })
        })
        .catch((cause: unknown) => {
          if (!cancelled) setAnswered({ text, scope: scopeKey, preview: null, error: messageOf(cause, 'The list could not be read.') })
        })
    }, delayMs)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // `scope` is an object made fresh on every render; `scopeKey` is what says it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, text, scopeKey, delayMs])

  const current = answered && answered.text === text && answered.scope === scopeKey ? answered : null
  const reading = text !== '' && current === null
  const steps = current?.preview?.steps ?? []
  const issues = (current?.preview?.issues ?? []).filter((issue) => issue.severity === 'problem')
  const notes = (current?.preview?.issues ?? []).filter((issue) => issue.severity === 'note')
  const nameMissing = name.trim() === ''
  const reason = nameMissing ? 'Give the process a name' : blocked

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Paste a list</DialogTitle>
          <DialogDescription>One step on each line. Put who does it in brackets at the end, and mark a sign-off with [approval].</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={nameId} className="text-sm font-medium text-foreground">
              Name of the process
            </label>
            <Input id={nameId} autoComplete="off" value={name} maxLength={191} onChange={(event) => onNameChange(event.target.value)} placeholder="For example, Onboard a new joiner" />
            {where ? <p className="text-xs text-muted-foreground">It will belong to {where}.</p> : null}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor={listId} className="text-sm font-medium text-foreground">
              Your list
            </label>
            <Textarea
              id={listId}
              rows={8}
              value={source}
              onChange={(event) => onSourceChange(event.target.value)}
              placeholder={'1. Collect the signed contract (HR)\n2. Set up a laptop (IT)\n3. [approval] Approve the seat (Facilities head)'}
              spellCheck={false}
              className="font-mono text-xs"
            />
          </div>

          <div aria-live="polite" className="min-h-6">
            {reading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
                Reading your list…
              </p>
            ) : null}

            {current?.error ? (
              <p role="alert" className={`text-sm ${TEXT_DANGER}`}>
                {current.error}
              </p>
            ) : null}

            {current?.preview ? (
              <div className="grid gap-3">
                <p className="text-sm font-medium text-foreground">
                  {steps.length === 0 ? 'No steps could be read yet' : `${plural(steps.length, 'step')} read`}
                  {issues.length > 0 ? <span className="font-normal text-muted-foreground">{`, ${plural(issues.length, 'line')} not read`}</span> : null}
                </p>

                {steps.length > 0 ? (
                  <ol className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3">
                    {steps.map((step, index) => (
                      <li key={`${index}-${step.title}`} className="flex gap-2 text-sm">
                        <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                        <span className="min-w-0 flex-1 break-words text-foreground">
                          {step.title}
                          {step.step_type !== 'task' ? <span className="text-muted-foreground">{` · ${stepTypeLabel(step.step_type)}`}</span> : null}
                          {step.actor_hint ? <span className="text-muted-foreground">{` · ${step.actor_hint}`}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}

                {issues.length > 0 ? (
                  <ul className="space-y-1.5 rounded-lg border border-warning/40 bg-warning/5 p-3">
                    {issues.map((issue) => (
                      <li key={`${issue.line}-${issue.message}`} className="flex items-start gap-2 text-sm text-foreground">
                        <Glyph icon={AlertTriangle} className="mt-0.5 text-warning" />
                        <span className="min-w-0">
                          <span className="font-medium tabular-nums">Line {issue.line}</span>
                          {issue.text ? <span className="break-words text-muted-foreground">{` “${issue.text}”`}</span> : null}
                          <span>{`: ${issue.message}`}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {notes.length > 0 ? (
                  <Notice tone="info">
                    <ul className="space-y-1.5">
                      {notes.map((note) => (
                        <li key={`${note.line}-${note.message}`}>
                          <span className="font-medium tabular-nums">Line {note.line}</span>
                          {note.text ? <span className="break-words text-muted-foreground">{` “${note.text}”`}</span> : null}
                          <span>{`: ${note.message}`}</span>
                        </li>
                      ))}
                    </ul>
                  </Notice>
                ) : null}
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="button" onClick={onOpenEditor} disabled={busy || steps.length === 0 || reason !== null} title={steps.length > 0 && reason ? reason : undefined} className="w-full sm:w-auto">
            {busy ? 'Opening…' : 'Open in the editor'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
