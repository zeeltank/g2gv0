'use client'

/**
 * Talent Management -> Onboarding, as an employee sees it: "My onboarding".
 *
 * The HR center (onboarding-center.tsx) is about everybody's journey. This is about one: the signed-in person's own stages, the tasks that are theirs to do,
 * the documents asked of them, and the people to ask (named, never an id). It reads GET /api/me/talent/onboarding and writes one thing, completing a task that is
 * theirs; the server refuses everything else, and this screen only offers what the server said can be done (`can_complete`).
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useMyOnboarding, useMyTalentActions } from '@/hooks/use-my-talent'
import { cn } from '@/lib/utils'
import type { MyDocument, MyOnboarding as MyOnboardingData, MyStage, MyTask } from '@/types/my-talent'
import {
  MyEmpty,
  MyError,
  MyFacts,
  MyLoading,
  MyNotice,
  MyScreenHeader,
  MySection,
  formatDay,
  sentenceCase,
  statusKey,
  useFocusOnNoticeWhenFocusIsLost,
} from '../my-talent-shared'

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

const TASK_STATUS: Record<string, string> = {
  pending: 'Not started',
  inprogress: 'In progress',
  sent: 'Sent',
  completed: 'Done',
  blocked: 'Blocked',
}

const STAGE_STATUS: Record<string, string> = {
  pending: 'Not started',
  inprogress: 'In progress',
  completed: 'Done',
  skipped: 'Skipped',
}

const DOCUMENT_STATUS: Record<string, string> = {
  pending: 'Not received yet',
  sent: 'Requested',
  received: 'Received',
  verified: 'Verified',
  rejected: 'Needs to be sent again',
}

const CONFIRMATION_STATUS: Record<string, string> = {
  pending: 'Not decided yet',
  confirmed: 'Confirmed',
  extended: 'Extended',
  terminated: 'Ended',
}

export function taskStatusLabel(status: string) {
  return TASK_STATUS[statusKey(status)] ?? (sentenceCase(status) || 'Not started')
}

export function isTaskDone(task: Pick<MyTask, 'status'>) {
  return statusKey(task.status) === 'completed'
}

/** The tasks that are the person's own, open ones first (soonest due first), then the ones already done. */
export function splitTasks(tasks: MyTask[]): { mine: MyTask[]; others: MyTask[] } {
  const byDue = (a: MyTask, b: MyTask) => (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31') || a.id - b.id
  const open = (task: MyTask) => (isTaskDone(task) ? 1 : 0)
  const order = (a: MyTask, b: MyTask) => open(a) - open(b) || byDue(a, b)
  return { mine: tasks.filter((task) => task.mine).sort(order), others: tasks.filter((task) => !task.mine).sort(order) }
}

/** "Due 12 Jan 2027" for something not done yet; nothing when it is done or has no date. */
function dueNote(due: string | null, done: boolean) {
  const day = done ? null : formatDay(due)
  return day ? `Due ${day}` : null
}

/* ------------------------------------------------------------------ *
 * Pieces
 * ------------------------------------------------------------------ */

function StageList({ stages }: { stages: MyStage[] }) {
  if (stages.length === 0) {
    return <MyEmpty title="No stages have been set up yet." hint="HR adds them as your onboarding is planned." />
  }
  return (
    <ol className="divide-y divide-border rounded-lg border border-border">
      {stages.map((stage) => {
        const done = stage.status === 'completed'
        const current = stage.status === 'in-progress'
        const finished = formatDay(stage.completed_on)
        const due = formatDay(stage.due_date)
        // "Done on 3 Jan 2027", "In progress, due 12 Jan 2027", "Not started"
        const note = done ? (finished ? ` on ${finished}` : '') : due ? `, due ${due}` : ''
        return (
          <li key={stage.id} aria-current={current ? 'step' : undefined} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
            <span className={cn('text-sm', current ? 'font-semibold text-foreground' : 'text-foreground')}>{stage.label}</span>
            <span className="text-sm text-muted-foreground">
              {STAGE_STATUS[statusKey(stage.status)] ?? sentenceCase(stage.status)}
              {note}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function TaskRow({
  task,
  pending,
  busy,
  onComplete,
}: {
  task: MyTask
  /** This is the task whose request is out. */
  pending?: boolean
  /** Some task's request is out, so no other Complete button should fire a second one. */
  busy?: boolean
  /** Absent for a task that is somebody else's: it has no button, only a status. */
  onComplete?: (task: MyTask) => void
}) {
  const done = isTaskDone(task)
  const meta = [task.workstream ? sentenceCase(task.workstream) : null, dueNote(task.due_date, done)].filter(Boolean).join(', ')
  const overdue = task.is_overdue && !done
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
      <div className="min-w-0">
        <p className={cn('text-sm font-medium', done ? 'text-muted-foreground' : 'text-foreground')}>{task.title}</p>
        <p className="text-sm text-muted-foreground">
          {meta || (overdue ? '' : 'No due date')}
          {overdue ? (
            <>
              {meta ? '. ' : ''}
              <span className="font-medium text-destructive">Overdue</span>
            </>
          ) : null}
        </p>
      </div>
      {onComplete && task.can_complete && !done ? (
        <Button variant="outline" size="sm" disabled={busy} aria-label={`Mark complete: ${task.title}`} onClick={() => onComplete(task)}>
          {pending ? 'Completing…' : 'Mark complete'}
        </Button>
      ) : (
        <span className="text-sm text-muted-foreground">{taskStatusLabel(task.status)}</span>
      )}
    </li>
  )
}

function DocumentList({ documents }: { documents: MyDocument[] }) {
  if (documents.length === 0) {
    return <MyEmpty title="No documents have been asked of you yet." hint="If HR needs a document from you, it is listed here with its status." />
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {documents.map((document) => {
        const received = formatDay(document.submitted_on)
        return (
          <li key={document.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{document.name}</p>
              <p className="text-sm text-muted-foreground">{[document.type, document.required ? 'Required' : 'Optional'].filter(Boolean).join(', ')}</p>
            </div>
            <span className="text-sm text-muted-foreground">
              {DOCUMENT_STATUS[statusKey(document.status)] ?? sentenceCase(document.status)}
              {received ? `, ${received}` : ''}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Journey({ data, onRefresh }: { data: MyOnboardingData; onRefresh: () => void }) {
  const actions = useMyTalentActions()
  const [pendingId, setPendingId] = React.useState<number | null>(null)
  const [notice, setNotice] = React.useState<{ tone: 'ok' | 'error'; message: string } | null>(null)
  const noticeLine = useFocusOnNoticeWhenFocusIsLost(notice, data.tasks)
  const { completeTask } = actions

  const complete = React.useCallback(
    async (task: MyTask) => {
      setPendingId(task.id)
      setNotice(null)
      const result = await completeTask(task.id)
      setPendingId(null)
      if (result.ok) {
        setNotice({ tone: 'ok', message: `Marked complete: ${task.title}.` })
        onRefresh()
        return
      }
      setNotice({ tone: 'error', message: result.message })
      // "Not found" means the list on screen is out of date (the task moved to somebody else, or is gone): show what is true now.
      if (result.failure?.kind === 'missing') onRefresh()
    },
    [completeTask, onRefresh],
  )

  const { journey, stages, tasks, documents } = data
  const { mine, others } = React.useMemo(() => splitTasks(tasks), [tasks])
  const mineOpen = mine.filter((task) => !isTaskDone(task)).length
  const probationStart = formatDay(journey.probation_start)
  const probationEnd = formatDay(journey.probation_end)
  const where = [journey.position, journey.department, journey.location].filter(Boolean).join(', ')
  const percent = journey.progress_percent === null || journey.progress_percent === undefined ? null : Math.max(0, Math.min(100, Math.round(journey.progress_percent)))

  return (
    <>
      <MyScreenHeader title="My onboarding" description={where || 'Your first weeks, step by step.'} />

      {percent !== null ? (
        <div className="max-w-xl">
          <div className="mb-1.5 flex items-baseline justify-between gap-4">
            <p className="text-sm font-medium text-foreground">{journey.stage ? sentenceCase(journey.stage) : 'Your onboarding'}</p>
            <p className="text-sm text-muted-foreground">{percent}% done</p>
          </div>
          <Progress value={percent} role="progressbar" aria-label="Onboarding progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
        </div>
      ) : null}

      <MySection title="Key dates and people" className="mt-6">
        <MyFacts
          facts={[
            { term: 'Joining date', value: formatDay(journey.joining_date) ?? 'Not set yet' },
            {
              term: 'Probation',
              value: probationStart && probationEnd ? `${probationStart} to ${probationEnd}` : probationStart ?? probationEnd ?? 'Not set yet',
            },
            { term: 'Probation outcome', value: CONFIRMATION_STATUS[statusKey(journey.confirmation_status)] ?? (sentenceCase(journey.confirmation_status) || 'Not decided yet') },
            { term: 'Your manager', value: journey.manager?.name ?? 'Not assigned yet' },
            { term: 'Your buddy', value: journey.buddy?.name ?? 'Not assigned yet' },
          ]}
        />
      </MySection>

      <MySection title="Stages">
        <StageList stages={stages} />
      </MySection>

      <MyNotice notice={notice} lineRef={noticeLine} />

      <MySection
        title="Your tasks"
        description={mine.length > 0 ? (mineOpen > 0 ? `${mineOpen} still to do.` : 'You have finished all of them.') : undefined}
      >
        {mine.length === 0 ? (
          <MyEmpty title="Nothing is assigned to you." hint="When HR gives you a task, it appears here with a button to mark it complete." />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {mine.map((task) => (
              <TaskRow key={task.id} task={task} pending={pendingId === task.id} busy={pendingId !== null} onComplete={complete} />
            ))}
          </ul>
        )}
      </MySection>

      <MySection title="With other people" description="These belong to HR, IT or your manager. They are listed so you can see what is still open.">
        {others.length === 0 ? (
          <MyEmpty title="No other tasks yet." />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {others.map((task) => (
              <TaskRow key={task.id} task={task} />
            ))}
          </ul>
        )}
      </MySection>

      <MySection title="Documents">
        <DocumentList documents={documents} />
      </MySection>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * The screen
 * ------------------------------------------------------------------ */

export function MyOnboarding() {
  const onboarding = useMyOnboarding()
  const { data, loading, failure, retry } = onboarding

  if (loading) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <MyScreenHeader title="My onboarding" />
        <MyLoading label="Loading your onboarding" rows={6} />
      </div>
    )
  }

  if (failure && data === undefined) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <MyScreenHeader title="My onboarding" />
        <MyError failure={failure} what="your onboarding" onRetry={retry} />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <MyScreenHeader title="My onboarding" />
        <MyEmpty
          title="HR has not started your onboarding."
          hint="Once they do, your stages, your tasks, your documents and the people to ask will be here."
        />
      </div>
    )
  }

  return (
    <div className="w-full max-w-3xl pb-12">
      {failure ? <MyError failure={failure} what="your onboarding" onRetry={retry} className="mb-4" /> : null}
      <Journey data={data} onRefresh={retry} />
    </div>
  )
}
