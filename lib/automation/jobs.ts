/**
 * What the System jobs screen says about a job the server runs by itself, in words an administrator can read without knowing the scheduler.
 *
 * Everything the server already sends and the older page hid is said here: the zone the job is read in, how long the last run took, whether it is HELD and why, and whether
 * this organisation may give the job another time. Where the server sends a sentence of its own it is shown only when it is plain: the held sentence ends in instructions for
 * editing the server's environment file, which nobody who reads this screen can follow, so it is cut to the reason and the screen says who to ask.
 *
 * Pure. Tested in lib/automation/jobs.test.ts.
 */

import type { ScheduledTask, SchedulerPayload } from '@/lib/platform/scheduler'
import { CUSTOM_SCHEDULE, describeCron, type CronBoxes } from './cron-words'
import { durationWords, formatInZone, relativePast, zoneDisplayName } from './time'
import { countOf, joinWithAnd } from './words'

/** The name a person knows the job by: the catalogue's label, else the command, else its key. */
export function jobTitle(task: Pick<ScheduledTask, 'label' | 'command' | 'key'>): string {
  return task.label?.trim() || task.command?.trim() || task.key
}

/**
 * What tells one job row from another, for the screen's own bookkeeping (a React key, which row is being edited, whose notice is whose). `key` is the artisan command, and two jobs
 * may share one command with different arguments (the knowledge-graph load for leave and for payroll is `kg:ingest-hr-activity` twice, at 03:25 and 03:35), so it is NOT unique:
 * two rows with one key made React warn, and a notice or an editor opened on one appeared on both. The catalogue key tells them apart where there is one; 22 of the 41 jobs the
 * server lists today have none (`task_key` is null), so the rest are told apart by their schedule as well. Two entries with one command AND one schedule are one job listed twice,
 * which `scheduler:preflight` already refuses ("a command is scheduled twice").
 */
export function jobRowId(task: Pick<ScheduledTask, 'key' | 'task_key' | 'expression'>): string {
  return task.task_key ?? `${task.key} ${task.expression}`
}

/** "02:30 * * * *" is not five boxes; this reads one expression as the five. Null when it is not five words. */
export function splitExpression(expression: string): CronBoxes | null {
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) return null

  return { minute: parts[0], hour: parts[1], day: parts[2], month: parts[3], day_of_week: parts[4] }
}

/**
 * When it runs, as a sentence: this file's reading of the five boxes, or "Custom schedule" for a valid shape it will not put into a plain sentence, or a statement that the
 * schedule is not valid.
 *
 * The server's own sentence (`describes`) is NOT used as a fallback. It is written for the shapes the server knows, and for others it is wrong in ways nobody would notice:
 * it says "Every 7 minutes" for a step of seven (the gaps are 7, 7, ... and then 4) and "Daily at 25:00" for an hour no clock has, which is a job that never runs.
 */
export function jobScheduleWords(task: Pick<ScheduledTask, 'schedule'>): string {
  const reading = describeCron(task.schedule)
  if (reading.kind === 'plain') return reading.text
  if (reading.kind === 'invalid') return `The schedule of this job is not valid, so it will not run. ${reading.text}`

  return CUSTOM_SCHEDULE
}

/** Whether this organisation may change the job at all: it runs per organisation and the catalogue describes it. */
function canControl(task: Pick<ScheduledTask, 'tenant_scoped' | 'task_key'>): boolean {
  return task.tenant_scoped && task.task_key !== null
}

/**
 * Whether to offer "Edit schedule". Only where the server says the time can be changed: a job that runs less often than hourly refuses another time (and shows the shipped
 * one whatever was saved), so a form for it is a form whose answer is "no". A server that does not say (`retimable` absent) is not taken to have said no.
 */
export function canEditSchedule(task: Pick<ScheduledTask, 'tenant_scoped' | 'task_key' | 'retimable'>): boolean {
  return canControl(task) && task.retimable !== false
}

/** The server's own sentence for why the time of a job cannot be changed here, or null when it can, when the job is not per organisation (it has its own reason), or when the server gave none. */
export function retimeWords(task: Pick<ScheduledTask, 'tenant_scoped' | 'task_key' | 'retimable' | 'retime_note'>): string | null {
  if (!canControl(task) || task.retimable !== false) return null

  return task.retime_note?.trim() || null
}

/** The zone the job's times are read in. The system's own zone is Universal time, which is not the organisation's, and the screen says so. */
export function jobZoneWords(task: Pick<ScheduledTask, 'timezone'>): string {
  return zoneDisplayName(task.timezone || 'UTC')
}

export function jobNextLine(task: Pick<ScheduledTask, 'next_run_at' | 'timezone' | 'disabled_here' | 'held'>): string | null {
  if (task.disabled_here) return 'Switched off for this organisation, so it will not run here.'
  if (task.held === true) return null
  if (!task.next_run_at) return 'The schedule could not be read, so no next time can be shown.'

  const label = formatInZone(task.next_run_at, task.timezone)

  return label ? `Next run ${label}` : 'The schedule could not be read, so no next time can be shown.'
}

/**
 * "Last run: Done, 3 hours ago, took 2 seconds". The ledger is honest about two more endings than "ok" and "failed": a guard that stopped the job on purpose, and a pass that
 * started and never reported that it finished. The second is the row the ledger writes when a pass STARTS (`last_run_status` null, no time, no duration) with
 * `available.last_run` true; it is not "Ran", which says that it finished.
 */
export function jobLastLine(task: Pick<ScheduledTask, 'available' | 'last_run_at' | 'last_run_status' | 'last_run_duration_ms' | 'timezone'>, now: Date): string {
  if (!task.available.last_run) return 'Last run: not recorded'

  const when = task.last_run_at ? relativePast(task.last_run_at, now, task.timezone) : null
  const took = durationWords(task.last_run_duration_ms)
  const tookText = took ? `took ${took}` : null
  const parts = (...items: Array<string | null>) => items.filter((item): item is string => item !== null).join(', ')

  switch (task.last_run_status) {
    case 'ok': return `Last run: ${parts('Done', when, tookText)}`
    case 'failed': return `Last run: ${parts('Failed', when, tookText)}`
    case 'skipped': return `Last run: ${parts('Skipped on purpose, it did not start', when)}`
    default:
      // No status: the pass was written when it started and has not been closed. With a time the ledger still has an ending for it that this screen was not given.
      return when === null ? 'Last run: Started, and has not reported that it finished' : `Last run: ${parts('Ran', when, tookText)}`
  }
}

export interface HeldWords {
  /** Always the same plain statement. */
  headline: string
  /** Why it is held, as a sentence; null when the server's sentence has no reason in it that can be shown. */
  why: string | null
  /** Who can release it. Always the same plain sentence: the server's own instructions are for the person who edits its environment file. */
  release: string
}

/** It does not say who releases it, because it is not an administrator of an organisation: the server says it cannot be done from this screen. */
export const HELD_HEADLINE = 'Held: it will not start by itself.'
export const HELD_RELEASE = 'Ask the person who looks after the server to release it.'

/** What marks the instructions in the server's sentence, and so what must never be printed. */
const ENVIRONMENT_WORDS = /SCHEDULER_HOLD|environment file|configuration cache|php artisan|preflight|`/i

/** The reason out of a "HELD: {reason}. Release it by ..." sentence, capitalised, with its full stop; null when the sentence is not in that shape. */
function reasonOf(sentence: string): string | null {
  const match = /^HELD:\s*([\s\S]*?)\.(?:\s|$)/.exec(sentence.trim())
  const reason = match?.[1].trim() ?? ''
  if (reason === '' || ENVIRONMENT_WORDS.test(reason)) return null

  return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`
}

/**
 * The hold, in words, or null when the task is not held. A task whose `held` the server did not send is treated as not held, because nothing says it is.
 *
 * The reason comes from `held_reason`, else from the description (a task with no description of its own has the held sentence there). A sentence that is not in the usual
 * shape is shown whole only when it says nothing about the environment file; otherwise the reason is left out and the headline and who to ask are still said.
 */
export function heldWords(task: Pick<ScheduledTask, 'held' | 'held_reason' | 'description'>): HeldWords | null {
  if (task.held !== true) return null

  const sentence = task.held_reason?.trim() || (/^HELD:/i.test(task.description?.trim() ?? '') ? task.description!.trim() : '')
  if (sentence === '') return { headline: HELD_HEADLINE, why: null, release: HELD_RELEASE }
  if (/^HELD:/i.test(sentence)) return { headline: HELD_HEADLINE, why: reasonOf(sentence), release: HELD_RELEASE }

  return { headline: HELD_HEADLINE, why: ENVIRONMENT_WORDS.test(sentence) ? null : sentence, release: HELD_RELEASE }
}

/**
 * What the job says about itself, without the held sentence. The server writes the held sentence INTO the description of a held job (`TaskRunLedger::track()`), in front of
 * whatever description it had, and a scheduled command usually has none, so the description of a held job is normally that sentence and nothing else. Printing it would say
 * the reason twice and put the environment-file instructions on the screen.
 */
export function jobDescription(task: Pick<ScheduledTask, 'description' | 'held_reason'>): string | null {
  const text = task.description?.trim() ?? ''
  if (text === '') return null
  if (!/^HELD:/i.test(text)) return text

  const note = task.held_reason?.trim() ?? ''
  const rest = note !== '' && text.startsWith(note) ? text.slice(note.length).trim() : ''

  return rest === '' || /^HELD:/i.test(rest) ? null : rest
}

/** How many jobs are held. The server's summary has the number, except when the list is narrowed to one module: that summary is rebuilt without it, so the rows are counted. */
export function heldCount(payload: Pick<SchedulerPayload, 'tasks' | 'summary'>): number {
  return payload.summary.held ?? payload.tasks.filter((task) => task.held === true).length
}

/** The guards a job has, in plain words. */
export function guardWords(task: Pick<ScheduledTask, 'without_overlapping' | 'on_one_server' | 'in_background'>): string[] {
  const out: string[] = []
  if (task.without_overlapping) out.push('Skips a run if the last one has not finished')
  if (task.on_one_server) out.push('Starts on one server only, even when several share the work')
  if (task.in_background) out.push('Runs in the background, and the scheduler does not wait for it')

  return out
}

/** Notes about this organisation's own settings for the job, or null when there is nothing to say. */
export function overrideNote(
  task: Pick<ScheduledTask, 'tenant_scoped' | 'overridden' | 'expression' | 'shipped_expression' | 'disabled_here' | 'override_time_ignored'>,
): string | null {
  if (!task.tenant_scoped && task.overridden) return 'A schedule saved earlier for this organisation is kept, but this job does not use it.'
  if (task.tenant_scoped && task.override_time_ignored === true) return 'A time saved earlier for this organisation is kept, but it is not used: this job runs at its fixed time.'
  if (!task.tenant_scoped || !task.overridden || task.expression === task.shipped_expression) return null

  const shipped = splitExpression(task.shipped_expression)
  const shippedWords = shipped ? describeCron(shipped) : null

  return shippedWords && shippedWords.kind === 'plain'
    ? `This organisation has its own schedule. By default the job ${shippedWords.text.charAt(0).toLowerCase()}${shippedWords.text.slice(1)}.`
    : 'This organisation has its own schedule instead of the one the system ships.'
}

/** "25 system jobs: 2 failed their last run and 1 held". */
export function jobsSummaryLine(summary: Pick<SchedulerPayload['summary'], 'total' | 'failing'> & { held?: number }): string {
  const extras: string[] = []
  if (summary.failing > 0) extras.push(`${summary.failing} failed ${summary.failing === 1 ? 'its' : 'their'} last run`)
  if ((summary.held ?? 0) > 0) extras.push(`${summary.held} held`)

  return extras.length === 0 ? countOf(summary.total, 'system job') : `${countOf(summary.total, 'system job')}: ${joinWithAnd(extras)}`
}
