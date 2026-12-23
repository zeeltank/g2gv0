'use client'

/**
 * Talent Management -> Offboarding, as an employee sees it: "My exit".
 *
 * The HR center (offboarding-center.tsx) runs everybody's exits. This is one person's own: with no exit case it is a short form to resign, with one it shows
 * where the exit stands (status, last working day, clearances, exit interview) and, while HR has not yet started the process, lets the person withdraw.
 *
 * Both writes are things a person cannot quietly take back, so each asks first and says what will happen. Reads GET /api/me/talent/exit; writes
 * POST /exit/resign and POST /exit/withdraw. Nothing is e-mailed or messaged by either: HR sees the case in their own exit list.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DatePicker } from '@/components/ui/date-picker'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useMyExit, useMyTalentActions } from '@/hooks/use-my-talent'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { MY_EXIT_NOTES_MAX, MY_EXIT_REASONS } from '@/services/talent/me'
import type { MyExit as MyExitData, MyTalentFailure } from '@/types/my-talent'
import { localIsoDate, toIsoDate } from '../onboarding/date-value'
import {
  MyEmpty,
  MyError,
  MyFacts,
  MyLoading,
  MyNotice,
  MyScreenHeader,
  MySection,
  exitStatusWords,
  formatDay,
  isActiveExit,
  sentenceCase,
  statusKey,
  useFocusOnNoticeWhenFocusIsLost,
} from '../my-talent-shared'

/* ------------------------------------------------------------------ *
 * The resignation form, as plain functions
 * ------------------------------------------------------------------ */

export interface ResignationDraft {
  last_working_day: string
  exit_reason: string
  notes: string
}

export type ResignationField = keyof ResignationDraft

export const BLANK_RESIGNATION: ResignationDraft = { last_working_day: '', exit_reason: '', notes: '' }

/**
 * What is wrong with the form, field by field; empty when it can go to the confirm step. `today` is "YYYY-MM-DD" (passed in so a test needs no clock): the
 * last working day cannot be in the past, the same rule the server applies.
 */
export function resignationErrors(draft: ResignationDraft, today: string): Partial<Record<ResignationField, string>> {
  const errors: Partial<Record<ResignationField, string>> = {}
  if (!draft.last_working_day) errors.last_working_day = 'Choose your last working day.'
  else if (draft.last_working_day < today) errors.last_working_day = 'Your last working day must be today or later.'
  if (!draft.exit_reason) errors.exit_reason = 'Choose a reason for leaving.'
  if (draft.notes.length > MY_EXIT_NOTES_MAX) errors.notes = `Keep your note to ${MY_EXIT_NOTES_MAX.toLocaleString('en-IN')} characters or fewer.`
  return errors
}

const CLEARANCE_STATUS: Record<string, string> = {
  pending: 'Waiting',
  cleared: 'Cleared',
  na: 'Not needed',
}

const EXIT_TYPE: Record<string, string> = {
  resignation: 'Resignation',
  termination: 'Termination',
  retirement: 'Retirement',
  endofcontract: 'End of contract',
  absconding: 'Absconding',
  voluntary: 'Resignation',
  involuntary: 'Ended by the organisation',
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="mt-1 text-sm text-destructive">
      {message}
    </p>
  ) : null
}

/* ------------------------------------------------------------------ *
 * No case: resign
 * ------------------------------------------------------------------ */

function ResignationForm({
  onSubmitted,
  onNotice,
}: {
  /** The case as the server now holds it; null when the reply carried none (the screen then asks again). */
  onSubmitted: (created: MyExitData | null) => void
  onNotice: (notice: { tone: 'ok' | 'error'; message: string }) => void
}) {
  const ids = React.useId()
  const dayId = `${ids}-day`
  const reasonId = `${ids}-reason`
  const notesId = `${ids}-notes`
  const actions = useMyTalentActions()
  const { resign } = actions

  const [draft, setDraft] = React.useState<ResignationDraft>(BLANK_RESIGNATION)
  const [errors, setErrors] = React.useState<Partial<Record<ResignationField, string>>>({})
  const [failure, setFailure] = React.useState<MyTalentFailure | null>(null)
  const [confirming, setConfirming] = React.useState(false)
  const confirmFocus = useReturnFocus()

  const change = (field: ResignationField, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFailure(null)
  }

  /** "Review and submit": nothing is sent. A form with something wrong in it says what; a good one asks first. */
  const review = (event: React.FormEvent) => {
    event.preventDefault()
    const found = resignationErrors(draft, localIsoDate(new Date()))
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length === 0) {
      // The submit button that was pressed: a mouse click in Safari does not focus a button, so it is taken from the event.
      confirmFocus.remember((event.nativeEvent as SubmitEvent).submitter)
      setConfirming(true)
    }
  }

  const submit = async () => {
    const result = await resign({ last_working_day: draft.last_working_day, exit_reason: draft.exit_reason, notes: draft.notes })
    setConfirming(false)
    if (result.ok) {
      onNotice({ tone: 'ok', message: result.message })
      onSubmitted(result.data ?? null)
      return
    }
    // The server's reasons go beside the fields they are about; a refusal that is about none of them ("you already have an exit in progress") goes above the form.
    const failed = result.failure ?? null
    const fromServer: Partial<Record<ResignationField, string>> = {}
    for (const field of ['last_working_day', 'exit_reason', 'notes'] as const) if (failed?.fields[field]) fromServer[field] = failed.fields[field]
    setErrors(fromServer)
    setFailure(Object.keys(fromServer).length === 0 ? failed : null)
  }

  const reasonLabel = MY_EXIT_REASONS.find((reason) => reason.value === draft.exit_reason)?.label ?? draft.exit_reason

  return (
    <>
      <form onSubmit={review} noValidate className="max-w-xl space-y-5">
        {failure ? <MyError failure={failure} what="your resignation" /> : null}

        <div>
          <label htmlFor={dayId} className="mb-1.5 block text-sm font-medium text-foreground">
            Last working day
          </label>
          <DatePicker
            id={dayId}
            value={draft.last_working_day || undefined}
            onChange={(value) => change('last_working_day', toIsoDate(value))}
            placeholder="Choose a date"
            className={errors.last_working_day ? 'border-destructive' : undefined}
          />
          <p className="mt-1 text-sm text-muted-foreground">Check your contract for your notice period before you choose.</p>
          <FieldError id={`${dayId}-error`} message={errors.last_working_day} />
        </div>

        <div>
          <label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium text-foreground">
            Reason for leaving
          </label>
          <Select
            id={reasonId}
            aria-label="Reason for leaving"
            value={draft.exit_reason}
            onChange={(value) => change('exit_reason', value)}
            options={[...MY_EXIT_REASONS]}
            placeholder="Choose a reason"
            className={errors.exit_reason ? 'border-destructive' : undefined}
          />
          <FieldError id={`${reasonId}-error`} message={errors.exit_reason} />
        </div>

        <div>
          <label htmlFor={notesId} className="mb-1.5 block text-sm font-medium text-foreground">
            Anything you want HR to know <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea
            id={notesId}
            value={draft.notes}
            maxLength={MY_EXIT_NOTES_MAX}
            rows={4}
            aria-invalid={errors.notes ? true : undefined}
            aria-describedby={errors.notes ? `${notesId}-error` : undefined}
            onChange={(event) => change('notes', event.target.value)}
          />
          <FieldError id={`${notesId}-error`} message={errors.notes} />
        </div>

        <Button type="submit" disabled={actions.saving}>
          Review and submit
        </Button>
      </form>

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!actions.saving) setConfirming(open)
        }}
        title="Submit your resignation?"
        description={`Your last working day will be ${formatDay(draft.last_working_day) ?? draft.last_working_day} and the reason will be recorded as ${reasonLabel}. HR will see your resignation in their exit list straight away. You can withdraw it from this page until HR starts the exit process.`}
        confirmLabel="Submit resignation"
        busy={actions.saving}
        onConfirm={submit}
        onCloseAutoFocus={confirmFocus.onCloseAutoFocus}
      />
    </>
  )
}

/* ------------------------------------------------------------------ *
 * A case: where it stands, and withdraw
 * ------------------------------------------------------------------ */

function CaseView({
  exit,
  onChanged,
  onStale,
  onNotice,
}: {
  exit: MyExitData
  /** The case after a write, as the server now holds it; null means there is no case any more. */
  onChanged: (next: MyExitData | null) => void
  /** What is on screen may be out of date: ask the server again. */
  onStale: () => void
  onNotice: (notice: { tone: 'ok' | 'error'; message: string }) => void
}) {
  const actions = useMyTalentActions()
  const { withdraw } = actions
  const [confirming, setConfirming] = React.useState(false)
  const confirmFocus = useReturnFocus()
  const words = exitStatusWords(exit.status)
  const active = isActiveExit(exit.status)

  const doWithdraw = async () => {
    const result = await withdraw()
    setConfirming(false)
    if (result.ok) {
      onNotice({ tone: 'ok', message: result.message })
      onChanged(result.data ?? null)
      return
    }
    onNotice({ tone: 'error', message: result.message })
    // The case may have moved on while the page was open (HR started the process): show what is true now.
    if (result.failure?.kind === 'rule' || result.failure?.kind === 'missing') onStale()
  }

  return (
    <>
      <p className="text-sm text-foreground">
        <span className="font-semibold">{words.label}.</span> {words.sentence ?? ''}
      </p>

      <MySection title="Your exit" className="mt-6">
        <MyFacts
          facts={[
            { term: 'Last working day', value: formatDay(exit.last_working_day) ?? 'Not set yet' },
            { term: 'Notice given on', value: formatDay(exit.notice_date) ?? 'Not recorded' },
            { term: 'Reason', value: exit.exit_reason || 'Not recorded' },
            { term: 'Type', value: EXIT_TYPE[statusKey(exit.exit_type)] ?? (sentenceCase(exit.exit_type) || 'Not recorded') },
            { term: 'Exit interview', value: exit.exit_interview_done ? 'Done' : 'Not done yet' },
          ]}
        />
      </MySection>

      <MySection title="Clearance" description="Each department confirms that you have handed back what you hold.">
        {exit.clearances.length === 0 ? (
          <MyEmpty title="No clearance steps are listed for you yet." hint="HR adds them once your exit is under way." />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {exit.clearances.map((clearance, index) => (
              <li key={`${clearance.department}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5">
                <span className="text-sm text-foreground">{clearance.department}</span>
                <span className="text-sm text-muted-foreground">{CLEARANCE_STATUS[statusKey(clearance.status)] ?? sentenceCase(clearance.status)}</span>
              </li>
            ))}
          </ul>
        )}
      </MySection>

      {active ? (
        <MySection title="Changed your mind?">
          {exit.can_withdraw ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button variant="outline" onClick={(event) => { confirmFocus.remember(event.currentTarget); setConfirming(true) }} disabled={actions.saving}>
                Withdraw my resignation
              </Button>
              <p className="text-sm text-muted-foreground">You can do this until HR starts the exit process.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">The exit process has started, so only HR can change this now. Speak to HR if you need to.</p>
          )}
        </MySection>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!actions.saving) setConfirming(open)
        }}
        title="Withdraw your resignation?"
        description="Your resignation will be cancelled and you will stay in your job. If you change your mind again, you can submit a new resignation."
        confirmLabel="Withdraw resignation"
        busy={actions.saving}
        onConfirm={doWithdraw}
        onCloseAutoFocus={confirmFocus.onCloseAutoFocus}
      />
    </>
  )
}

/* ------------------------------------------------------------------ *
 * The screen
 * ------------------------------------------------------------------ */

const INTRO_NO_CASE = 'Resigning here records it with HR. You can withdraw it from this page until HR starts the exit process.'

export function MyExit() {
  const exit = useMyExit()
  const { data, loading, failure, retry, replace } = exit
  const [notice, setNotice] = React.useState<{ tone: 'ok' | 'error'; message: string } | null>(null)
  const noticeLine = useFocusOnNoticeWhenFocusIsLost(notice, data)
  // After a withdrawal the person may resign again: the form is offered on request, not forced on someone who has just changed their mind.
  const [resignAgain, setResignAgain] = React.useState(false)

  /** A write answered with the case (or with none, which for a withdrawal means there is no case now): put that on screen. */
  const settled = React.useCallback(
    (next: MyExitData | null) => {
      setResignAgain(false)
      replace(next)
    },
    [replace],
  )

  /** A resignation that was accepted but came back without the case: ask the server what it holds. */
  const created = React.useCallback(
    (next: MyExitData | null) => {
      setResignAgain(false)
      if (next) replace(next)
      else retry()
    },
    [replace, retry],
  )

  if (loading) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <MyScreenHeader title="My exit" />
        <MyLoading label="Loading your exit details" rows={5} />
      </div>
    )
  }

  if (failure && data === undefined) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <MyScreenHeader title="My exit" />
        <MyError failure={failure} what="your exit details" onRetry={retry} />
      </div>
    )
  }

  const cancelled = data ? statusKey(data.status) === 'cancelled' : false
  const showForm = !data || (cancelled && resignAgain)

  return (
    <div className="w-full max-w-3xl pb-12">
      <MyScreenHeader title="My exit" description={showForm ? INTRO_NO_CASE : undefined} />
      {failure ? <MyError failure={failure} what="your exit details" onRetry={retry} className="mb-4" /> : null}
      <MyNotice notice={notice} lineRef={noticeLine} />

      {showForm ? (
        <div className="mt-4">
          <ResignationForm onSubmitted={created} onNotice={setNotice} />
        </div>
      ) : data ? (
        <div className="mt-4">
          <CaseView exit={data} onChanged={settled} onStale={retry} onNotice={setNotice} />
          {cancelled ? (
            <div className="mt-6">
              <Button variant="outline" onClick={() => setResignAgain(true)}>
                Submit a new resignation
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
