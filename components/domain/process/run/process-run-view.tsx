'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { claimStep, fetchRun } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { dueState, formatDay } from '@/lib/process/format'
import { ATTENTION_LABEL, isHumanStep, stepTypeLabel } from '@/lib/process/labels'
import { segmentsFromRun } from '@/lib/process/rail'
import { canCancelRun, isYourTurn, progressWords, runTitle, stepActions, waitingOnWords } from '@/lib/process/run-state'
import type { Run, RunStep } from '@/lib/process/types'
import { currentUserId } from '@/lib/process/viewer'
import { cn } from '@/lib/utils'
import { RunStatusChip, StepStateChip, YourTurnChip } from '../chips'
import { Glyph } from '../glyph'
import { NoAccess } from '../no-access'
import { Notice } from '../notice'
import { defaultPeopleSource, type PeopleSource } from '../people'
import { StepRail } from '../step-rail'
import { TEXT_DANGER } from '../tone'
import { useLoad } from '../use-load'
import { NOTICE_MS, useNotice } from '../use-notice'
import { RunDialogs, type RunAction } from './run-dialogs'

export interface ProcessRunViewProps {
  runId: number
  /** Who is looking. By default the signed-in person. */
  viewerId?: number | null
  /** Where "Open my tasks" goes. There is no page for one task, so this is the person's own task list. */
  taskHref?: string
  /**
   * The page around the run (the Platform Services header) shows its title as its own and has the way back: pass this and the run reports its title to it, and draws neither a
   * heading nor a link of its own. Without it (a run shown inside another screen) the run is its own page and draws its heading.
   */
  onTitle?: (title: string) => void
  people?: PeopleSource
  now?: Date
  /** How long a sentence about what was just done stays, in milliseconds. */
  noticeMs?: number
}

/** Who has a step, or who it is waiting for, in words that are never an empty cell. To the person it is waiting on, it is "You". */
function ownerWords(step: RunStep, yours: boolean): string {
  if (yours) return 'You'
  if (step.assignee_name) return step.assignee_name
  if (step.assignee_label) return step.assignee_label
  // A Reference or Notify step is nobody's to do: there is no one to name.
  if (!isHumanStep(step.step_type)) return ''

  return step.state === 'now' ? 'Nobody yet' : 'Decided when it starts'
}

/** The line under a step that says what happened to it, or when it is due. */
function whenWords(step: RunStep, now: Date): { text: string; late: boolean } | null {
  if (step.state === 'done') return { text: ['Done', step.completed_at ? formatDay(step.completed_at, now) : '', step.completed_by_name ? `by ${step.completed_by_name}` : ''].filter(Boolean).join(' '), late: false }
  if (step.state === 'now') {
    const due = dueState(step.due_at, now)

    return due ? { text: due.text, late: due.overdue } : null
  }

  return null
}

/**
 * One run of a process, as the person it is waiting on sees it: who is being waited on and by when at the top, the rail, and every step in order with its state, its owner,
 * its due date and the buttons that person is allowed to press.
 *
 * Reachable by anyone who holds a step of the run, not only by people who manage processes. A button is drawn only for what that person may do (`stepActions`); the server
 * still refuses what it will not allow, and says why in the dialog. The step that is current carries `aria-current="step"`. Who it needs a new person for is said in words
 * beside the step, not only by a tint. On the step that is the viewer's own the one filled thing is the button that completes it: "Your turn" is said in the quiet look of "Next".
 */
export function ProcessRunView({ runId, viewerId, taskHref = '/module/task-management/my-tasks', onTitle, people, now = new Date(), noticeMs = NOTICE_MS }: ProcessRunViewProps) {
  const run = useLoad(() => fetchRun(runId), 'The run could not be loaded.', String(runId))
  const viewer = { id: viewerId === undefined ? currentUserId() : viewerId }
  const [action, setAction] = useState<RunAction | null>(null)
  const { notice, say } = useNotice(noticeMs)
  const [claiming, setClaiming] = useState<string | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)
  const source = people ?? defaultPeopleSource
  const title = run.data ? runTitle(run.data) : null

  useEffect(() => {
    if (title) onTitle?.(title)
    // `onTitle` is the page's setter; the title is what says it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title])

  if (run.denied) return <NoAccess>You do not have access to this run. Only the people who hold a step of it, started it, or manage the process can open it.</NoAccess>
  if (run.error && !run.data) return <ErrorState title="The run could not be loaded" description={run.error} retry={run.reload} className="py-12" />

  if (!run.data) {
    return (
      <div role="status" aria-label="Loading the run" className="space-y-3">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-6 w-96" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  const data: Run = run.data
  const ordinary = data.steps.filter((step) => step.step_type !== 'start' && step.step_type !== 'end')
  const cancellable = canCancelRun(data, viewer)
  // A name a person gave the run by hand, when it says something the title and the process do not (runs made before the name was the process's own).
  const given = data.name?.trim() && data.name.trim() !== title && data.name.trim() !== data.process_name ? data.name.trim() : null

  // The next thing the person does clears what was said about the last.
  const ask = (next: RunAction) => {
    say(null)
    setAction(next)
  }

  const claim = async (step: RunStep) => {
    say(null)
    setClaiming(step.node_key)
    setClaimError(null)

    try {
      await claimStep(data.id, step.node_key)
      say(`You took “${step.title}”.`)
      run.reload()
    } catch (cause) {
      setClaimError(messageOf(cause, 'The step could not be taken.'))
    } finally {
      setClaiming(null)
    }
  }

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {onTitle ? null : (
              <h2 className="line-clamp-2 break-words text-xl font-medium text-foreground" title={title ?? undefined}>
                {title}
              </h2>
            )}
            <p className={cn('text-sm text-muted-foreground', !onTitle && 'mt-1')}>
              {[given, `${data.process_name}, version ${data.process_version}`, data.started_by_name ? `Started by ${data.started_by_name}${data.started_at ? ` on ${formatDay(data.started_at, now)}` : ''}` : null].filter(Boolean).join(' · ')}
            </p>
          </div>
          {cancellable ? (
            <Button type="button" variant="outline" onClick={() => ask({ kind: 'cancel' })}>
              Cancel the run
            </Button>
          ) : null}
        </div>

        <p className="text-base font-medium text-foreground">{waitingOnWords(data, now, viewer.id)}</p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <StepRail segments={segmentsFromRun(data.steps)} runStatus={data.status} variant="full" />
          <span className="text-sm tabular-nums text-muted-foreground">{progressWords(data)}</span>
          <RunStatusChip status={data.status} />
        </div>
      </header>

      {/* What was said about the last thing done waits until the run has been read again, so the sentence and the state of the steps change together, never the sentence first. */}
      {notice && !run.loading ? <Notice tone="success">{notice}</Notice> : null}
      {claimError ? <Notice tone="error">{claimError}</Notice> : null}
      {run.error ? (
        <Notice tone="warning" action={<Button type="button" size="sm" variant="outline" onClick={run.reload}>Try again</Button>}>
          {run.error} Showing the last answer.
        </Notice>
      ) : null}

      <ol className="space-y-2" aria-label="Steps of this run">
        {ordinary.map((step, index) => {
          const actions = stepActions(data, step, viewer)
          const when = whenWords(step, now)
          const current = step.state === 'now'
          const yours = isYourTurn(data, step, viewer)
          const owner = ownerWords(step, yours)
          // What kind of step it is, quietly, in the line under the title; a task is the usual case and needs no word.
          const kind = step.step_type === 'task' ? '' : stepTypeLabel(step.step_type)
          const hasActions = actions.openTask || actions.claim || actions.complete || actions.override || actions.reassign || actions.skip

          return (
            <li
              key={step.node_key}
              aria-current={current ? 'step' : undefined}
              data-step={step.node_key}
              className={cn('rounded-lg border bg-card p-4', current ? 'border-primary' : 'border-border', step.state === 'upcoming' && 'bg-muted/30')}
            >
              <div className="flex flex-wrap items-start gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs tabular-nums text-foreground">{index + 1}</span>
                {/* A basis, so that beside the buttons the title keeps a readable width and the buttons go under it on a phone, instead of the title being squeezed to three letters. */}
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 break-words text-sm font-medium text-foreground">{step.title}</h3>
                    {/* One chip for where the step stands: for the person it is waiting on that is "Your turn", not "Now" and "Your turn" together. */}
                    {yours ? <YourTurnChip /> : <StepStateChip state={step.state} />}
                    {step.attention ? (
                      <StatusBadge variant="warning" size="sm">
                        {ATTENTION_LABEL[step.attention]}
                      </StatusBadge>
                    ) : null}
                  </div>
                  {kind || owner || when ? (
                    <p className="mt-1 text-sm text-foreground/80">
                      {kind ? <span className="text-muted-foreground">{kind}</span> : null}
                      {owner ? <span>{`${kind ? ' · ' : ''}${owner}`}</span> : null}
                      {when ? <span className={cn('tabular-nums', when.late ? `font-medium ${TEXT_DANGER}` : 'text-muted-foreground')}>{`${kind || owner ? ' · ' : ''}${when.text}`}</span> : null}
                    </p>
                  ) : null}
                  {step.outcome ? <p className="mt-0.5 text-sm text-muted-foreground">Outcome: {step.outcome}</p> : null}
                  {step.notes ? <p className="mt-0.5 break-words text-sm text-muted-foreground">Note: {step.notes}</p> : null}
                </div>

                {hasActions ? (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    {actions.openTask ? (
                      <Link
                        href={taskHref}
                        aria-label={`Open my tasks, for step ${index + 1}: ${step.title}`}
                        className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Open my tasks
                        <Glyph icon={ArrowRight} />
                      </Link>
                    ) : null}
                    {actions.claim ? (
                      <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={claiming === step.node_key} onClick={() => void claim(step)} aria-label={`Take step ${index + 1}: ${step.title}`}>
                        {claiming === step.node_key ? 'Taking…' : 'Take this step'}
                      </Button>
                    ) : null}
                    {actions.complete || actions.override ? (
                      <Button
                        type="button"
                        variant={actions.complete ? 'default' : 'outline'}
                        className="w-full sm:w-auto"
                        onClick={() => ask({ kind: 'complete', step, override: !actions.complete })}
                        aria-label={`${actions.complete ? 'Complete' : 'Complete for them'} step ${index + 1}: ${step.title}`}
                      >
                        {actions.complete ? 'Complete' : 'Complete for them'}
                      </Button>
                    ) : null}
                    {actions.reassign ? (
                      <Button type="button" variant="ghost" onClick={() => ask({ kind: 'reassign', step })} aria-label={`Give step ${index + 1} to someone else: ${step.title}`}>
                        Give to someone else
                      </Button>
                    ) : null}
                    {actions.skip ? (
                      <Button type="button" variant="ghost" onClick={() => ask({ kind: 'skip', step })} aria-label={`Skip step ${index + 1}: ${step.title}`}>
                        Skip
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          )
        })}
      </ol>

      {data.events.length > 0 ? (
        <details className="rounded-lg border border-border bg-card px-4 py-3">
          <summary className="cursor-pointer rounded-sm text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Activity ({data.events.length})</summary>
          <ul className="mt-3 space-y-1.5 text-sm text-foreground">
            {data.events.map((event, index) => (
              <li key={`${index}-${event.text}`} className="break-words">
                <span className="tabular-nums text-muted-foreground">{formatDay(event.at, now)}</span>
                {event.by ? ` ${event.by}: ` : ' '}
                {event.text}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <RunDialogs
        run={data}
        action={action}
        people={source}
        onClose={() => setAction(null)}
        onDone={(text) => {
          setAction(null)
          say(text)
          run.reload()
        }}
      />
    </div>
  )
}
