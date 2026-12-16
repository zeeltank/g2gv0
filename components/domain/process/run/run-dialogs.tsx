'use client'

import { useMemo, useState, type ReactNode } from 'react'

import { SearchableSelect } from '@/components/ui/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/shared/scaffolds'
import { cancelRun, completeStep, reassignStep, skipStep } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { needsOutcomeChoice, noteRequired, outcomeChoices } from '@/lib/process/run-state'
import type { Run, RunStep } from '@/lib/process/types'
import { ActionDialog } from '../action-dialog'
import { ChoiceChips } from '../hub/choice-chips'
import { useSource, type PeopleSource, type PersonOption } from '../people'

const NO_PEOPLE: PersonOption[] = []

/** What a dialog about one step says first: the step, by its whole title in curly quotes, so the title cannot run into a verb; then, under it, what the dialog does. */
function aboutStep(title: string, sentence: string): ReactNode {
  return (
    <>
      <span className="block break-words font-medium text-foreground">{`“${title}”`}</span>
      <span className="mt-1 block">{sentence}</span>
    </>
  )
}

export type RunAction = { kind: 'complete'; step: RunStep; override: boolean } | { kind: 'skip'; step: RunStep } | { kind: 'reassign'; step: RunStep } | { kind: 'cancel' }

/** Runs an action and says, in the dialog, what went wrong when it did not work. Resolves true when it did. */
function useDoing() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const doing = async (act: () => Promise<unknown>, failure: string): Promise<boolean> => {
    setBusy(true)
    setError(null)

    try {
      await act()

      return true
    } catch (cause) {
      setError(messageOf(cause, failure))

      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, doing }
}

function Note({ label, hint, required, error, value, onChange }: { label: string; hint?: string; required?: boolean; error?: string; value: string; onChange: (text: string) => void }) {
  return (
    <Field label={label} required={required} hint={hint} error={error}>
      {(control) => <Textarea {...control} rows={3} maxLength={1000} value={value} onChange={(event) => onChange(event.target.value)} />}
    </Field>
  )
}

/**
 * The four questions a run asks: complete a step (with the way out when it has one, a note when it asks for one, and a reason when it is done for somebody else), skip it,
 * give it to someone else, cancel the run. Each is the same dialog with the fields it needs, named for the act on its button, and each closes only when the server has agreed.
 */
export function RunDialogs({ run, action, people, onClose, onDone }: { run: Run; action: RunAction | null; people: PeopleSource; onClose: () => void; onDone: (text: string) => void }) {
  if (!action) return null

  if (action.kind === 'complete') return <CompleteDialog run={run} step={action.step} override={action.override} onClose={onClose} onDone={onDone} />
  if (action.kind === 'skip') return <SkipDialog run={run} step={action.step} onClose={onClose} onDone={onDone} />
  if (action.kind === 'reassign') return <ReassignDialog run={run} step={action.step} people={people} onClose={onClose} onDone={onDone} />

  return <CancelDialog run={run} onClose={onClose} onDone={onDone} />
}

function CompleteDialog({ run, step, override, onClose, onDone }: { run: Run; step: RunStep; override: boolean; onClose: () => void; onDone: (text: string) => void }) {
  const { busy, error, doing } = useDoing()
  const choices = outcomeChoices(run, step.node_key)
  const mustChoose = needsOutcomeChoice(run, step.node_key)
  const mustNote = noteRequired(run, step.node_key)
  const [outcome, setOutcome] = useState('')
  const [notes, setNotes] = useState('')
  const [reason, setReason] = useState('')

  // The server refuses a completion without the note a step asks for (422, with its own sentence). The button already waits for a note when the run's copy of the step asks for
  // one, so this answer means the copy on screen did not know: the sentence goes under the note, where a person can act on it, and the note is required from then on.
  const aboutNote = error !== null && /\bnote\b/i.test(error)
  const needsNote = mustNote || aboutNote
  const ready = (!mustChoose || outcome !== '') && (!needsNote || notes.trim() !== '') && (!override || reason.trim() !== '')

  return (
    <ActionDialog
      open
      onClose={onClose}
      title="Complete this step"
      description={aboutStep(step.title, override ? `This step belongs to ${step.assignee_name ?? 'someone else'}. You are completing it for them, and the reason is kept with it.` : 'The next step starts as soon as this one is done.')}
      confirmLabel="Complete step"
      busy={busy}
      error={aboutNote ? null : error}
      canConfirm={ready}
      onConfirm={async () => {
        if (await doing(() => completeStep(run.id, step.node_key, { outcome: outcome || undefined, notes, override_reason: override ? reason : undefined }), 'The step could not be completed.')) {
          onDone(`Completed “${step.title}”.`)
        }
      }}
    >
      {/* What has to be said comes first: when the step is done for somebody else the reason is the one thing the server insists on, and the optional note waits below it. */}
      {override ? <Note label="Why are you completing it for them?" required value={reason} onChange={setReason} /> : null}
      {mustChoose ? <ChoiceChips legend="How did it go?" name="outcome" options={choices.map((choice) => ({ value: choice, label: choice }))} value={outcome} onChange={setOutcome} /> : null}
      <Note label="Note" required={needsNote} hint={needsNote ? 'This step asks for a note when it is done' : 'Optional'} error={aboutNote ? (error ?? undefined) : undefined} value={notes} onChange={setNotes} />
    </ActionDialog>
  )
}

function SkipDialog({ run, step, onClose, onDone }: { run: Run; step: RunStep; onClose: () => void; onDone: (text: string) => void }) {
  const { busy, error, doing } = useDoing()
  const [reason, setReason] = useState('')

  return (
    <ActionDialog
      open
      onClose={onClose}
      title="Skip this step"
      description={aboutStep(step.title, 'It is marked as skipped and the process goes on without it.')}
      confirmLabel="Skip step"
      busy={busy}
      error={error}
      onConfirm={async () => {
        if (await doing(() => skipStep(run.id, step.node_key, reason), 'The step could not be skipped.')) onDone(`Skipped “${step.title}”.`)
      }}
    >
      <Note label="Reason" hint="Optional" value={reason} onChange={setReason} />
    </ActionDialog>
  )
}

function ReassignDialog({ run, step, people, onClose, onDone }: { run: Run; step: RunStep; people: PeopleSource; onClose: () => void; onDone: (text: string) => void }) {
  const { busy, error, doing } = useDoing()
  const [who, setWho] = useState('')
  const [reason, setReason] = useState('')
  const list = useSource(() => people.list(), NO_PEOPLE, 'The list of people could not be loaded.', 'people')
  const options = useMemo(() => list.value.map((person) => ({ value: String(person.id), label: person.name, hint: person.hint })), [list.value])

  return (
    <ActionDialog
      open
      onClose={onClose}
      title="Give this step to someone else"
      description={aboutStep(step.title, 'Their task replaces the current one.')}
      confirmLabel="Give the step"
      busy={busy}
      error={error ?? list.error}
      canConfirm={who !== ''}
      onConfirm={async () => {
        if (await doing(() => reassignStep(run.id, step.node_key, Number(who), reason), 'The step could not be given to that person.')) {
          onDone(`“${step.title}” now belongs to ${options.find((option) => option.value === who)?.label ?? 'someone else'}.`)
        }
      }}
    >
      <div className="grid gap-1.5">
        <p className="text-sm font-medium text-foreground">Who should do it</p>
        <SearchableSelect aria-label="Person" placeholder={list.loading ? 'Loading people…' : 'Choose a person'} searchPlaceholder="Search by name" emptyMessage="Nobody has that name" disabled={list.loading} options={options} value={who} onChange={setWho} />
      </div>
      <Note label="Reason" hint="Optional" value={reason} onChange={setReason} />
    </ActionDialog>
  )
}

function CancelDialog({ run, onClose, onDone }: { run: Run; onClose: () => void; onDone: (text: string) => void }) {
  const { busy, error, doing } = useDoing()
  const [reason, setReason] = useState('')

  return (
    <ActionDialog
      open
      onClose={onClose}
      title="Cancel this run"
      description="Its open steps and their tasks are closed, and nobody is asked to do anything more. This cannot be undone."
      confirmLabel="Cancel the run"
      dismissLabel="Keep the run"
      tone="destructive"
      busy={busy}
      error={error}
      onConfirm={async () => {
        if (await doing(() => cancelRun(run.id, reason), 'The run could not be cancelled.')) onDone('The run was cancelled.')
      }}
    >
      <Note label="Reason" hint="Optional" value={reason} onChange={setReason} />
    </ActionDialog>
  )
}
