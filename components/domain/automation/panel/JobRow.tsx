'use client'

import { useId, useState } from 'react'
import { ChevronDown, Loader2, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CronFields, RunNowResult, ScheduledTask } from '@/lib/platform/scheduler'
import { canEditSchedule, guardWords, heldWords, jobDescription, jobLastLine, jobNextLine, jobScheduleWords, jobTitle, jobZoneWords, overrideNote, retimeWords } from '@/lib/automation/jobs'
import { cn } from '@/lib/utils'
import { BUTTON_TOUCH, CHIP_BASE, chipFor } from './look'
import { Notice } from './Notice'
import { ScheduleEditor } from './ScheduleEditor'

export interface JobNotice {
  tone: 'success' | 'error'
  text: string
}

/**
 * One system job: its name and what it does, when it runs and in which zone, when it runs next, how its last run went and how long it took, and, for an administrator, the
 * controls the server allows for this organisation.
 *
 * Nothing here offers a control whose answer cannot be explained. A job that runs for the whole installation says so and offers nothing. A job that runs less often than
 * hourly keeps its time (the server refuses another), so it offers no "Edit schedule" and says so in the server's own sentence. A HELD job says it will not start by itself,
 * says why and who to ask, and has no Run now (a hold that a button could skip would be no hold). A saved schedule that the job does not use is said to be kept and not used.
 * The held sentence the server writes is never printed: it ends in instructions for editing the server's environment file.
 *
 * `headingLevel` is the level of the job's own name, one below the heading above it: a job sits under its module's heading (level 4 under 3) in the list of all jobs, and
 * straight under the page's heading (level 3 under 2) in the list narrowed to one module.
 */
export function JobRow({ task, now, headingLevel, editing, saving, running, result, notice, scheduleError, onToggle, onRun, onEdit, onCancelEdit, onSave, onReset }: {
  task: ScheduledTask
  now: Date
  headingLevel: 3 | 4
  editing: boolean
  saving: boolean
  running: boolean
  result: RunNowResult | undefined
  notice: JobNotice | undefined
  scheduleError: string | null
  onToggle: (task: ScheduledTask) => void
  onRun: (task: ScheduledTask) => void
  onEdit: (task: ScheduledTask) => void
  onCancelEdit: () => void
  onSave: (task: ScheduledTask, boxes: CronFields) => void
  onReset: (task: ScheduledTask) => void
}) {
  const detailsId = useId()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const held = heldWords(task)
  const next = jobNextLine(task)
  const note = overrideNote(task)
  const guards = guardWords(task)
  const title = jobTitle(task)
  const description = jobDescription(task)
  const fixedTime = retimeWords(task)
  const Title = headingLevel === 3 ? 'h3' : 'h4'
  const failed = task.last_run_status === 'failed'
  const ownSchedule = task.expression !== task.shipped_expression
  const busy = saving || running
  const canControl = task.tenant_scoped && task.task_key !== null

  return (
    <li data-job={task.key} className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 space-y-1">
          <Title className="break-words text-sm font-medium text-foreground">{title}</Title>
          {description && <p className="break-words text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {held && <span className={cn(CHIP_BASE, chipFor('warning'))}>Held</span>}
          {task.disabled_here && <span className={cn(CHIP_BASE, chipFor('warning'))}>Off for this organisation</span>}
          {failed && <span className={cn(CHIP_BASE, chipFor('bad'))}>Failed its last run</span>}
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
        <li className="break-words">{jobScheduleWords(task)}</li>
        <li className="break-words">Time zone: {jobZoneWords(task)}</li>
        {next && <li className="break-words">{next}</li>}
        <li className="break-words">{jobLastLine(task, now)}</li>
      </ul>

      {held && (
        <div className="space-y-1 text-sm text-foreground">
          <p className="break-words font-medium">{held.headline}</p>
          {held.why && <p className="break-words">{held.why}</p>}
          <p className="break-words text-muted-foreground">{held.release}</p>
        </div>
      )}

      {note && <p className="break-words text-sm text-muted-foreground">{note}</p>}

      {!task.tenant_scoped && (
        <p className="break-words text-sm text-muted-foreground">
          Runs for the whole installation, so it cannot be changed for one organisation.{task.estate_reason ? ` ${task.estate_reason}` : ''}
        </p>
      )}

      {canControl && !editing && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} disabled={busy} onClick={() => onToggle(task)}>
              {task.disabled_here ? 'Switch on' : 'Switch off'}
            </Button>
            {!task.disabled_here && held === null && (
              <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} disabled={busy} aria-busy={running || undefined} onClick={() => onRun(task)}>
                {running ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" /> : <Play className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                {running ? 'Running…' : 'Run now'}
              </Button>
            )}
            {!task.disabled_here && canEditSchedule(task) && (
              <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} disabled={busy} onClick={() => onEdit(task)}>Edit schedule</Button>
            )}
          </div>
          {fixedTime && <p className="break-words text-sm text-muted-foreground">{fixedTime}</p>}
          {task.disabled_here && ownSchedule && (
            <p className="text-xs text-muted-foreground">Switching it on also goes back to the schedule the system ships with.</p>
          )}
        </div>
      )}

      {canControl && editing && (
        <ScheduleEditor
          task={task}
          headingLevel={headingLevel === 3 ? 4 : 5}
          busy={saving}
          error={scheduleError}
          onSave={(boxes) => onSave(task, boxes)}
          onReset={() => onReset(task)}
          onCancel={onCancelEdit}
        />
      )}

      {notice && <Notice tone={notice.tone}><span className="min-w-0 break-words">{notice.text}</span></Notice>}

      {result && (
        <div className="space-y-1">
          <Notice tone={result.ok ? 'success' : 'error'}>
            <span className="min-w-0 break-words">{result.ok ? 'It ran and finished without a problem.' : 'It ran and reported a problem.'}</span>
          </Notice>
          {result.output && (
            <details className="text-xs">
              <summary className="min-h-10 cursor-pointer text-muted-foreground sm:min-h-8">What it printed</summary>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-3 font-mono text-foreground">{result.output}</pre>
            </details>
          )}
        </div>
      )}

      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(BUTTON_TOUCH, '-ml-3 font-normal text-muted-foreground')}
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={() => setDetailsOpen((value) => !value)}
        >
          More about this job
          <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', detailsOpen && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
        </Button>
        <dl id={detailsId} hidden={!detailsOpen} className="grid gap-x-4 gap-y-2 pt-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Schedule as written</dt>
          <dd className="font-mono text-foreground">{task.expression}</dd>
          {ownSchedule && (
            <>
              <dt className="text-muted-foreground">Shipped as</dt>
              <dd className="font-mono text-foreground">{task.shipped_expression}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Name used by the system</dt>
          <dd className="break-words font-mono text-foreground">{task.key}</dd>
          {guards.length > 0 && (
            <>
              <dt className="text-muted-foreground">How it is guarded</dt>
              <dd className="text-foreground"><ul className="list-disc space-y-1 pl-5">{guards.map((guard) => <li key={guard}>{guard}</li>)}</ul></dd>
            </>
          )}
          {task.override_updated_by && (
            <>
              <dt className="text-muted-foreground">Last changed for this organisation by</dt>
              <dd className="break-words text-foreground">{task.override_updated_by}</dd>
            </>
          )}
        </dl>
      </div>
    </li>
  )
}
