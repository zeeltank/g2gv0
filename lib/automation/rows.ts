/**
 * What a row of the Workflows list says and allows, in words a colleague could repeat.
 *
 * The row component draws; this file decides the words and which buttons exist, so both can be tested without a browser. Two rules run through it:
 *
 *  - A button exists only when the server said the person may use it (`can.*`). The server decides again on every call, so this is never the only guard, but a person must
 *    never be shown a button whose answer is "no".
 *  - Every time is written in the row's own zone with the zone named, and "ago" never points into the future.
 *
 * Pure. Tested in lib/automation/rows.test.ts.
 */

import type { AutomationDetail, AutomationRow } from '@/lib/platform/automations'
import { formatInZone, hasPassed, parseInstant, relativePast } from './time'
import { weekWords } from './words'

/** A slot at most this late still counts as on time (the clock looks once a minute, and a held lock can add a little). Matches the engine's own rule. */
const ON_TIME_MS = 5 * 60_000

type LastRunFields = Pick<AutomationRow, 'last_run' | 'zone'>

/** "Done, 2 hours ago", "Failed, yesterday", "Has not run yet". The word is the server's (`status_label`), the time is worked out here in the row's zone. */
export function lastRunLine(row: LastRunFields, now: Date): string {
  const last = row.last_run
  if (!last) return 'Has not run yet'
  if (!last.at) return last.status_label

  return `${last.status_label}, ${relativePast(last.at, now, row.zone)}`
}

/**
 * When it starts next: "Next run Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)". Null for a workflow with no next time (a manual one, an event one, a paused one).
 *
 * A time that has passed is NOT shown as the next run: the clock should have started it. Within five minutes it is "Due now" (the clock looks once a minute); later it says
 * "Was due ... and has not started", which is the plain statement of what a stopped clock looks like from here.
 */
export function nextRunLine(row: Pick<AutomationRow, 'next_run_at' | 'zone'>, now: Date): string | null {
  const next = parseInstant(row.next_run_at)
  if (!next) return null

  const label = formatInZone(next, row.zone) as string
  if (!hasPassed(row.next_run_at, now)) return `Next run ${label}`

  return now.getTime() - next.getTime() <= ON_TIME_MS ? 'Due now' : `Was due ${label} and has not started`
}

export function weekLine(row: Pick<AutomationRow, 'runs_7d'>): string {
  return weekWords(row.runs_7d)
}

export function ownerLine(row: Pick<AutomationRow, 'owner'>): string {
  const name = row.owner.name?.trim()

  return name ? name : 'Owner not known'
}

/**
 * Why a workflow needs attention, in one sentence, or null when it does not.
 *
 * A paused workflow carries the server's own sentence ("Paused by hand.", "Paused after 5 failed runs in a row."). A workflow whose last run failed says so. Both can be true
 * at once (it paused itself BECAUSE its runs failed), and then both are said.
 */
export function attentionLine(row: Pick<AutomationRow, 'status' | 'paused_reason' | 'last_run' | 'needs_attention'>): string | null {
  const parts: string[] = []
  if (row.status === 'paused') parts.push(row.paused_reason?.trim() || 'It is paused.')
  if (row.last_run?.status === 'failed') parts.push('The last run failed.')
  if (parts.length === 0 && row.needs_attention) parts.push('It needs a look.')

  return parts.length === 0 ? null : parts.join(' ')
}

/**
 * The sentence above the upcoming times in the detail drawer. A workflow that is not on has no times and says why; one that starts when something happens has none by
 * nature, and says that instead of an empty list.
 */
export function whenIntro(detail: Pick<AutomationDetail, 'status' | 'trigger_kind' | 'next_runs'> & { schedule?: Pick<NonNullable<AutomationDetail['schedule']>, 'finished'> | null }): string {
  if (detail.status === 'draft') return 'It is a draft, so it does not run yet.'
  if (detail.status === 'paused') return 'It is paused, so it will not start by itself.'
  if (detail.status === 'archived') return 'It is archived and will not run again.'
  if (detail.trigger_kind === 'event') return 'It starts by itself when that happens, so it has no set times.'
  if (detail.trigger_kind === 'manual') return 'It starts only when someone presses Run.'
  // The server says when a schedule has nothing left to do (a once-only reminder that has fired, a rule that has run out): that is a finished schedule, not a failure to work
  // one out.
  if (detail.next_runs.length === 0 && detail.schedule?.finished) return 'It has finished: its last time has passed.'
  if (detail.next_runs.length === 0) return 'No upcoming time could be worked out from its schedule.'

  return detail.next_runs.length === 1 ? 'The next time it runs:' : `The next ${detail.next_runs.length} times it runs:`
}

export type RowActionId = 'run' | 'edit' | 'pause' | 'resume' | 'archive'

export interface RowAction {
  id: RowActionId
  label: string
}

/**
 * The actions this person may take on this workflow, in the order they are drawn, from the server's `can` and the workflow's status. "Pause" and "Start again" share one
 * ability (`can.pause`) because the server treats them as one: pause when it is on, start again when it is paused. A draft is neither on nor paused, so it has neither.
 */
export function rowActions(row: Pick<AutomationRow, 'can' | 'status'>): RowAction[] {
  const out: RowAction[] = []
  if (row.can.edit) out.push({ id: 'edit', label: 'Edit' })
  if (row.can.run) out.push({ id: 'run', label: 'Run now' })
  if (row.can.pause && row.status === 'active') out.push({ id: 'pause', label: 'Pause' })
  if (row.can.pause && row.status === 'paused') out.push({ id: 'resume', label: 'Start again' })
  if (row.can.archive) out.push({ id: 'archive', label: 'Archive' })

  return out
}
