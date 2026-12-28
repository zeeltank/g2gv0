'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  ClipboardCheck, Copy, Check, Loader2, Send, AlertTriangle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'
import { recruitmentService } from '@/services/talent/recruitment'
import { AssessmentCompetencyBars } from '@/components/domain/talent/recruitment/assessment-competency-bars'
import { CandidateReportSection } from '@/components/domain/talent/recruitment/candidate-report-section'
import type { CandidateAssessmentResultApi, LaravelId } from '@/types/recruitment'

/**
 * The candidate's assessment, on the recruiter's Screening tab.
 *
 * ── WHY THIS SITS BESIDE THE CV SCREENING RATHER THAN IN ITS OWN TAB ────────
 *
 * A recruiter deciding whether to interview someone is already looking at the
 * AI's CV match and the résumé review. The assessment is the third input to the
 * SAME decision, so it belongs in the same place. A separate tab would mean the
 * decision is made with two thirds of the evidence on another screen.
 *
 * ── THE RULES THIS SCREEN MUST NOT BREAK ────────────────────────────────────
 *
 *   - `qualified` is TRI-STATE. null means "not judged yet", and it renders as
 *     that, never as a fail. A paper still being marked is not a rejection.
 *   - An unmarked answer shows an em dash, not a zero. Those are different
 *     claims about a person.
 *   - The pass mark is in MARKS, because that is what HR set. The percentage is
 *     shown too, but the verdict is stated against the marks.
 *   - Qualifying MOVES the candidate to Interview automatically; failing does
 *     NOT reject them. The copy says so, because a recruiter who assumes
 *     otherwise will leave people sitting in Assessment forever.
 */
function CandidateAssessmentCard({
  applicationId,
  candidateStage,
  roundNo,
  roundsTotal = null,
}: {
  applicationId: LaravelId
  candidateStage?: string
  /** The test (Test 1, Test 2 ...) whose result is shown; absent = the last one the candidate sat. */
  roundNo?: number
  /** slice S7B (P1): how many tests the plan has, from the candidate report; null/absent = not known (an older server, no report), and then the card is what it always was. */
  roundsTotal?: number | null
}) {
  const [result, setResult] = useState<CandidateAssessmentResultApi | null>(null)
  const [loading, setLoading] = useState(true)
  const [inviting, setInviting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  /**
   * Reload after an invite. Called from an event handler, never from an effect —
   * see the effect below for why that distinction matters here.
   */
  const refresh = useCallback(async () => {
    try {
      setResult(await recruitmentService.getAssessment(applicationId, roundNo))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assessment could not be loaded.')
    }
  }, [applicationId, roundNo])

  /*
   * Every setState here happens AFTER an await, deliberately.
   *
   * The obvious shape — `useEffect(() => { void load() })` with `setLoading(true)`
   * as load()'s first line — sets state synchronously inside the effect body and
   * trips react-hooks/set-state-in-effect, which is an error in this repo, not a
   * warning. `loading` already starts true from useState, so the synchronous set
   * was redundant as well as illegal.
   */
  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const data = await recruitmentService.getAssessment(applicationId, roundNo)
        if (cancelled) return
        setResult(data)
        setError(null)
      } catch (cause) {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'The assessment could not be loaded.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [applicationId, roundNo])

  async function invite() {
    setInviting(true)
    setError(null)
    try {
      const response = await recruitmentService.inviteAssessment(applicationId)
      setLink(response.data?.url ?? null)
      if (response.data && !response.data.email_sent) {
        // Said plainly rather than swallowed: a link nobody received, reported
        // as success, is how a candidate waits a week for nothing.
        setError(
          `The link was created but not emailed${
            response.data.email_error ? ` (${response.data.email_error})` : ''
          }. Copy it to the candidate.`,
        )
      }
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assessment could not be created.')
    } finally {
      setInviting(false)
    }
  }

  async function copyLink() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('The link could not be copied. Select it and copy it manually.')
    }
  }

  if (loading) {
    return (
      <div className="space-y-2 rounded-lg border border-border/60 p-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  const marked = result?.answers?.filter((a) => a.score !== null).length ?? 0
  const totalAnswers = result?.answers?.length ?? 0
  const awaiting = totalAnswers - marked
  // slice S7B (P1): the LAST test of the plan, passed. The server's next-test rule falls back on the last test, so "Send the next test" there would send the same test again: it is not offered.
  const planDone = result !== null && roundsTotal !== null && roundsTotal > 0 && Boolean(result.round_no) && result.qualified === true && (result.round_no ?? 0) >= roundsTotal

  return (
    <div className="@container/assess rounded-lg border border-border/60 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <ClipboardCheck className="size-4 text-muted-foreground" aria-hidden="true" />
          {result?.round_no ? `Test ${result.round_no}${(result.attempt_no ?? 1) > 1 ? ` · attempt ${result.attempt_no}` : ''}` : 'Assessment'}
        </p>
        {result?.status && (
          <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {result.status}
          </span>
        )}
      </div>

      {error && (
        <p className="mb-3 flex items-start gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {!result ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            No assessment has been sent yet. Inviting generates a paper for this job role and emails
            the candidate a personal link — they do not need an account.
          </p>
          <Button size="sm" onClick={() => void invite()} disabled={inviting}>
            {inviting ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                Writing the questions…
              </>
            ) : (
              <>
                <Send className="mr-1.5 size-3.5" aria-hidden="true" />
                Invite to assessment
              </>
            )}
          </Button>
          {candidateStage && candidateStage !== 'Assessment' && (
            <p className="text-[11px] text-muted-foreground">
              This candidate is at <strong>{candidateStage}</strong>. Inviting them does not move
              them — drag the card to Assessment if that is where they belong.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {result.score !== null && result.max_score ? (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tabular-nums">
                  {result.score}
                  <span className="text-sm font-normal text-muted-foreground"> / {result.max_score}</span>
                </span>
                {/* TRI-STATE. null renders as "being marked", never as a fail. */}
                {result.qualified === null ? (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    Not judged yet
                  </span>
                ) : result.qualified ? (
                  <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
                    Qualified
                  </span>
                ) : (
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                    Below the pass mark
                  </span>
                )}
              </div>

              <Progress value={result.percent ?? 0} />

              <p className="text-[11px] text-muted-foreground">
                {result.pass_percent !== null && result.pass_percent !== undefined ? (
                  <>
                    Pass mark {result.pass_percent}% (fixed when this test was sent)
                    {result.percent !== null ? ` · scored ${result.percent}%` : ''}
                  </>
                ) : result.qualification_marks !== null ? (
                  <>
                    Pass mark {result.qualification_marks} of {result.max_score}
                    {result.percent !== null ? ` · scored ${result.percent}%` : ''}
                  </>
                ) : (
                  'This assessment has no pass mark, so no pass or fail is claimed.'
                )}
              </p>

              {result.qualified === true && !result.round_no && (
                <p className="text-[11px] text-success">
                  Qualifying moved this application to Interview Scheduled automatically.
                </p>
              )}
              {result.qualified === true && Boolean(result.round_no) && (
                <p className="text-[11px] text-success">
                  Passed. A clear pass sends the next test by itself, and after the last test records Move to interview. A pass close to the bar waits for you.
                </p>
              )}
              {result.qualified === false && (
                <p className="text-[11px] text-muted-foreground">
                  They stay in Assessment. Nothing rejects a candidate automatically — that decision
                  is yours.
                </p>
              )}
              {awaiting > 0 && (
                <p className="text-[11px] text-warning">
                  {awaiting} answer(s) still need marking, so this total is not final.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {result.link_used
                ? 'Submitted. Waiting to be marked.'
                : `Invited${result.expires_at ? `, link open until ${new Date(result.expires_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}. Not started yet.`}
            </p>
          )}

          {/* PER COMPETENCY: the level reached against the level the role requires, in words and a bar. A paper written from the skills catalogue says why it has none. */}
          {(result.competencies?.length ?? 0) > 0 ? (
            <div className="border-t border-border/40 pt-3">
              <AssessmentCompetencyBars competencies={result.competencies ?? []} fitPercent={result.fit_percent} awaiting={awaiting} />
            </div>
          ) : (
            result.strategy === 'catalogue' && (
              <p className="border-t border-border/40 pt-3 text-xs text-muted-foreground">
                This paper was written from the skills catalogue, so it has no result per competency.
              </p>
            )
          )}

          {result.answers.length > 0 && (
            <div className="space-y-2 border-t border-border/40 pt-3">
              <p className="text-xs font-semibold">Answers</p>
              {result.answers.map((a) => (
                <div key={a.question_id} className="rounded-md bg-muted/30 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-medium">{a.question}</p>
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums">
                      {/* An unmarked answer is an em dash, NOT a zero. */}
                      {a.score === null ? '—' : a.score} / {a.max_score}
                    </span>
                  </div>
                  {a.answer && (
                    <p
                      className={cn(
                        'mt-1.5 whitespace-pre-wrap text-[11px] text-muted-foreground',
                        a.format === 'coding' && 'font-mono',
                      )}
                    >
                      {a.answer.length > 400 ? `${a.answer.slice(0, 400)}…` : a.answer}
                    </p>
                  )}
                  {a.ai_feedback && (
                    <p className="mt-1.5 text-xs italic text-muted-foreground">
                      {a.ai_feedback}
                    </p>
                  )}
                  {a.scored_by && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      marked by {a.scored_by}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border/40 pt-3">
            {planDone ? (
              <p className="text-xs text-foreground" data-testid="plan-done">
                All tests of this plan are done. To sit a test again, use Retake in Results.
              </p>
            ) : (
              <Button size="sm" variant="outline" onClick={() => void invite()} disabled={inviting}>
                {inviting ? (
                  <>
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    Writing…
                  </>
                ) : result.round_no && result.qualified === true ? (
                  'Send the next test'
                ) : (
                  'Send a new assessment'
                )}
              </Button>
            )}
            {link && (
              <Button size="sm" variant="ghost" onClick={() => void copyLink()}>
                {copied ? (
                  <>
                    <Check className="mr-1.5 size-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </Button>
            )}
            {!planDone && (
              <span className="text-[10px] text-muted-foreground">
                {result.round_no
                  ? 'A test that was sent and not finished gets a new link and keeps its progress. A finished test is only sent again from Results, with Retake.'
                  : 'Sending a new one invalidates the previous link.'}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * THE CANDIDATE'S ASSESSMENT SCREEN: the hiring rounds and the shortlist decision above, today's assessment block below (Talent interviewer programme, wave 1, 26 Dec 2026).
 *
 * The first card reads the candidate report (`GET /talent/applications/{id}/report`): every test with its band, score, pass mark and result, the competencies against the level the role
 * requires, and the decision HR takes after the tests (Move to interview, Hold, Do not move forward), with a Print button. It draws nothing at all when the server has no report to give (an
 * older server, a host that is not ready, a person who is refused), and then this is the block it always was. The block below it is unchanged: the invite, the score against the pass mark
 * in marks, the competencies of the paper and the answers.
 *
 * Used by the Candidates drawer, the Candidate assessments list and the full profile, so all three show the same.
 */
export function CandidateAssessmentBlock({
  applicationId,
  candidateStage,
  onStageChanged,
  roundNo,
}: {
  applicationId: LaravelId
  candidateStage?: string
  /** A shortlist decision moved the application to another stage: the screen that lists it can read it again. */
  onStageChanged?: () => void
  /** Show this test (Test 1, Test 2 ...) rather than the last one the candidate sat: the Results list opens the row's own test. */
  roundNo?: number
}) {
  // slice S7B (P1): how many tests the plan has, as the report above reads it, kept WITH the application it was read for (a block that is shown for another candidate does not use the last one's)
  const [planSize, setPlanSize] = useState<{ applicationId: LaravelId; total: number | null } | null>(null)
  const roundsTotal = planSize !== null && planSize.applicationId === applicationId ? planSize.total : null

  return (
    <div className="flex flex-col gap-4">
      <CandidateReportSection
        applicationId={applicationId}
        onStageChanged={onStageChanged}
        onRoundsTotal={(total) => setPlanSize({ applicationId, total })}
      />
      <CandidateAssessmentCard applicationId={applicationId} candidateStage={candidateStage} roundNo={roundNo} roundsTotal={roundsTotal} />
    </div>
  )
}
