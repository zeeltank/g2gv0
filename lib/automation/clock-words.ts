/**
 * The clock's details in words, for the "Details" under the clock strip: when it last ran, how many runs are waiting for it, how many were left half-done, and what each
 * server that runs it last reported.
 *
 * The strip's own sentence comes from the server (`message`, which already says who to ask), so this file says only the numbers behind it.
 *
 * Two rules about the words, both learned the hard way:
 *  - "How long ago" is measured from the time it is GIVEN, which the caller takes from the server's own clock (lib/automation/server-clock.ts), never from the visitor's
 *    computer, and a day is named on the ORGANISATION's calendar. When the zone is not known no day is named at all ("2 days ago", "more than a month ago"): a day named in a
 *    zone nobody chose is a wrong answer that looks right.
 *  - What a server's name and its last problem say is not assumed. An administrator is sent the host's real name and the real text of the exception (which can name a table
 *    and carry a query); everybody else is sent "Server 1" and `PLAIN_PROBLEM`. Both are printed as they come, and the plain sentence is put into a sentence of its own.
 *
 * Pure. Tested in lib/automation/clock-words.test.ts.
 */

import type { ClockHealth, ClockHost } from '@/lib/platform/automations'
import { durationWords, isKnownZone, parseInstant, relativePast } from './time'
import { countOf } from './words'

export interface DetailLine {
  label: string
  text: string
}

/** What the server says instead of the text of a problem to a person who is not an administrator (`AutomationQuery::health()`). */
export const PLAIN_PROBLEM = 'It reported a problem.'

const DAY = 24 * 60 * 60 * 1000

/** How long ago, naming the day in `zone` when a day has to be named, and by the number of days when `zone` is not known. */
function agoWords(value: string, now: Date, zone: string | null): string {
  const at = parseInstant(value)
  if (at === null) return 'at an unknown time'
  const diff = now.getTime() - at.getTime()
  if (diff < DAY || isKnownZone(zone)) return relativePast(value, now, isKnownZone(zone) ? zone : null)

  const days = Math.floor(diff / DAY)

  return days >= 30 ? 'more than a month ago' : `${days} ${days === 1 ? 'day' : 'days'} ago`
}

export function hostLine(host: ClockHost, now: Date, zone: string | null): string {
  const parts = [`last ran ${agoWords(host.last_tick_at, now, zone)}`]
  const took = durationWords(host.last_duration_ms)
  if (took) parts.push(`took ${took}`)
  parts.push(`has run ${countOf(host.ticks, 'time')} in all`)
  if (host.last_ok_at === null) parts.push('has never finished without a problem')
  else if (host.last_ok_at !== host.last_tick_at) parts.push(`last finished without a problem ${agoWords(host.last_ok_at, now, zone)}`)

  const problem = host.last_error?.trim() ?? ''
  const plain = problem === PLAIN_PROBLEM
  if (problem !== '' && !plain) parts.push(`last problem: ${problem.replace(/[.\s]+$/, '')}`)

  return `${host.host?.trim() || 'A server'}: ${parts.join(', ')}${plain ? ', and its last pass reported a problem' : ''}.`
}

/** How often the clock really starts, in words. Null from a server that does not say (older than S4-CLOCK-CONTRACT.md): the line is then left out. */
export function rhythmWords(health: Pick<ClockHealth, 'rhythm' | 'cadence_seconds'>): string | null {
  if (health.rhythm === undefined) return null
  if (health.rhythm === 'every_minute') return 'Every minute.'
  if (health.rhythm === 'slow') {
    const every = Math.max(2, Math.round((health.cadence_seconds ?? 0) / 60))

    return `Only every ${every} minutes, so a workflow can start up to ${every} minutes after its time.`
  }

  return 'Not known yet: it has not run often enough to tell.'
}

export function clockDetails(health: ClockHealth, now: Date, zone: string | null): DetailLine[] {
  const rhythm = rhythmWords(health)
  const lines: DetailLine[] = [
    ...(rhythm === null ? [] : [{ label: 'How often it runs', text: rhythm }]),
    ...(health.problem === 'failing'
      ? [{ label: 'What is wrong', text: `The clock starts${health.ledger_last_start_at ? ` (it last did ${agoWords(health.ledger_last_start_at, now, zone)})` : ''}, but each time it starts it fails, so nothing it should start gets done.` }]
      : []),
    { label: 'Last time it ran', text: health.last_tick_at ? agoWords(health.last_tick_at, now, zone) : 'It has never run.' },
    {
      label: 'Waiting to start',
      text: health.due_now <= 0
        ? 'Nothing is waiting to start.'
        : `${countOf(health.due_now, 'run')} ${health.due_now === 1 ? 'is' : 'are'} due and ${health.due_now === 1 ? 'has' : 'have'} not started yet.`,
    },
    {
      label: 'Left half-done',
      text: health.stuck_runs <= 0
        ? 'No run was left half-done.'
        : `${countOf(health.stuck_runs, 'run')} ${health.stuck_runs === 1 ? 'was' : 'were'} left half-done when the part running ${health.stuck_runs === 1 ? 'it' : 'them'} stopped.`,
    },
  ]

  return lines
}
