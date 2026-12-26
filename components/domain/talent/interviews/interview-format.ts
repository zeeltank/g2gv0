import type { BriefRound, BriefVerdict, InterviewStatusKey, MyInterviewRow, RoundBand } from '@/types/my-interviews'
import { formatDay } from '../my-talent-shared'

/**
 * The words of "My interviews" (Talent interviewer programme, wave 1, 26 Dec 2026), kept out of the screens so each can be read and tested on its own.
 *
 * Plain English, sentence case. A test is "Test N of M" and an interview is "Interview N". How a test went is one of five bands, never a mark; a band always has its word, and its colour is
 * only ever a second way of saying the same thing.
 */

/** "Strong", "Meets the bar", "Borderline", "Below the bar", "Not marked yet": the only words a test result is given in. */
export const BAND_WORDS: Record<RoundBand, string> = {
  strong: 'Strong',
  meets: 'Meets the bar',
  borderline: 'Borderline',
  below: 'Below the bar',
  pending: 'Not marked yet',
}

export type ChipVariant = 'success' | 'warning' | 'inactive' | 'primary' | 'error'

/** Green for a result at or over the bar, amber for one short of it (it is information for the interview, not an alarm), grey for no result yet. */
export function bandVariant(band: RoundBand): ChipVariant {
  if (band === 'strong' || band === 'meets') return 'success'
  if (band === 'borderline' || band === 'below') return 'warning'
  return 'inactive'
}

/** An interview that is still to come is the accent, one that is over is quiet, a cancelled one is the one red word on the page. The chip always carries the word. */
export const STATUS_VARIANT: Record<InterviewStatusKey, ChipVariant> = {
  scheduled: 'primary',
  completed: 'inactive',
  cancelled: 'error',
}

/** "10:30" -> "10:30 am", "14:05" -> "2:05 pm"; null for anything that is not a clock time. */
export function clockWords(time: string | null | undefined): string | null {
  const match = /^(\d{1,2}):(\d{2})/.exec((time ?? '').trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = match[2]
  if (hour > 23 || Number(minute) > 59) return null
  const suffix = hour >= 12 ? 'pm' : 'am'
  const twelve = hour % 12 === 0 ? 12 : hour % 12
  return `${twelve}:${minute} ${suffix}`
}

/** "12 Jan 2027 at 10:30 am", "12 Jan 2027", or "Date not set yet". */
export function whenWords(date: string | null | undefined, time: string | null | undefined): string {
  const day = formatDay(date)
  const clock = clockWords(time)
  if (!day) return clock ? `Date not set yet, ${clock}` : 'Date not set yet'
  return clock ? `${day} at ${clock}` : day
}

/** "Interview 2"; just "Interview" when the server did not number it. */
export function interviewWords(number: number | null | undefined): string {
  return number ? `Interview ${number}` : 'Interview'
}

/** "45 minutes", "1 hour", "1 hour 30 minutes"; null when there is none. */
export function durationWords(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const parts: string[] = []
  if (hours > 0) parts.push(hours === 1 ? '1 hour' : `${hours} hours`)
  if (rest > 0) parts.push(rest === 1 ? '1 minute' : `${rest} minutes`)
  return parts.join(' ')
}

const MODE_WORDS: Record<string, string> = { in_person: 'In person', video: 'Video call', phone: 'Phone call' }

/** The way the interview is held, in words; null when the server does not say (wave 2). */
export function modeWords(mode: string | null | undefined): string | null {
  return mode ? (MODE_WORDS[mode] ?? null) : null
}

/** A web address worth turning into a link: http or https only. */
export function isWebAddress(value: string | null | undefined): boolean {
  return /^https?:\/\/\S+$/i.test((value ?? '').trim())
}

/** "Test 1 of 2": a test is numbered within the tests of the role. The total is never smaller than the number. */
export function testWords(round: Pick<BriefRound, 'round_no'>, position: number, total: number): string {
  const number = round.round_no > 0 ? round.round_no : position + 1
  return `Test ${number} of ${Math.max(total, number)}`
}

/** What a test's state means for the interviewer, in a sentence; null when the band already says it (the test is marked). */
export function roundStateSentence(round: Pick<BriefRound, 'state' | 'band'>): string | null {
  if (round.state === 'graded' && round.band !== 'pending') return null
  switch (round.state) {
    case 'invited':
      return 'The candidate has been invited to this test and has not started it.'
    case 'started':
      return 'The candidate has started this test and has not handed it in.'
    case 'submitted':
    case 'graded':
      return 'The candidate has handed in this test. It is not fully marked yet.'
    default:
      return 'This test has not been marked yet.'
  }
}

/** The shortlist decision as a label only. A decision the server did not name reads as pending. */
export function decisionWords(verdict: BriefVerdict): string {
  if (verdict.label) return verdict.label
  if (verdict.value === 'advance') return 'Move to interview'
  if (verdict.value === 'hold') return 'Hold'
  if (verdict.value === 'decline') return 'Do not move forward'
  return 'No decision yet'
}

/** Every word typed must be in the candidate's name or the role (any case). An empty search matches everything. */
export function matchesSearch(row: Pick<MyInterviewRow, 'candidate_name' | 'job_title'>, query: string): boolean {
  const needles = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (needles.length === 0) return true
  const haystack = `${row.candidate_name} ${row.job_title ?? ''}`.toLowerCase()
  return needles.every((needle) => haystack.includes(needle))
}

/** "1 interview", "3 interviews". */
export function countWords(count: number): string {
  return count === 1 ? '1 interview' : `${count} interviews`
}
