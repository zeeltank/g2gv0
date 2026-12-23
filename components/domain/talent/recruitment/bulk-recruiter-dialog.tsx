'use client'

/**
 * "Assign recruiter" on the ticked candidates: pick one person from the hiring team (or "Nobody", which takes the recruiter off), confirm with the count, done.
 *
 * The roster comes from GET /talent/recruiters (names and roles, no e-mail). A 422 about the chosen person is shown under the selector; a 403 says the person
 * may not do this. A selection that is empty or over 200 is refused with a sentence before anything is asked of the server. After a success the Recruitment list
 * asks again (hooks/use-recruitment-bulk.ts), so the new recruiter shows without a page reload.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useAssignRecruiter, useBulkRecruiters } from '@/hooks/use-recruitment-bulk'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { candidatesIn, selectionSentence } from '@/services/talent/recruitment-bulk'
import {
  BulkDialogFrame,
  BulkRefusal,
  ChangeResult,
  FailureAlert,
  LoadFailure,
  failureSentence,
  fieldRule,
  selectedSentence,
  type BulkDialogProps,
} from './bulk-dialog-parts'

export const RECRUITER_REFUSED = 'You do not have permission to assign recruiters.'
export const NOBODY_LABEL = 'Nobody (remove the recruiter)'
const NOBODY = 'nobody'

export function BulkRecruiterDialog(props: BulkDialogProps) {
  const refusal = selectionSentence('recruiter', props.candidates.length)
  if (refusal) return <BulkRefusal title="Assign recruiter" sentence={refusal} onClose={props.onClose} onCloseAutoFocus={props.onCloseAutoFocus} />
  return <RecruiterForm {...props} />
}

function RecruiterForm({ candidates, onClose, onCloseAutoFocus }: BulkDialogProps) {
  const ids = React.useId()
  const selectId = `${ids}-recruiter`
  const errorId = `${ids}-recruiter-error`
  const roster = useBulkRecruiters(true)
  const assign = useAssignRecruiter()
  const [choice, setChoice] = React.useState('')
  const [confirming, setConfirming] = React.useState(false)
  const confirmFocus = useReturnFocus()

  const people = roster.data ?? []
  const options = [
    { label: NOBODY_LABEL, value: NOBODY },
    ...people.map((person) => ({ label: `${person.name} (${person.role})`, value: String(person.user_id) })),
  ]
  // The person's name alone, for the sentences ("Asha Rao is now the recruiter"); the selector adds the role.
  const chosenName = people.find((person) => String(person.user_id) === choice)?.name ?? 'This person'
  const removing = choice === NOBODY
  const count = candidates.length

  const submit = async () => {
    const recruiterId = removing ? null : Number(choice)
    const answer = await assign.run(candidates.map((candidate) => candidate.id), recruiterId)
    // A second press while the first is on its way did nothing, so it must not close the confirm the first press is waiting behind.
    if (answer !== undefined) setConfirming(false)
  }

  // The server's 422 is one sentence with no field name: what it says about the person chosen goes under the selector; what it says about the candidates goes on top.
  const rule = fieldRule(assign.failure, ['recruiter_id'], (sentence) => (/candidate/i.test(sentence) ? null : 'recruiter_id'))
  const fieldError = rule?.sentence ?? null
  const formError = failureSentence(assign.failure, { refused: RECRUITER_REFUSED, rule })
  const done = assign.result

  return (
    <BulkDialogFrame
      title="Assign recruiter"
      description={selectedSentence(count)}
      busy={assign.busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        done ? (
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={assign.busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={assign.busy || choice === '' || roster.loading} onClick={(event) => { confirmFocus.remember(event.currentTarget); setConfirming(true) }}>
              Assign recruiter
            </Button>
          </>
        )
      }
    >
      {done ? (
        <ChangeResult
          sentence={removing ? `The recruiter was removed from ${candidatesIn(done.updated)}.` : `${chosenName} is now the recruiter for ${candidatesIn(done.updated)}.`}
          change={done}
          candidates={candidates}
        />
      ) : (
        <>
          <FailureAlert sentence={formError} />
          {roster.failure ? (
            <LoadFailure failure={roster.failure} what="The list of recruiters could not be loaded." refused={RECRUITER_REFUSED} onRetry={roster.retry} />
          ) : roster.loading ? (
            <div aria-busy="true" className="flex flex-col gap-2">
              <span className="sr-only">Loading the recruiters…</span>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={selectId} className="text-sm font-medium text-foreground">
                Recruiter
              </label>
              <Select
                id={selectId}
                aria-label="Recruiter"
                value={choice}
                placeholder="Choose a recruiter"
                options={options}
                disabled={assign.busy}
                onChange={(value) => {
                  setChoice(value)
                  assign.clearFailure()
                }}
              />
              {fieldError && (
                <p id={errorId} role="alert" className="text-sm text-destructive">
                  {fieldError}
                </p>
              )}
              {people.length === 0 && <p className="text-sm text-muted-foreground">No one is on the hiring team as a recruiter yet. You can still remove the recruiter.</p>}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !assign.busy) setConfirming(false)
        }}
        title={removing ? `Remove the recruiter from ${candidatesIn(count)}?` : `Assign ${chosenName} to ${candidatesIn(count)}?`}
        description={removing ? 'They will have no recruiter. You can assign one again at any time.' : 'Any recruiter they have now is replaced. You can change it again at any time.'}
        confirmLabel={removing ? 'Remove recruiter' : 'Assign recruiter'}
        tone="default"
        busy={assign.busy}
        onConfirm={() => void submit()}
        onCloseAutoFocus={confirmFocus.onCloseAutoFocus}
      />
    </BulkDialogFrame>
  )
}
