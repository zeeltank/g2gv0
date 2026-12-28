'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Clock, XCircle, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Panel } from '@/components/shared/dashboard/panel'
import { recruitmentService } from '@/services/talent/recruitment'
import type {
  CandidateAssessmentCompetencyApi,
  CandidateReportApi,
  CandidateReportRoundApi,
  LaravelId,
  ShortlistDecisionResultApi,
} from '@/types/recruitment'
import { AssessmentCompetencyBars } from './assessment-competency-bars'
import { EXTENDED_LINE, HINT_NOTE, TIMED_OUT_LINE, roundTimeNotes } from './assessment-time-format' // slice S7B
import { CandidateReportPrint } from './candidate-report-print'
import { CandidateVerdictControl } from './candidate-verdict-control'
import {
  bandLabel,
  bandOf,
  bandTone,
  decidedLine,
  decisionLabel,
  noRoundsText,
  percentText,
  roundDate,
  roundHeading,
  roundResult,
  type BandTone,
} from './candidate-report-format'

/**
 * THE HIRING ROUNDS AND THE SHORTLIST DECISION of one candidate (Talent interviewer programme, wave 1, 26 Dec 2026): what every test says about them, and what a person decided after the tests.
 *
 * Drawn ABOVE the assessment block the Screening tab has always had (`CandidateAssessmentBlock` holds both), for HR, a recruiter and the administrator. It reads ONE answer, the report
 * (`GET /talent/applications/{id}/report`, the candidate pack), and each of its two cards (the tests, the decision) has its own words for a decision that is not there yet.
 *
 * WHEN THERE IS NOTHING TO SHOW IT DRAWS NOTHING, quietly: an older server that has no report route (404), a host that is not ready (409) or a person the server refuses (403) leave the
 * block exactly as it was. Any other failure is said, in its own card, with Try again.
 *
 * A band is words first ("Strong", "Meets the bar", "Borderline", "Below the bar", "Not marked yet"); the colour only helps. A test nobody has marked is "not marked yet" and shows a
 * dash, never 0%, and never "failed". The decision is the person's: nothing here decides, and "Do not move forward" does not reject the candidate.
 */

const TONES: Record<BandTone, { Icon: LucideIcon; border: string; icon: string }> = {
  good: { Icon: CheckCircle2, border: 'border-success/40', icon: 'text-success' },
  caution: { Icon: AlertTriangle, border: 'border-warning/40', icon: 'text-warning' },
  low: { Icon: XCircle, border: 'border-destructive/40', icon: 'text-destructive' },
  none: { Icon: Clock, border: 'border-border', icon: 'text-muted-foreground' },
}

/** The band as a small chip: the WORD, with an icon of the status beside it (never the colour alone). */
function BandChip({ band }: { band: string }) {
  const tone = TONES[bandTone(band)]

  return (
    <span
      data-band={bandOf(band)}
      className={cn('inline-flex min-h-6 items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-xs font-medium text-foreground', tone.border)}
    >
      <tone.Icon className={cn('size-3.5 shrink-0', tone.icon)} aria-hidden="true" />
      {bandLabel(band)}
    </span>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm tabular-nums text-foreground">{value}</dd>
    </div>
  )
}

/** The report's competency rows in the shape the competency bars already draw (the same words and the same bars as the Screening tab below). */
function asBarRows(round: CandidateReportRoundApi): CandidateAssessmentCompetencyApi[] {
  return (round.competencies ?? []).map((competency) => ({
    competency_id: competency.competency_id,
    name: competency.name,
    required_level: competency.required_level,
    level: competency.level,
    score_percent: competency.score_percent ?? null,
    measured_items: competency.measured_items ?? 0,
    is_mandatory: competency.mandatory,
  }))
}

function RoundRow({ round, total }: { round: CandidateReportRoundApi; total: number }) {
  const date = roundDate(round)
  const awaiting = round.awaiting ?? 0
  const bars = asBarRows(round)
  const notes = roundTimeNotes(round) // slice S7B

  return (
    <li className="flex flex-col gap-3 rounded-md border border-border bg-card p-3" data-testid="report-round">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-sm font-medium text-foreground">{roundHeading(round, total)}</h3>
          <p className="break-words text-xs text-muted-foreground">{round.name}</p>
        </div>
        <BandChip band={round.band} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <Fact label="Score" value={percentText(round.percent)} />
        <Fact label="Pass mark" value={percentText(round.pass_percent)} />
        <Fact label="Result" value={roundResult(round)} />
        {date && <Fact label={date.label} value={date.value} />}
      </dl>

      {awaiting > 0 && (
        <p className="text-xs text-muted-foreground">
          {awaiting === 1 ? '1 answer still needs' : `${awaiting} answers still need`} marking, so this reading is not final.
        </p>
      )}

      {/* slice S7B: the time the test took and the hints from the candidate's page. HINTS, never a verdict: the colour of a warning at most, never red, and the words say so. A server that has not got the clock sends none of it. */}
      {notes && (
        <div className="flex flex-col gap-1" data-testid="round-time-notes">
          {notes.time && (
            <p className="text-sm text-foreground tabular-nums" data-testid="round-time-taken">
              {notes.time.taken}
              {notes.time.over && (
                <>
                  {' · '}
                  <span className="font-medium text-warning" data-testid="round-over">
                    {notes.time.over}
                  </span>
                </>
              )}
            </p>
          )}
          {notes.extended && (
            <p className="text-xs text-muted-foreground" data-testid="round-extended">
              {EXTENDED_LINE}
            </p>
          )}
          {notes.timedOut && (
            <p className="text-xs text-muted-foreground" data-testid="round-timed-out">
              {TIMED_OUT_LINE}
            </p>
          )}
          {notes.hints && (
            <>
              <p className="text-xs text-muted-foreground" data-testid="round-hints">
                {notes.hints}
              </p>
              <p className="text-xs text-muted-foreground" data-testid="round-hint-note">
                {HINT_NOTE}
              </p>
            </>
          )}
        </div>
      )}

      {bars.length > 0 && (
        <div className="border-t border-border pt-3">
          <AssessmentCompetencyBars competencies={bars} fitPercent={round.fit_percent} awaiting={awaiting} />
        </div>
      )}
    </li>
  )
}

type Load = { state: 'loading' } | { state: 'unavailable' } | { state: 'error'; message: string } | { state: 'ready'; report: CandidateReportApi }

/** slice S7B: how many tests the plan has, as the report says it; null for no report, and for a report that says none (then the block below cannot tell the last test from the others). */
function roundsTotalOf(report: CandidateReportApi | null): number | null {
  const total = Math.max(report?.assessment?.rounds_total ?? 0, report?.assessment?.rounds?.length ?? 0)

  return report && total > 0 ? total : null
}

export function CandidateReportSection({
  applicationId,
  onStageChanged,
  onRoundsTotal,
}: {
  applicationId: LaravelId
  /** Called when a decision moved the application to another stage, so the screen that lists it can read it again. */
  onStageChanged?: () => void
  /**
   * slice S7B (P1): told how many tests the plan has (`assessment.rounds_total`) each time the report is read, and `null` when there is no report to read (an older server, a host that is not
   * ready, a refusal, a failure). The assessment block below uses it to tell the LAST test from the others.
   */
  onRoundsTotal?: (total: number | null) => void
}) {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)
  // the latest callback, so that a caller passing a new function each time does not make the report read again
  const roundsTotalRef = useRef(onRoundsTotal)
  useEffect(() => {
    roundsTotalRef.current = onRoundsTotal
  })

  /*
   * Every setState below happens AFTER an await, deliberately (react-hooks/set-state-in-effect is an error in this repo): the first load is the effect, a retry bumps `attempt` from an event
   * handler, and a quiet reload after a decision is a callback that the effect does not call.
   */
  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const report = await recruitmentService.getCandidateReport(applicationId)
        if (cancelled) return
        setLoad(report ? { state: 'ready', report } : { state: 'unavailable' })
        roundsTotalRef.current?.(roundsTotalOf(report)) // slice S7B
      } catch (cause) {
        if (cancelled) return
        setLoad({ state: 'error', message: cause instanceof Error ? cause.message : 'The test results could not be loaded.' })
        roundsTotalRef.current?.(null) // slice S7B
      }
    })()

    return () => {
      cancelled = true
    }
  }, [applicationId, attempt])

  const reloadQuietly = useCallback(async () => {
    try {
      const report = await recruitmentService.getCandidateReport(applicationId)
      if (report) setLoad({ state: 'ready', report })
      if (report) roundsTotalRef.current?.(roundsTotalOf(report)) // slice S7B
    } catch {
      // the decision is saved; the figures on screen stay as they were until the next reload
    }
  }, [applicationId])

  function retry() {
    setLoad({ state: 'loading' })
    setAttempt((n) => n + 1)
  }

  function saved(result: ShortlistDecisionResultApi, message: string) {
    setNotice(message)
    if (result.moved) onStageChanged?.()
    void reloadQuietly()
  }

  // The print copy goes into the page for the moment of printing only (see CandidateReportPrint), and goes out again when the browser's print dialog is done.
  useEffect(() => {
    if (!printing) return

    const finish = () => setPrinting(false)
    window.addEventListener('afterprint', finish)
    const timer = window.setTimeout(() => {
      if (typeof window.print === 'function') window.print()
      else finish()
    }, 0)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', finish)
    }
  }, [printing])

  if (load.state === 'unavailable') return null

  if (load.state === 'loading') {
    return <Panel title="Hiring rounds" state="loading" testId="candidate-report" />
  }

  if (load.state === 'error') {
    return <Panel title="Hiring rounds" state="error" errorText="The test results could not be loaded." onRetry={retry} testId="candidate-report" />
  }

  const { report } = load
  const rounds = report.assessment?.rounds ?? []
  const total = Math.max(report.assessment?.rounds_total ?? 0, rounds.length)
  const verdict = report.verdict
  const line = decidedLine(verdict)

  return (
    <div className="flex flex-col gap-4" data-testid="candidate-report">
      <Panel
        title="Hiring rounds"
        description="What each test says about this candidate, against its pass mark."
        action={{ label: 'Print', ariaLabel: 'Print the candidate report', onSelect: () => setPrinting(true) }}
      >
        {rounds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{noRoundsText(total)}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {rounds.map((round) => (
              <RoundRow key={round.round_no} round={round} total={total} />
            ))}
          </ul>
        )}
      </Panel>

      {verdict && (
        <Panel title="Shortlist decision" description="What happens next with this candidate. A person decides; no test rejects anybody.">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground" data-testid="current-decision">
                {decisionLabel(verdict.value)}
              </p>
              {line && <p className="text-xs text-muted-foreground">{line}</p>}
              {verdict.value && verdict.reason && <p className="break-words text-sm text-foreground">Reason: {verdict.reason}</p>}
            </div>

            {verdict.needs_decision && (
              <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-card px-3 py-2 text-sm text-foreground" data-testid="needs-decision">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                <span>A decision is needed. {(verdict.why ?? []).join(' ')}</span>
              </p>
            )}

            {notice && (
              <p role="status" className="text-sm text-foreground">
                {notice}
              </p>
            )}

            <CandidateVerdictControl
              key={`${verdict.value ?? 'none'}|${verdict.reason ?? ''}|${verdict.at ?? ''}`}
              applicationId={applicationId}
              verdict={verdict}
              onSaved={saved}
            />
          </div>
        </Panel>
      )}

      {printing && typeof document !== 'undefined' && createPortal(<CandidateReportPrint report={report} />, document.body)}
    </div>
  )
}
