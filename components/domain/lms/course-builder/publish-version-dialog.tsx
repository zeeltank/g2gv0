'use client'

/**
 * THE PUBLISH DIALOG (S2, 9 Dec 2026, owner decision D1: "the same course gets a version, the learner levels up").
 *
 * Opens only when a material change is being published on a course that already has a version: the lessons or the assessment changed. It asks for two things the server then
 * demands - a change note, and what the new version means for people who already completed the course - and says in plain words, with the number of people, what each answer does.
 *
 * States: ready (note empty, "Leave them as they are" chosen), invalid (the note or the days box is marked and focus goes to the first one), sending (the buttons are held, the
 * Publish button shows a spinner), refused (the server's own sentence, announced as an alert inside the dialog, so it is not behind the overlay), nobody-completed (the choice says it
 * reaches no one). The lesson rule is not asked here: a product card has no lessons by design, and the page never opens this dialog for a first publish.
 *
 * Keyboard: Tab order is note, the three choices (arrow keys move between them, they are native radios), days (only for "Require"), Cancel, Publish. Escape and Cancel close it and
 * return focus to the Publish button on the page (returnFocusRef), because that button is disabled while the course saves and the browser would otherwise drop focus on the page.
 */

import React, { useRef, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  DEFAULT_DUE_DAYS,
  NOTE_MAX,
  assessmentChangedLine,
  completedPeopleLine,
  daysProblem,
  effectChoices,
  noteProblem,
  parseDays,
  type AfterCompletion,
  type CoursePublishFacts,
} from '@/lib/lms/course-versions'
import type { CoursePublishInput } from '@/services/lms'
import { cn } from '@/lib/utils'

export function PublishVersionDialog({
  facts,
  busy,
  error,
  onConfirm,
  onCancel,
  returnFocusRef,
}: {
  /** What publishing would do, from the dry run. The dialog is open exactly while this is set. */
  facts: CoursePublishFacts | null
  busy: boolean
  /** The server's refusal of the last attempt, shown inside the dialog. */
  error: string | null
  onConfirm: (input: CoursePublishInput) => void
  onCancel: () => void
  /** Where focus goes when the dialog closes: the page's Publish button. */
  returnFocusRef?: React.RefObject<HTMLElement | null>
}) {
  return (
    <Dialog open={facts !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100vw-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault()
            returnFocusRef.current.focus()
          }
        }}
      >
        {facts && <PublishForm key={facts.version_next} facts={facts} busy={busy} error={error} onConfirm={onConfirm} onCancel={onCancel} />}
      </DialogContent>
    </Dialog>
  )
}

function PublishForm({
  facts,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  facts: CoursePublishFacts
  busy: boolean
  error: string | null
  onConfirm: (input: CoursePublishInput) => void
  onCancel: () => void
}) {
  const [note, setNote] = useState('')
  const [effect, setEffect] = useState<AfterCompletion>('none')
  const [days, setDays] = useState('')
  const [checked, setChecked] = useState(false)

  const noteRef = useRef<HTMLTextAreaElement>(null)
  const daysRef = useRef<HTMLInputElement>(null)

  const noteError = checked ? noteProblem(note) : null
  const daysError = checked && effect === 'require' ? daysProblem(days) : null
  const shownDays = effect === 'require' ? (parseDays(days) ?? DEFAULT_DUE_DAYS) : DEFAULT_DUE_DAYS
  const choices = effectChoices(facts.completed_learners, shownDays)
  const replaced = assessmentChangedLine(facts.assessment_changed)
  const length = Array.from(note.trim()).length

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return

    setChecked(true)
    if (noteProblem(note)) {
      noteRef.current?.focus()
      return
    }
    if (effect === 'require' && daysProblem(days)) {
      daysRef.current?.focus()
      return
    }

    const dueInDays = effect === 'require' ? parseDays(days) : null
    onConfirm({
      change_note: note.trim(),
      after_completion: effect,
      ...(dueInDays ? { due_in_days: dueInDays } : {}),
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col">
      <DialogHeader className="mb-0 gap-1.5 border-b border-border/60 px-5 py-4 pr-12 text-left">
        <DialogTitle className="text-base leading-snug">
          Publish version <span className="tabular-nums">{facts.version_next}</span>
        </DialogTitle>
        <DialogDescription>
          The lessons or the assessment of this course changed. Say what changed, and what it means for people who already finished it.
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-w-0 flex-col gap-5 px-5 py-5">
        <div className="space-y-1.5">
          <label htmlFor="publish-note" className="text-sm font-medium text-foreground">
            What changed
          </label>
          <Textarea
            id="publish-note"
            ref={noteRef}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={busy}
            rows={3}
            placeholder="For example: added a lesson on the new refund policy"
            aria-invalid={Boolean(noteError)}
            aria-describedby={cn('publish-note-hint', noteError && 'publish-note-error')}
            className="min-h-20 resize-y bg-muted/20"
          />
          <div className="flex items-start justify-between gap-3 text-xs">
            <span id="publish-note-hint" className="text-muted-foreground">
              Learners read this note.
            </span>
            <span className={cn('shrink-0 tabular-nums', length > NOTE_MAX ? 'text-destructive' : 'text-muted-foreground')} aria-live="off">
              {length} / {NOTE_MAX}
            </span>
          </div>
          {noteError && (
            <p id="publish-note-error" className="flex items-center gap-1.5 text-xs font-medium text-destructive">
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" /> {noteError}
            </p>
          )}
        </div>

        <fieldset className="min-w-0 space-y-2.5" disabled={busy}>
          <legend className="text-sm font-medium text-foreground">What happens to people who already completed it</legend>
          <p className="text-sm text-muted-foreground">{completedPeopleLine(facts.completed_learners)}</p>

          <div role="radiogroup" className="flex flex-col gap-2">
            {choices.map((choice) => (
              <label
                key={choice.value}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg border border-border/80 bg-background p-3 transition-colors',
                  'hover:bg-muted/30 has-[:checked]:border-primary has-[:checked]:bg-primary/5',
                  'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50',
                  'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60',
                )}
              >
                <input
                  type="radio"
                  name="after-completion"
                  value={choice.value}
                  checked={effect === choice.value}
                  onChange={() => setEffect(choice.value)}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{choice.label}</span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{choice.hint}</span>
                </span>
              </label>
            ))}
          </div>

          {replaced && <p className="text-xs text-muted-foreground">{replaced}</p>}
        </fieldset>

        {effect === 'require' && (
          <div className="space-y-1.5">
            <label htmlFor="publish-days" className="text-sm font-medium text-foreground">
              Days to finish
            </label>
            <Input
              id="publish-days"
              ref={daysRef}
              inputMode="numeric"
              autoComplete="off"
              value={days}
              onChange={(event) => setDays(event.target.value)}
              disabled={busy}
              placeholder={String(DEFAULT_DUE_DAYS)}
              aria-invalid={Boolean(daysError)}
              aria-describedby={cn('publish-days-hint', daysError && 'publish-days-error')}
              className="h-9 w-28 tabular-nums"
            />
            <p id="publish-days-hint" className="text-xs text-muted-foreground">
              People who have something new to do get this many days from today. Empty means {DEFAULT_DUE_DAYS}.
            </p>
            {daysError && (
              <p id="publish-days-error" className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" /> {daysError}
              </p>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words font-medium">{error}</span>
          </div>
        )}
      </div>

      <DialogFooter className="mt-0 flex-col-reverse gap-2 border-t border-border/60 px-5 py-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className="w-full gap-2 sm:w-auto" disabled={busy} aria-busy={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {busy ? 'Publishing' : <>Publish version <span className="tabular-nums">{facts.version_next}</span></>}
        </Button>
      </DialogFooter>
    </form>
  )
}
