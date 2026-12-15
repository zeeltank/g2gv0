/**
 * Test support for the System jobs screen: rows exactly as `ScheduleReader::tasks()` sends them, for the jobs the real schedule really has. It has no tests of its own and is
 * imported only by tests.
 *
 * Every value here was read from the server, not invented:
 *  - the commands, their times and their guards from `routes/console.php` (`leave:escalate` is hourly, `readiness:recompute` is daily at 02:00, `events:project` every five
 *    minutes, `documents:purge-trash` daily at 03:00);
 *  - the labels, the module and `tenant_scoped` from the catalogue (`config/platform_services.php`, `tasks`);
 *  - the held sentence from `SchedulerGuards::heldNote()`. A held entry has no description of its own, so the server's `description` IS that sentence (`TaskRunLedger::track()`
 *    writes `SchedulerGuards::describe()` into it); the screen has to cope with a description that begins "HELD:";
 *  - the three fields of the 15 Dec change (`retimable`, `retime_note`, `override_time_ignored`) from `ScheduleReader.php:152-193`, where a task that runs less often than
 *    hourly is not retimable;
 *  - a run the ledger has written but not closed has `status` NULL and no time (`TaskRunLedger::start()` writes only `started_at`); the server never sends the word "open";
 *  - the ledger's times are the database's plain `2026-12-18 07:00:00.123`, in Universal time, with no zone in the text.
 */
import type { ScheduledTask, SchedulerPayload } from '../platform/scheduler'

/** `SchedulerGuards::heldNote('leave.escalate')`, word for word. */
export const LEAVE_HELD_NOTE = 'HELD: escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it. '
  + 'Release it by removing its key from SCHEDULER_HOLD in the environment file (then clear the configuration cache); read `php artisan scheduler:preflight` first.'

/** `SchedulerGuards::heldNote('documents.purge_trash')`, word for word. */
export const PURGE_HELD_NOTE = 'HELD: it deletes trashed documents and their files for good, and a backlog of them is waiting, so the first start of the clock must not act on it. '
  + 'Release it by removing its key from SCHEDULER_HOLD in the environment file (then clear the configuration cache); read `php artisan scheduler:preflight` first.'

/** `TenantTaskSchedule::FIXED_TIME`, word for word. */
export const FIXED_TIME = 'This task runs at a fixed time for the whole installation, so its time cannot be changed for one organisation. You can switch it off or on for yours.'

const EVERYTHING = { day: '*', month: '*', day_of_week: '*' }

/** A row with every field the server sends, as an hourly job that an organisation may retime; override what a case needs. */
export function scheduledTask(over: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    key: 'leave:escalate', command: 'leave:escalate', task_key: 'leave.escalate', held: false, held_reason: null, label: 'Escalate overdue leave approvals', module: 'hrms',
    tenant_scoped: true, estate_reason: null, retimable: true, retime_note: null, override_time_ignored: false, overridden: false, disabled_here: false, override_updated_by: null,
    description: null, expression: '0 * * * *', shipped_expression: '0 * * * *', schedule: { minute: '0', hour: '*', ...EVERYTHING }, describes: 'Hourly, on the hour',
    timezone: 'UTC', next_run_at: '2026-12-18T11:00:00+00:00', without_overlapping: true, on_one_server: true, in_background: true,
    last_run_at: '2026-12-18 07:00:00.123', last_run_status: 'ok', last_run_duration_ms: 2400, available: { last_run: true }, source: 'routes/console.php',
    ...over,
  }
}

/** `leave:escalate` as it is on a server that holds it (the default): its description is the held sentence, and its last pass was skipped on purpose. */
export function heldLeaveEscalate(over: Partial<ScheduledTask> = {}): ScheduledTask {
  return scheduledTask({
    held: true, held_reason: LEAVE_HELD_NOTE, description: LEAVE_HELD_NOTE, last_run_at: '2026-12-18 10:00:00.000', last_run_status: 'skipped', last_run_duration_ms: null, ...over,
  })
}

/** `readiness:recompute`: tenant scoped but daily at 02:00, so an organisation cannot give it another time. */
export function readinessRecompute(over: Partial<ScheduledTask> = {}): ScheduledTask {
  return scheduledTask({
    key: 'readiness:recompute', command: 'readiness:recompute', task_key: 'readiness.recompute', label: 'Recompute readiness gates', module: 'organization',
    retimable: false, retime_note: FIXED_TIME, expression: '0 2 * * *', shipped_expression: '0 2 * * *', schedule: { minute: '0', hour: '2', ...EVERYTHING }, describes: 'Daily at 02:00',
    next_run_at: '2026-12-19T02:00:00+00:00', in_background: false, last_run_duration_ms: 300, ...over,
  })
}

/** `events:project`: one pass for every organisation, so nothing about it can be changed for one of them. */
export function eventsProject(over: Partial<ScheduledTask> = {}): ScheduledTask {
  return scheduledTask({
    key: 'events:project', command: 'events:project', task_key: 'events.project', label: 'Drain the event store into its projections', module: 'events',
    tenant_scoped: false, estate_reason: 'One pass drains every organisation together.', retimable: false, retime_note: null,
    expression: '*/5 * * * *', shipped_expression: '*/5 * * * *', schedule: { minute: '*/5', hour: '*', ...EVERYTHING }, describes: 'Every 5 minutes',
    next_run_at: '2026-12-18T10:35:00+00:00', in_background: false, ...over,
  })
}

/** `documents:purge-trash`: held by default and for the whole installation, with a time an organisation saved earlier that nothing reads. */
export function heldDocumentsPurge(over: Partial<ScheduledTask> = {}): ScheduledTask {
  return scheduledTask({
    key: 'documents:purge-trash', command: 'documents:purge-trash', task_key: 'documents.purge_trash', label: 'Purge document trash', module: 'events',
    held: true, held_reason: PURGE_HELD_NOTE, description: PURGE_HELD_NOTE, tenant_scoped: false, estate_reason: 'One pass covers the whole database of this server.',
    retimable: false, retime_note: null, overridden: true, expression: '0 3 * * *', shipped_expression: '0 3 * * *', schedule: { minute: '0', hour: '3', ...EVERYTHING },
    describes: 'Daily at 03:00', next_run_at: '2026-12-19T03:00:00+00:00', in_background: false, last_run_at: '2026-12-18 10:00:00.000', last_run_status: 'skipped',
    last_run_duration_ms: null, ...over,
  })
}

/** The moment the System jobs tests treat as now on the server: 10:30 on 18 December 2026, in the text the server writes (`gmdate('Y-m-d\TH:i:s\Z')`). */
export const SERVER_NOW = '2026-12-18T10:30:00Z'

/** What `ScheduleReader::tasks()` sends for these rows: the whole installation's summary, with `held`, and the server's clock. */
export function schedulerPayload(tasks: ScheduledTask[], over: Partial<SchedulerPayload> = {}): SchedulerPayload {
  return {
    tasks,
    summary: {
      total: tasks.length,
      failing: tasks.filter((t) => t.last_run_status === 'failed').length,
      never_run: tasks.filter((t) => !t.available.last_run).length,
      configurable: tasks.filter((t) => t.tenant_scoped).length,
      overridden: tasks.filter((t) => t.overridden).length,
      held: tasks.filter((t) => t.held).length,
      disabled_here: tasks.filter((t) => t.disabled_here).length,
    },
    ledger_installed: true,
    // The server's clock when it answered (`SchedulerController::index()` adds it last, to the whole list and to a list narrowed to a module). The System jobs tests fix "now" at this moment.
    now: SERVER_NOW,
    queue: { connection: 'database', pending: 8, failed: 2, tenant_scoped: false },
    ...over,
  }
}

/** What `SchedulerController::index()` sends when `?module=` narrows the list: the same rows, and a summary WITHOUT `held` (the controller rebuilds it and leaves it out). */
export function narrowedPayload(tasks: ScheduledTask[], over: Partial<SchedulerPayload> = {}): SchedulerPayload {
  const full = schedulerPayload(tasks, over)
  const { held: _held, ...summary } = full.summary

  return { ...full, summary }
}

// ─── what the scheduler's two write endpoints refuse, word for word (SchedulerController.php) ─────────────────────────────────────────────────

/** A failed answer as the fake server sends it: `{ __status, message, errors }`. The same shape `failure()` in screen-kit.ts builds. */
export interface Refusal {
  __status: number
  message: string
  errors: Record<string, string[]>
}

/**
 * What `SchedulerController::save()` (`kind: 'save'`) and `::runNow()` (`kind: 'run'`) refuse, for the rows the screen was given, in the order the controller checks.
 *
 * The explanation is the MESSAGE; the field map carries only the short label a form would mark ("On hold."). A screen that shows the label instead of the message passes any
 * test whose fake sends an empty field map, which is how the first version of this screen passed.
 *
 * `running` lists the catalogue keys whose scheduled pass is going right now (the scheduler's own overlap lock), which the rows do not say.
 */
export function schedulerRefusal(
  tasks: ScheduledTask[], kind: 'save' | 'run', body: Record<string, unknown> | undefined, running: string[] = [],
): Refusal | null {
  const taskKey = String(body?.task_key ?? '').trim()
  const found = tasks.find((t) => t.task_key === taskKey)
  if (!found) return { __status: 422, message: 'That is not a scheduled task this platform declares.', errors: { task_key: ['Unknown task.'] } }

  if (!found.tenant_scoped) {
    const reason = found.estate_reason ?? 'This task is not configurable per organisation.'

    return {
      __status: 422,
      message: kind === 'save'
        ? `This task runs for the whole installation and cannot be scheduled per organisation. ${reason}`
        : `This task runs for the whole installation and cannot be run for one organisation. ${reason}`,
      errors: { task_key: ['Not configurable per organisation.'] },
    }
  }

  if (kind === 'run') {
    if (found.held === true) {
      const clause = /^HELD:\s*([\s\S]*?)\.\s/.exec(found.held_reason ?? '')?.[1] ?? 'it was held back on purpose until its backlog has been looked at'

      return {
        __status: 422,
        message: `This task is on hold, so it was not run. ${clause.charAt(0).toUpperCase()}${clause.slice(1)}. Whoever looks after the server has to release the hold; it cannot be released from this screen.`,
        errors: { task_key: ['On hold.'] },
      }
    }
    if (running.includes(taskKey)) {
      return { __status: 422, message: 'This task is already running, started by the schedule, so it was not run again. Try again in a few minutes.', errors: { task_key: ['Already running.'] } }
    }

    return null
  }

  // A save that changes the time of a task that cannot be retimed names the boxes that differ; sending the shipped time back is not a change.
  if (found.retimable === false && body?.schedule && typeof body.schedule === 'object') {
    const shipped = found.shipped_expression.trim().split(/\s+/)
    const names = ['minute', 'hour', 'day', 'month', 'day_of_week']
    const changed: Record<string, string[]> = {}
    names.forEach((name, index) => {
      const given = (body.schedule as Record<string, unknown>)[name]
      if (given !== undefined && given !== null && String(given).trim() !== shipped[index]) changed[name] = [FIXED_TIME]
    })
    if (Object.keys(changed).length > 0) return { __status: 422, message: FIXED_TIME, errors: changed }
  }

  return null
}
