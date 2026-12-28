'use client'

import { useCallback, useEffect, useRef, useState, use } from 'react'
import { Link2Off, CheckCircle2, ShieldCheck, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AssessmentPaper,
  type PaperAnswer,
  type PaperQuestion,
} from '@/components/domain/competency/assessment-paper'
import {
  assessmentApi,
  ANSWERS_NOTICE,
  CareersError,
  formatDeadline,
  paperWaitsForStart,
  testPlace,
  type AssessmentQuestion,
  type CandidateAssessment,
} from '@/lib/careers-api'
import { AssessmentStartScreen } from '@/components/domain/talent/candidate-assessment/assessment-start-screen'
import { useAssessmentClock } from '@/components/domain/talent/candidate-assessment/use-assessment-clock'
import { useIntegritySignals } from '@/components/domain/talent/candidate-assessment/use-integrity-signals'
import { ANNOUNCE_TIME_UP, TIME_OVER_SENTENCE, TIME_UP_FAILED_SENTENCE } from '@/lib/talent/assessment-clock'
import { settleWithin } from '@/lib/talent/assessment-signals'

/** What is said when Start could not be pressed through (no connection): the server's own sentence is used when it sent one. */
const START_FAILED_SENTENCE = 'The test could not be started. Check your connection and try again.'

/** What is said when the clock was started but the paper that goes with it did not arrive (Start can be pressed again: the server starts the clock once, and gives the same times). */
const PAPER_FAILED_SENTENCE = 'The test has started, but the questions could not be loaded. Check your connection and press Start again. The time keeps running.'

/** The answers the server already holds, by question, so reopening the link restores the sitting rather than showing a blank paper. */
function seedAnswers(questions: AssessmentQuestion[]): Record<number, PaperAnswer> {
  const seeded: Record<number, PaperAnswer> = {}
  for (const q of questions) {
    if (q.answer) {
      seeded[q.id] = q.format === 'mcq' ? { selectedOption: q.answer } : { text: q.answer }
    }
  }
  return seeded
}

/** How long a hint on its way may hold up Submit (a hint that hangs must never cost the candidate their hand-in). */
const SIGNAL_FLUSH_WAIT_MS = 1500

/**
 * A candidate sitting their own assessment. Public: no account, no login.
 *
 * `/assessment` is a top-level segment, so `proxy.ts`'s protected-route list
 * never guards it (that list is allow-by-default and names only /dashboard,
 * /organization, /profile, /settings and /module). The page mounts neither
 * GtgAppShell nor GtgPageShell — both require a Laravel token a candidate does
 * not have. This mirrors app/offer/[token]/page.tsx exactly, on purpose.
 *
 * ── ONE ERROR BRANCH, DELIBERATELY ──────────────────────────────────────────
 *
 * Unknown, expired and already-used all arrive as 410 carrying a sentence
 * written for a person. This page prints that sentence and never branches on
 * `reason` — branching would let someone with a guessed token tell "wrong" from
 * "expired", which is exactly what the uniform response prevents. (The one reason
 * it reads is `time_over`, a 409 on a saved answer of a LIVE link: it gives
 * nothing about a guessed token away.)
 *
 * ── WHY ANSWERS SAVE AS YOU GO ──────────────────────────────────────────────
 *
 * A written or coding answer takes minutes to type. The autosave is debounced
 * per question, so a dropped connection or a closed lid costs the sentence in
 * progress rather than the sitting. Submit is separate and final: it burns the
 * link, and the page says so before it is pressed.
 *
 * ── THE CLOCK IS THE SERVER'S, AND IT NEVER DISCARDS ANYTHING (wave 4, S7b) ──
 *
 * A server that keeps time says `started: false` until the candidate presses Start,
 * and the page then shows the Start screen: what the test is, how long it is, what
 * is recorded and why. Pressing Start asks the server to start the clock; a timed
 * test then shows a countdown worked out from the SERVER's deadline and the SERVER's
 * "now" (not from a number counted down here, which drifts as soon as a tab sleeps).
 *
 * This page used to be "untimed from its own point of view" because a countdown
 * that DISCARDED a candidate's work on a link with no login, and no way to appeal,
 * was not a trade worth making. That promise is kept in a new form: at zero the
 * page only SUBMITS WHAT WAS SAVED (the server grades what was saved), the server
 * accepts a hand-in whatever the clock says, and an answer that the server refuses
 * for being late is never thrown away from the screen. If the hand-in cannot go
 * (no connection) the paper stays and "Try again" is offered.
 *
 * A timed test sends NO QUESTION until Start is pressed (`question_count` says how many
 * there are, `questions` is empty), so the paper cannot be read in the browser's network
 * tab and answered from elsewhere before the clock runs. Pressing Start starts the clock
 * and then asks the server for the paper (and whatever was saved of it). If that second
 * call fails the Start screen stays, says so, and Start can be pressed again: the server
 * starts the clock once and answers the same times. An older server sends the questions
 * with the page, and then nothing is asked for.
 *
 * An older server sends none of the new keys (`started`, `deadline_at`, ...): then
 * there is no Start screen, no countdown, no live region and no hint is sent, and the
 * page is exactly what it was.
 *
 * The page notes how many times the candidate leaves it and pastes into an answer, as
 * a HINT for the hiring team (see use-integrity-signals.ts): never shown, never read
 * from the answer text, never a reason to fail anyone, and said so on the Start screen.
 */
export default function CandidateAssessmentPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = use(params)

  const [paper, setPaper] = useState<CandidateAssessment | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [answers, setAnswers] = useState<Record<number, PaperAnswer>>({})
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  /* ── wave 4: Start, the clock, the end of the time ─────────────────────── */
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  /** The sentence of the server's `time_over`, once an autosave was refused for being late: nothing is saved from then on. */
  const [timeOver, setTimeOver] = useState<string | null>(null)
  /** The countdown reached zero: what was saved is being submitted. */
  const [timeUp, setTimeUp] = useState(false)
  /** ... and that hand-in could not go through. */
  const [timeUpFailed, setTimeUpFailed] = useState(false)

  /*
   * Debounce timers, one per question, held in a ref rather than state.
   * In state, every keystroke would re-render the whole paper to store a
   * timer id nothing renders.
   */
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({})
  const root = useRef<HTMLDivElement>(null)
  const timeOverRef = useRef(false)
  const submittingRef = useRef(false)
  const startingRef = useRef(false)
  const focusFirstQuestion = useRef(false)

  const clock = useAssessmentClock({ token, onTimeUp: () => setTimeUp(true) })
  const { apply: applyClock, stop: stopClock } = clock

  // The hints (left the page, pasted) are collected while the paper is drawn and the test is not handed in; an older server has no `started`, and then none is collected.
  const collecting = paper?.started === true && !done
  const signals = useIntegritySignals({ token, active: collecting })

  useEffect(() => {
    let cancelled = false
    assessmentApi
      .show(token)
      .then((data) => {
        if (cancelled) return
        setPaper(data)
        setLoadError(null)
        // Seed from what the server already holds, so reopening the link
        // restores the sitting rather than showing a blank paper.
        setAnswers(seedAnswers(data.questions))
        // A test that has started and has a deadline (a reload, a second device) takes up its clock at once.
        if (data.started === true && data.deadline_at) applyClock(data.deadline_at, data.server_time, data.seconds_remaining)
      })
      .catch((cause) => {
        if (cancelled) return
        setLoadError(cause instanceof Error ? cause.message : 'This link could not be opened.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, applyClock])

  // Every pending timer is cleared on unmount, or a save fires against a
  // component that no longer exists after the candidate navigates away.
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const id of Object.values(pending)) clearTimeout(id)
    }
  }, [])

  const persist = useCallback(
    async (questionId: number, value: PaperAnswer) => {
      // The server said the time is over: nothing more is sent. (What is typed stays on the screen; Submit still works.)
      if (timeOverRef.current) return
      setSaveState('saving')
      try {
        await assessmentApi.saveAnswer(token, questionId, {
          answer: value.text,
          selected_option: value.selectedOption,
        })
        setSaveState('saved')
      } catch (cause) {
        if (cause instanceof CareersError && cause.reason === 'time_over') {
          timeOverRef.current = true
          for (const pending of Object.values(timers.current)) clearTimeout(pending)
          setTimeOver(cause.message || TIME_OVER_SENTENCE)
          setSaveState('idle')
          return
        }
        // Not fatal and not shouted about: the answer is still in the field,
        // and submit sends everything again. Saying "saved" when it was not
        // would be the actual harm.
        setSaveState('error')
      }
    },
    [token],
  )

  const onAnswer = useCallback(
    (questionId: number, value: PaperAnswer) => {
      setAnswers((prev) => ({ ...prev, [questionId]: value }))
      if (timeOverRef.current) return

      clearTimeout(timers.current[questionId])
      // An MCQ is one click and final, so it saves at once. Typing waits, or
      // every keystroke is a request.
      const delay = value.selectedOption !== undefined ? 0 : 900
      timers.current[questionId] = setTimeout(() => void persist(questionId, value), delay)
    },
    [persist],
  )

  /** Start: the server starts the clock (once), the paper is asked for when the server kept it back until now, and the paper is drawn. */
  async function start() {
    if (!paper || startingRef.current) return
    startingRef.current = true
    setStarting(true)
    setStartError(null)
    // Did the server start the clock? Then a failure after that is about the paper and not about Start, and pressing Start again is safe (it starts nothing twice and answers the same times).
    let clockStarted = false
    try {
      const result = await assessmentApi.start(token)
      clockStarted = true
      // A timed test sends no question before Start: the paper comes now, with whatever the server already holds of it. An older server sent it with the page, and nothing is asked for.
      const drawn = paperWaitsForStart(paper) ? await assessmentApi.show(token) : null
      // the server says there are questions and still sends none: an empty paper with a Submit button is never drawn
      if (drawn && paperWaitsForStart(drawn)) throw new Error('The paper did not come with Start.')
      focusFirstQuestion.current = true
      if (drawn) setAnswers(seedAnswers(drawn.questions))
      setPaper((current) =>
        current
          ? {
              ...current,
              ...(drawn ? { questions: drawn.questions, total_marks: drawn.total_marks, question_count: drawn.question_count } : {}),
              started: true,
              started_at: result.started_at,
              deadline_at: result.deadline_at,
              seconds_remaining: result.seconds_remaining,
              server_time: result.server_time,
            }
          : current,
      )
      if (result.deadline_at) applyClock(result.deadline_at, result.server_time, result.seconds_remaining)
    } catch (cause) {
      if (cause instanceof CareersError && cause.status === 410) {
        // a link that ended: the same one sentence as every other dead link
        setLoadError(cause.message)
      } else if (clockStarted) {
        // the clock runs and the paper did not come: say so, and keep the button (the Start screen stays until the paper is in hand)
        setStartError(PAPER_FAILED_SENTENCE)
      } else {
        setStartError(cause instanceof CareersError ? cause.message : START_FAILED_SENTENCE)
      }
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  /** After Start, focus goes to the first question (it was on the heading of the Start screen). */
  const started = paper?.started === true
  useEffect(() => {
    if (!focusFirstQuestion.current || !started) return
    focusFirstQuestion.current = false
    root.current?.querySelector<HTMLElement>('textarea, input')?.focus()
  }, [started])

  async function submit(origin: 'button' | 'time' = 'button') {
    if (!paper || submittingRef.current) return
    submittingRef.current = true
    setFormError(null)
    setTimeUpFailed(false)
    setSubmitting(true)
    try {
      // Flush anything still waiting on a debounce, so the last sentence
      // typed is never lost to the submit that follows it. (Once the server has
      // said the time is over it takes no more answers: only the hand-in is sent.)
      for (const [id, timer] of Object.entries(timers.current)) {
        clearTimeout(timer)
        const qid = Number(id)
        if (answers[qid]) await persist(qid, answers[qid])
      }
      // The hints waiting go BEFORE the hand-in (the server stops counting once the test is handed in); a hint that hangs never holds the candidate up.
      if (collecting) await settleWithin(signals.flush(), SIGNAL_FLUSH_WAIT_MS)
      const result = await assessmentApi.submit(token)
      stopClock()
      setDone(result.message)
    } catch (cause) {
      if (origin === 'time') {
        setTimeUpFailed(true)
      } else {
        setFormError(
          cause instanceof CareersError
            ? cause.message
            : 'Your answers could not be submitted. Please try again.',
        )
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  // The time is up: submit what was saved. (`submit` is read through a ref so this sees the latest answers, and the effect is first in line to do so.)
  const submitRef = useRef(submit)
  useEffect(() => {
    submitRef.current = submit
  })
  useEffect(() => {
    if (timeUp) void submitRef.current('time')
  }, [timeUp])

  const questions: PaperQuestion[] = (paper?.questions ?? []).map((q) => ({
    id: q.id,
    format: q.format,
    text: q.question,
    options: q.options,
    maxScore: q.max_score,
    previouslyAnswered: Boolean(q.answer),
  }))

  const answeredCount = questions.filter((q) => {
    const a = answers[q.id]
    return Boolean(a?.selectedOption || a?.text?.trim())
  }).length

  return (
    <div
      ref={root}
      onPaste={signals.onPaste}
      className="@container/assessment mx-auto w-full max-w-3xl px-4 py-10 @2xl/assessment:px-6 @2xl/assessment:py-16"
    >
      {loading ? (
        <div className="animate-pulse space-y-3">
          <div className="h-24 rounded-xl bg-muted/50" />
          <div className="h-40 rounded-xl bg-muted/50" />
          <div className="h-40 rounded-xl bg-muted/50" />
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-background px-6 py-12 text-center">
          <Link2Off className="size-8 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-lg font-semibold">This link cannot be opened</h1>
          {/* The backend's sentence, verbatim. The page does not know or care
              whether it was unknown, expired or already used. */}
          <p className="max-w-md text-sm text-muted-foreground">{loadError}</p>
        </div>
      ) : done ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-success/40 bg-success/5 px-6 py-12 text-center">
          <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
          <h1 className="text-lg font-semibold">Your answers are in</h1>
          <p className="max-w-md text-sm text-muted-foreground">{done}</p>
          <p className="max-w-md text-xs text-muted-foreground">
            You can close this page. The link will not open again.
          </p>
        </div>
      ) : paper && paper.started === false ? (
        <AssessmentStartScreen paper={paper} starting={starting} error={startError} onStart={() => void start()} />
      ) : paper ? (
        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-1">
            {paper.organisation && (
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {paper.organisation}
              </p>
            )}
            {testPlace(paper.round) && (
              <p className="text-sm font-medium text-foreground" data-testid="test-place">
                {testPlace(paper.round)}
                {paper.round?.name ? ` · ${paper.round.name}` : ''}
              </p>
            )}
            <h1 className="text-xl font-semibold">
              {paper.candidate_name ? `${paper.candidate_name}, here is your assessment` : 'Your assessment'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {paper.total_marks} marks in total
              {paper.time_limit_minutes ? ` · about ${paper.time_limit_minutes} ${paper.time_limit_minutes === 1 ? 'minute' : 'minutes'}` : ''}
              {paper.expires_at ? ` · open until ${formatDeadline(paper.expires_at)}` : ''}
            </p>
          </header>

          <AssessmentPaper
            title={paper.title ?? 'Assessment'}
            instructions={paper.instructions}
            questions={questions}
            answers={answers}
            onAnswer={onAnswer}
            /* The countdown is the SERVER's: worked out from its deadline and its own
               "now" (see use-assessment-clock.ts), and null (untimed) for a test that
               has no deadline, and for a server that does not keep time. */
            secondsLeft={clock.secondsLeft}
            disabled={submitting || timeOver !== null}
          />

          {timeUp && !timeUpFailed && (
            <p className="text-sm font-medium text-foreground" data-testid="time-up">
              {ANNOUNCE_TIME_UP}
            </p>
          )}

          {timeUpFailed && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground"
              data-testid="time-up-failed"
            >
              <span>{TIME_UP_FAILED_SENTENCE}</span>
              <Button size="sm" variant="outline" onClick={() => void submit('time')} disabled={submitting}>
                Try again
              </Button>
            </div>
          )}

          {timeOver !== null && (
            <p
              role="alert"
              className="rounded-md border border-warning/40 bg-card px-3 py-2 text-sm text-foreground"
              data-testid="time-over"
            >
              {timeOver}
            </p>
          )}

          {formError && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              Your answers save as you type. You can close this page and come back to the same
              link — until you submit.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void submit()} disabled={submitting || answeredCount === 0}>
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Submitting…
                  </>
                ) : (
                  'Submit assessment'
                )}
              </Button>

              <span className="text-xs text-muted-foreground" aria-live="polite">
                {saveState === 'saving'
                  ? 'Saving…'
                  : saveState === 'saved'
                    ? 'Saved'
                    : saveState === 'error'
                      ? 'Not saved yet — your answers are still here and will be sent when you submit.'
                      : ''}
              </span>
            </div>

            <p className="text-xs text-muted-foreground" data-testid="answers-notice">
              {ANSWERS_NOTICE}
            </p>

            <p className="text-xs text-muted-foreground">
              {answeredCount < questions.length
                ? `${questions.length - answeredCount} question(s) unanswered — those score nothing, and are not marked wrong.`
                : 'All questions answered.'}{' '}
              Submitting is final and the link will not open again.
            </p>
          </div>
        </div>
      ) : null}

      {/* The three sentences of the clock, spoken once each (5 minutes, 1 minute, time is up), for a person who cannot see the badge. Outside the paper; only a server that keeps time has it. */}
      {paper && paper.started !== undefined && (
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="time-announcer">
          {clock.announcement}
        </div>
      )}
    </div>
  )
}
