'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { fetchScheduledTasks, runTaskNow, saveScheduleOverride, type CronFields, type RunNowResult, type ScheduledTask, type SchedulerPayload } from '@/lib/platform/scheduler'
import { fetchPlatformRegistry, type PlatformRegistryPayload } from '@/lib/platform/workflow'
import { isDecentralizedModule, MODULE_LABEL } from '@/lib/platform/access-links'
import { errorInfo, type ErrorInfo } from '@/lib/automation/errors'
import { heldCount, jobRowId, jobsSummaryLine, jobTitle } from '@/lib/automation/jobs'
import { jobTiles } from '@/lib/automation/tiles'
import { withModuleHref } from '@/lib/automation/links'
import { clockOffset, serverNow } from '@/lib/automation/server-clock'
import { runJobQuestion, switchOffJobQuestion } from '@/lib/automation/questions'
import { formatCount } from '@/lib/automation/words'
import { BUTTON_TOUCH } from './look'
import { JobRow, type JobNotice } from './JobRow'
import { Notice, SignInAgain } from './Notice'
import { NoAccess } from './NoAccess'
import { SummaryTiles } from './SummaryTiles'

/**
 * What `SchedulerController` refuses with is a sentence in the MESSAGE ("This task is on hold, so it was not run. ...") and only a short label on the field ("On hold."), so a
 * refusal shows the message. The default of errorInfo (the field's sentence) would show the label.
 */
const WRITE = { prefer: 'message' } as const

interface Loaded {
  data: SchedulerPayload
  modules: PlatformRegistryPayload['modules']
  /** The moment the list was read, on the SERVER's clock (the list carries it), so "3 hours ago" is not changed by a visitor whose computer is minutes out. The visitor's clock only when the server did not say. */
  readAt: Date
}

/** A task's module, labelled from the registry (the server's own names), then the product's own list, then the key itself. */
function moduleLabel(key: string, modules: PlatformRegistryPayload['modules']): string {
  return modules.find((module) => module.key === key)?.label ?? (isDecentralizedModule(key) ? MODULE_LABEL[key] : key)
}

/** Modules with at least one task, in the registry's order, then any the registry does not declare, then the tasks no module claims. */
function groupsOf(tasks: ScheduledTask[], modules: PlatformRegistryPayload['modules']): Array<{ key: string; tasks: ScheduledTask[] }> {
  const present = new Set(tasks.map((task) => task.module ?? '_none'))
  const order = [
    ...modules.map((module) => module.key).filter((key) => present.has(key)),
    ...[...present].filter((key) => key !== '_none' && !modules.some((module) => module.key === key)),
    ...(present.has('_none') ? ['_none'] : []),
  ]

  return order.map((key) => ({ key, tasks: tasks.filter((task) => (task.module ?? '_none') === key) }))
}

/**
 * System jobs: what the server runs by itself, such as clearing old files, for the administrators of this organisation.
 *
 * This is the old Schedules page told honestly. It keeps what worked (the list, switching a job off and on for this organisation, Run now, and the schedule of the two jobs an
 * organisation may retime) and says what the page used to hide: the zone each job is read in, how long its last run took, which jobs are held and why, and which counts are
 * for the whole installation. It never offers a control whose answer it cannot explain: a job that runs for everyone has none, and a held job has no Run now.
 *
 * The page that shows it decides who sees it (administrators); this decides nothing about rights, and shows the server's refusal as a sentence if one comes.
 */
export function SystemJobsView({ moduleKey }: { moduleKey: string | null }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [token, setToken] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, RunNowResult>>({})
  const [notices, setNotices] = useState<Record<string, JobNotice>>({})
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const { confirm, confirmDialog } = useConfirm()

  useEffect(() => {
    let alive = true
    queueMicrotask(async () => {
      if (!alive) return
      setRefreshing(true)
      const [tasks, registry] = await Promise.allSettled([fetchScheduledTasks(moduleKey ?? undefined), fetchPlatformRegistry()])
      if (!alive) return
      setRefreshing(false)
      if (tasks.status === 'rejected') {
        setError(errorInfo(tasks.reason, 'The system jobs could not be loaded. Check your connection and try again.'))

        return
      }
      setError(null)
      const received = Date.now()
      setLoaded({ data: tasks.value, modules: registry.status === 'fulfilled' ? registry.value.modules : [], readAt: serverNow(clockOffset(tasks.value.now, received), received) })
    })

    return () => { alive = false }
  }, [moduleKey, token])

  const reload = useCallback(() => setToken((value) => value + 1), [])
  const say = (key: string, notice: JobNotice | null) => setNotices((current) => {
    const next = { ...current }
    if (notice) next[key] = notice
    else delete next[key]

    return next
  })

  const toggle = async (task: ScheduledTask) => {
    if (!task.task_key || saving !== null) return
    const key = task.task_key
    if (!task.disabled_here && !(await confirm({ ...switchOffJobQuestion(jobTitle(task)), tone: 'default' }))) return
    setSaving(key)
    say(jobRowId(task), null)
    try {
      // Switching on RESETS instead of writing "not disabled": no row means "follow the schedule the system ships", which is what somebody switching a job back on wants.
      // Writing a row with today's expression would freeze it, so a later improvement to the shipped schedule would never reach this organisation.
      await saveScheduleOverride(task.disabled_here ? { task_key: key, reset: true } : { task_key: key, disabled: true })
      say(jobRowId(task), { tone: 'success', text: task.disabled_here ? 'Switched on for this organisation.' : 'Switched off for this organisation.' })
      reload()
    } catch (cause) {
      say(jobRowId(task), { tone: 'error', text: errorInfo(cause, 'The change could not be saved. Check your connection and try again.', WRITE).message })
    } finally {
      setSaving(null)
    }
  }

  const runNow = async (task: ScheduledTask) => {
    if (!task.task_key || running !== null) return
    const key = task.task_key
    if (!(await confirm({ ...runJobQuestion(jobTitle(task)), tone: 'default' }))) return
    setRunning(key)
    say(jobRowId(task), null)
    setResults((current) => { const next = { ...current }; delete next[jobRowId(task)]; return next })
    try {
      const result = await runTaskNow(key)
      setResults((current) => ({ ...current, [jobRowId(task)]: result }))
      reload()
    } catch (cause) {
      say(jobRowId(task), { tone: 'error', text: errorInfo(cause, 'It could not be run. Check your connection and try again.', WRITE).message })
    } finally {
      setRunning(null)
    }
  }

  const save = async (task: ScheduledTask, boxes: CronFields) => {
    if (!task.task_key) return
    setSaving(task.task_key)
    setScheduleError(null)
    try {
      await saveScheduleOverride({ task_key: task.task_key, schedule: boxes })
      setEditing(null)
      say(jobRowId(task), { tone: 'success', text: 'Schedule saved for this organisation.' })
      reload()
    } catch (cause) {
      setScheduleError(errorInfo(cause, 'The schedule could not be saved. Check your connection and try again.', WRITE).message)
    } finally {
      setSaving(null)
    }
  }

  const reset = async (task: ScheduledTask) => {
    if (!task.task_key) return
    setSaving(task.task_key)
    setScheduleError(null)
    try {
      await saveScheduleOverride({ task_key: task.task_key, reset: true })
      setEditing(null)
      say(jobRowId(task), { tone: 'success', text: 'Back on the schedule the system ships with.' })
      reload()
    } catch (cause) {
      setScheduleError(errorInfo(cause, 'It could not go back to the shipped schedule. Check your connection and try again.', WRITE).message)
    } finally {
      setSaving(null)
    }
  }

  const data = loaded?.data
  const now = loaded?.readAt ?? new Date(0)

  return (
    <section aria-labelledby="system-jobs-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="system-jobs-heading" className="text-base font-medium text-foreground">System jobs</h2>
        <p className="max-w-prose text-sm text-muted-foreground">Jobs the server runs by itself, such as clearing old files. Only administrators see this.</p>
      </div>

      {!loaded && !error && (
        <div role="status" aria-label="Reading the system jobs" className="space-y-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-24 rounded-lg motion-reduce:animate-none" />)}
        </div>
      )}

      {!loaded && error?.forbidden && !error.noAnswer && <NoAccess title="System jobs are for administrators" reason={error.message} />}

      {!loaded && error && !(error.forbidden && !error.noAnswer) && (
        <ErrorState
          className="py-10"
          title="The system jobs could not be loaded"
          description={error.message}
          action={error.signedOut ? <SignInAgain /> : <Button type="button" className={BUTTON_TOUCH} onClick={reload}>Try again</Button>}
        />
      )}

      {loaded && error && (
        <Notice tone="caution">
          <span className="min-w-0 break-words">{error.message} What is shown may be out of date.</span>
          <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} onClick={reload}>Try again</Button>
        </Notice>
      )}

      {data && (
        <>
          <SummaryTiles label="System job figures" tiles={jobTiles(data)} />

          <div className="flex flex-wrap items-center justify-end gap-3">
            {/* The tiles say it in figures; the same facts as one sentence stay for a screen reader, which hears the figures as a list and the sentence as the summary. */}
            <p className="sr-only">{jobsSummaryLine({ total: data.summary.total, failing: data.summary.failing, held: heldCount(data) })}</p>
            <Button type="button" variant="ghost" size="sm" className={BUTTON_TOUCH} disabled={refreshing} onClick={reload} aria-label="Refresh the system jobs">
              <RefreshCw className={`size-4${refreshing ? ' animate-spin motion-reduce:animate-none' : ''}`} strokeWidth={1.5} aria-hidden="true" />
              Refresh
            </Button>
          </div>

          {data.ledger_installed && data.summary.failing > 0 && (
            <Notice tone="caution">
              <span className="min-w-0 break-words">
                {data.summary.failing === 1 ? '1 system job failed its last run.' : `${data.summary.failing} system jobs failed their last run.`} Look at “Last run” on each one to see which.
              </span>
            </Notice>
          )}

          {!data.ledger_installed && (
            <Notice tone="info">
              <span className="min-w-0 break-words">
                Last-run times are not recorded yet. Nothing writes a record when a job finishes, so “Last run” below means “not known”, not “never”. The schedule and the next run are read live and are right.
              </span>
            </Notice>
          )}

          {data.tasks.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
              {moduleKey ? 'Nothing is scheduled for this module yet.' : 'The server has no jobs scheduled.'}
            </p>
          ) : (
            <div className="space-y-4">
              {groupsOf(data.tasks, loaded.modules).map((group) => (
                // The heading exists only in the list of all jobs; in the narrowed list there is nothing for the section to be labelled by (the list inside it says "System jobs").
                // Each module's jobs are one card with a strip on top that names the module and counts its jobs: the way the K12 Scheduler groups its tasks.
                <section key={group.key} aria-labelledby={moduleKey === null ? `jobs-${group.key}` : undefined} className="overflow-hidden rounded-xl border border-border bg-card">
                  {moduleKey === null && (
                    <h3 id={`jobs-${group.key}`} className="flex flex-wrap items-baseline gap-x-2 border-b border-border bg-muted/50 px-4 py-2 text-sm font-medium text-foreground">
                      {group.key === '_none'
                        ? 'Not described by the system'
                        : isDecentralizedModule(group.key)
                          // Only a module with a screen of its own can be narrowed to; a link to any other would lead back to this same list. At least 40 px tall on a phone.
                          ? <Link href={withModuleHref(pathname, new URLSearchParams(searchParams.toString()), group.key)} className="-my-2 inline-flex min-h-10 items-center underline underline-offset-4 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8">{moduleLabel(group.key, loaded.modules)}</Link>
                          : moduleLabel(group.key, loaded.modules)}
                      {/* The space is in the text, not only in the gap: the heading's name for a screen reader is "HRMS (1)", not "HRMS(1)". */}
                      <span className="font-normal text-muted-foreground">{' '}({formatCount(group.tasks.length)})</span>
                    </h3>
                  )}
                  <ul aria-label={moduleKey === null ? undefined : 'System jobs'} className="divide-y divide-border">
                    {group.tasks.map((task) => (
                      <JobRow
                        key={jobRowId(task)}
                        task={task}
                        now={now}
                        headingLevel={moduleKey === null ? 4 : 3}
                        editing={editing === jobRowId(task)}
                        saving={saving !== null && saving === task.task_key}
                        running={running !== null && running === task.task_key}
                        result={results[jobRowId(task)]}
                        notice={notices[jobRowId(task)]}
                        scheduleError={editing === jobRowId(task) ? scheduleError : null}
                        onToggle={(clicked) => void toggle(clicked)}
                        onRun={(clicked) => void runNow(clicked)}
                        onEdit={(clicked) => { setScheduleError(null); setEditing(jobRowId(clicked)) }}
                        onCancelEdit={() => { setEditing(null); setScheduleError(null) }}
                        onSave={(clicked, boxes) => void save(clicked, boxes)}
                        onReset={(clicked) => void reset(clicked)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          <section aria-labelledby="jobs-queue" className="space-y-2 rounded-xl border border-border bg-card p-4">
            <h3 id="jobs-queue" className="text-sm font-medium text-foreground">Background work waiting</h3>
            <p className="text-xs text-muted-foreground">These counts are for the whole installation, not only this organisation: the records they come from carry no organisation.</p>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div>
                <dt className="text-muted-foreground">Waiting to run</dt>
                <dd className="font-medium tabular-nums text-foreground">{data.queue.pending === null ? 'Not known' : formatCount(data.queue.pending)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Failed</dt>
                <dd className="font-medium tabular-nums text-foreground">{data.queue.failed === null ? 'Not known' : formatCount(data.queue.failed)}</dd>
              </div>
            </dl>
          </section>
        </>
      )}

      {confirmDialog}
    </section>
  )
}
