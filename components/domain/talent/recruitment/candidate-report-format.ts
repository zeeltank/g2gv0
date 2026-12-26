import type {
  CandidateReportRoundApi,
  CandidateReportVerdictApi,
  ReportBand,
  ShortlistDecision,
} from '@/types/recruitment'

/**
 * THE WORDS AND THE SMALL DECISIONS OF THE CANDIDATE REPORT (Talent interviewer programme, wave 1, 26 Dec 2026), kept out of the screen so each can be read and tested on its own.
 *
 * The labels are the contract's, the same on every screen that shows a test or a decision: "Test N of M" for a test, "Interview N" for an interview, five bands, three decisions and the
 * word for no decision. A band is always WORDS (a colour only ever helps), and a number the server did not send is "not known": the screen draws a dash, never a zero.
 */

export const BAND_LABELS: Record<ReportBand, string> = {
  strong: 'Strong',
  meets: 'Meets the bar',
  borderline: 'Borderline',
  below: 'Below the bar',
  pending: 'Not marked yet',
}

export const DECISION_LABELS: Record<ShortlistDecision, string> = {
  advance: 'Move to interview',
  hold: 'Hold',
  decline: 'Do not move forward',
}

export const NO_DECISION_LABEL = 'No decision yet'

/** The three choices of the decision control, each with the one plain sentence that says what it does (and what it does not). */
export const DECISION_CHOICES: ReadonlyArray<{ value: ShortlistDecision; label: string; help: string }> = [
  { value: 'advance', label: DECISION_LABELS.advance, help: 'Moves the candidate to Interview Scheduled if they are in Assessment.' },
  { value: 'hold', label: DECISION_LABELS.hold, help: 'Keeps the candidate where they are, to decide later.' },
  { value: 'decline', label: DECISION_LABELS.decline, help: 'This does not reject the candidate.' },
]

/** A band the server sent, as one of the five; anything else (a newer word) reads as "not marked yet" rather than inventing a result. */
export function bandOf(band: string | null | undefined): ReportBand {
  return band === 'strong' || band === 'meets' || band === 'borderline' || band === 'below' ? band : 'pending'
}

export function bandLabel(band: string | null | undefined): string {
  return BAND_LABELS[bandOf(band)]
}

export type BandTone = 'good' | 'caution' | 'low' | 'none'

/** Which status colour helps the word: green for strong and meets, amber for borderline, red for below, none for "not marked yet". */
export function bandTone(band: string | null | undefined): BandTone {
  switch (bandOf(band)) {
    case 'strong':
    case 'meets':
      return 'good'
    case 'borderline':
      return 'caution'
    case 'below':
      return 'low'
    default:
      return 'none'
  }
}

/** The word of a stored decision; the word for "no decision" for null or anything the list does not know. */
export function decisionLabel(value: string | null | undefined): string {
  return value === 'advance' || value === 'hold' || value === 'decline' ? DECISION_LABELS[value] : NO_DECISION_LABEL
}

/** "Test 2 of 3". The total is never smaller than the test's own number (a plan the server counted short does not print "Test 2 of 1"). */
export function roundHeading(round: Pick<CandidateReportRoundApi, 'round_no'>, total: number | null | undefined): string {
  const number = Math.max(1, Math.trunc(round.round_no || 1))
  return `Test ${number} of ${Math.max(number, Math.trunc(total || 0))}`
}

/** Passed, not passed, or why neither can be said yet. `qualified` is TRI-STATE: a paper still being marked is not a fail. */
export function roundResult(round: Pick<CandidateReportRoundApi, 'qualified' | 'state'>): string {
  if (round.qualified === true) return 'Passed'
  if (round.qualified === false) return 'Not passed'

  switch (round.state) {
    case 'submitted':
      return 'Waiting for marks'
    case 'started':
      return 'In progress'
    case 'invited':
      return 'Not started'
    default:
      return 'Not decided yet'
  }
}

/** "65%", or a dash when the server did not send one (a paper nobody has marked is not 0%). */
export function percentText(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  const rounded = Math.round(Number(value) * 10) / 10

  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`
}

/** The server's date or date and time ("2026-12-23 10:00:00", "2026-12-23T10:00:00+00:00", "2026-12-23") as "23 Dec 2026", or null when it is not a date. */
export function dayText(value: string | null | undefined): string | null {
  const text = (value ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return null

  const [year, month, day] = text.slice(0, 10).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (Number.isNaN(date.getTime())) return null

  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** The date a test is dated by, with what it is: marked, handed in, or sent. */
export function roundDate(round: Pick<CandidateReportRoundApi, 'graded_at' | 'submitted_at' | 'invited_at'>): { label: string; value: string } | null {
  const candidates: Array<[string, string | null | undefined]> = [['Marked', round.graded_at], ['Handed in', round.submitted_at], ['Sent', round.invited_at]]

  for (const [label, raw] of candidates) {
    const value = dayText(raw)
    if (value) return { label, value }
  }

  return null
}

/** Who decided and when, in one line: "Decided by Hari Tester on 24 Dec 2026". Null while there is no decision. */
export function decidedLine(verdict: Pick<CandidateReportVerdictApi, 'value' | 'source' | 'by' | 'at'> | null | undefined): string | null {
  if (!verdict || !verdict.value) return null

  const when = dayText(verdict.at)
  const who = verdict.source === 'rule' ? 'by the tests' : verdict.by ? `by ${verdict.by}` : null

  return ['Decided', who, when ? `on ${when}` : null].filter(Boolean).join(' ')
}

/** What the decision control may do right now: Save needs a choice that is not already saved (or a changed reason); Clear needs a saved decision. */
export function decisionState(
  verdict: Pick<CandidateReportVerdictApi, 'value' | 'reason'> | null | undefined,
  choice: ShortlistDecision | null,
  reason: string,
): { canSave: boolean; canClear: boolean } {
  const savedValue = verdict?.value ?? null
  const savedReason = (verdict?.reason ?? '').trim()

  return {
    canSave: choice !== null && (choice !== savedValue || reason.trim() !== savedReason),
    canClear: savedValue !== null,
  }
}

/** The tests the candidate has sat and not yet, in one sentence for the empty state. */
export function noRoundsText(roundsTotal: number | null | undefined): string {
  return (roundsTotal ?? 0) > 0 ? 'No test has been sent to this candidate yet.' : 'No test is set up for this role yet.'
}
