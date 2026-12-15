/**
 * Scheduler reads.
 *
 * Mirrors `app/Services/Platform/ScheduleReader.php`, which walks Laravel's live
 * schedule rather than a hand-kept list — so a task added to `routes/console.php`
 * appears here with no change to this file.
 *
 * ── TWO HONESTY FLAGS, AND BOTH MATTER ──────────────────────────────────────
 *
 * `available.last_run` is false until a run ledger exists AND has a row for that task.
 * Nothing currently records a scheduled pass, so every task reports it false today and
 * `last_run_at` is null. Rendering that as "Never" would be a claim about the task; it
 * is a fact about the instrumentation.
 *
 * `queue.tenant_scoped` is false, permanently. `jobs` and `failed_jobs` have no
 * `sub_institute_id`, so those counts are the whole estate's. The screen must label them
 * that way — an administrator reading a failed-job count as their organisation's would
 * be reading somebody else's number.
 */

import { platformRequest } from './client'

export interface CronFields {
  minute: string
  hour: string
  day: string
  month: string
  day_of_week: string
}

export interface ScheduledTask {
  /** The artisan command, which is also the run-ledger key. */
  key: string
  command: string | null
  description: string | null
  /**
   * The catalogue key a write addresses, or null for a scheduled event the
   * catalogue does not describe. Such an event is still listed — it runs, and
   * hiding it would be the silent omission this console exists to prevent — but
   * it cannot be overridden.
   */
  task_key: string | null
  /**
   * The task is HELD: it stays on the schedule but does not start by itself until it is released (`SCHEDULER_HOLD`, `SchedulerGuards`), which is done on the server by whoever
   * looks after it and cannot be done from this screen. Two tasks are held by default because a first start of the clock would act on a backlog for good (37 waiting approval
   * steps, 48 trashed documents). Optional because a server older than the hold reporting does not send it; the screen then says nothing about a hold rather than "not held".
   */
  held?: boolean
  /**
   * Why it is held and how to release it, as one sentence that begins "HELD: " and goes on to instructions for editing the server's environment file. The screen says the
   * reason only and never the instructions. A held task's `description` is this same sentence (the server writes it there), followed by the task's own description if it has one.
   * Null when it is not held.
   */
  held_reason?: string | null
  /** Null for an event the catalogue does not describe. */
  module: string | null
  label: string | null
  /**
   * Whether THIS organisation can change the schedule.
   *
   * Only two of the six commands accept a tenant. `events:project` drains every
   * organisation in one pass, so it cannot run on a different schedule for one of
   * them — and offering the control anyway would be a setting that is accepted
   * and never acted on.
   */
  tenant_scoped: boolean
  /** Why it cannot be changed here. Null when it can. */
  estate_reason: string | null
  /**
   * Whether this organisation may give the task another TIME (WS-011, `ScheduleReader.php:161`): only where it runs at least hourly. A task that runs once a day is tenant
   * scoped (the organisation can still switch it off and on and run it now) and NOT retimable: the server refuses another time, and shows the shipped one whatever an older
   * screen saved. Optional because a server older than that change does not send it; the screen then offers what it always offered.
   */
  retimable?: boolean
  /** The server's own sentence for a tenant-scoped task whose time is fixed; null otherwise. */
  retime_note?: string | null
  /** A time was saved earlier for this organisation, differs from the shipped one, and is not read because the task cannot be retimed. The row is kept (`overridden`). */
  override_time_ignored?: boolean
  overridden: boolean
  disabled_here: boolean
  override_updated_by: string | null
  /** The effective expression: the override where there is one. */
  expression: string
  /** What the application ships, so a changed row can show what it changed from. */
  shipped_expression: string
  schedule: CronFields
  /** The expression as a sentence, or null for a shape the describer does not cover. */
  describes: string | null
  /** The zone the expression is read in (the application's own, which is Universal time on this system), NOT the organisation's: "02:30" here is 02:30 in this zone. */
  timezone: string
  /** ISO text with an offset (`2026-12-14T16:00:00+05:30`), in `timezone`. Null when the task is switched off here, or when the expression cannot be read. */
  next_run_at: string | null
  /** A stuck task that cannot overlap reports differently from one merely due. */
  without_overlapping: boolean
  on_one_server: boolean
  in_background: boolean
  /** When the last run finished, as the ledger writes it: `2026-12-09 11:19:00.123`, in Universal time, with NO zone in the text. Read it with lib/automation/time.ts. */
  last_run_at: string | null
  /**
   * How the last pass ended: `ok`, `failed`, or `skipped` (a guard stopped it on purpose). NULL, with `available.last_run` true, is a pass that started and never reported that
   * it finished: the ledger writes the row when the pass starts and fills the status in when it ends (`TaskRunLedger::start()` and `finish()`), and `last_run_at` and the
   * duration are null with it. The server never sends the word `open`. A screen must not assume it is only ever `ok` or `failed`.
   */
  last_run_status: 'ok' | 'failed' | 'skipped' | null
  /** How long the last run took, in milliseconds. */
  last_run_duration_ms: number | null
  available: { last_run: boolean }
  source: string
}

export interface SchedulerPayload {
  tasks: ScheduledTask[]
  summary: {
    total: number
    failing: number
    never_run: number
    /** How many of these this organisation can change at all. Usually a minority. */
    configurable: number
    overridden: number
    disabled_here: number
    /** How many tasks are held. Absent from a view narrowed to one module, and from a server that does not report holds. */
    held?: number
  }
  ledger_installed: boolean
  /** The server's own clock (ISO UTC, `2026-12-18T10:30:00Z`) when it answered, on the list and on a list narrowed to one module. "Last run ... ago" is measured against this, never against the visitor's computer. Absent from an older server. */
  now?: string
  queue: {
    connection: string
    pending: number | null
    failed: number | null
    /** Always false — see the file note. */
    tenant_scoped: boolean
  }
}

/** `module` narrows to one module's own tasks — the decentralized Scheduler tab. */
export function fetchScheduledTasks(module?: string): Promise<SchedulerPayload> {
  return platformRequest<SchedulerPayload>('/scheduler/tasks', { module })
}

export interface ScheduleOverride {
  task_key: string
  schedule?: Partial<CronFields>
  disabled?: boolean
  /**
   * Throw away this organisation's override and follow the shipped schedule
   * again. Deletes the row rather than writing the current default into it, so a
   * later improvement to the shipped schedule still reaches this tenant.
   */
  reset?: boolean
}

export function saveScheduleOverride(input: ScheduleOverride): Promise<unknown> {
  return platformRequest('/scheduler/tasks', undefined, { method: 'POST', body: input })
}

export interface RunNowResult {
  task_key: string
  /** What ran and for whom (`SchedulerController::runNow()`); the screen shows its own sentence, so these are for a caller that wants them. */
  command?: string
  label?: string
  sub_institute_id?: number
  exit_code: number
  ok: boolean
  /** The first 4000 characters of what the command printed, for this one run. */
  output: string
}

/**
 * Run a tenant-scoped task now, for this organisation.
 *
 * Refused server-side for the four estate-wide tasks — the same rule `saveScheduleOverride`
 * already enforces, so the button below only ever appears where the call can succeed.
 */
export function runTaskNow(taskKey: string): Promise<RunNowResult> {
  return platformRequest<RunNowResult>('/scheduler/tasks/run', undefined, {
    method: 'POST',
    body: { task_key: taskKey },
  })
}
