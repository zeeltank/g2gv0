'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { cancelAutomationRun, getAutomationRun, retryAutomationRun, type AutomationRun, type AutomationRunDetail } from '@/lib/platform/automations'
import { errorInfo, type ErrorInfo } from '@/lib/automation/errors'
import { cancelRunQuestion, RUN_CANCELLED_NOTICE, RUN_RETRIED_NOTICE, retryRunQuestion } from '@/lib/automation/questions'
import { runFinishedLine, runOutcomeLine, runTookLine, stepOutcomeLine, stepRetryLine } from '@/lib/automation/runs'
import { isOpenRun, runStatusLook, stepStatusLook } from '@/lib/automation/status'
import { reachedWords } from '@/lib/automation/words'
import { BUTTON_TOUCH } from './look'
import { Notice, SignInAgain } from './Notice'
import { StatusChip } from './StatusChip'

/**
 * One run in a drawer, in plain words: why it ran, what happened, what each step did (or why it did not), who it reached, what happens next, and the two things a person may
 * do about it: stop it while it is going, or try it again when it failed.
 *
 * Every sentence about what went wrong is the server's own, written to be read by a person, so nothing here puts a code, a class name or an error type on screen. The
 * buttons exist only when the server says so (`can_cancel`, `can_retry`), each one asks first, and "Try again" says how many times a person may do it by hand.
 */
export function RunDrawer({ run, onChanged, onClose }: {
  /** The run as the list showed it: its name and time fill the header while the full run is read. */
  run: AutomationRun
  /** A run was stopped or tried again: the list should read again. */
  onChanged: () => void
  onClose: () => void
}) {
  const [detail, setDetail] = useState<AutomationRunDetail | null>(null)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string; signedOut?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(false)
  const { confirm, confirmDialog } = useConfirm()

  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      getAutomationRun(run.id).then(
        (loaded) => { if (alive) { setDetail(loaded); setError(null) } },
        (cause) => { if (alive) setError(errorInfo(cause, 'This run could not be loaded. Check your connection and try again.')) },
      )
    })

    return () => { alive = false }
  }, [run.id, attempt])

  const reread = useCallback(() => setAttempt((value) => value + 1), [])

  const current: AutomationRun = detail ?? run

  const act = async (kind: 'cancel' | 'retry') => {
    if (inFlight.current) return
    const asked = kind === 'cancel' ? cancelRunQuestion() : retryRunQuestion()
    if (!(await confirm({ ...asked, tone: kind === 'cancel' ? 'destructive' : 'default' }))) return

    inFlight.current = true
    setBusy(true)
    setNotice(null)
    try {
      if (kind === 'cancel') await cancelAutomationRun(run.id)
      else await retryAutomationRun(run.id)
      setNotice({ tone: 'success', text: kind === 'cancel' ? RUN_CANCELLED_NOTICE : RUN_RETRIED_NOTICE })
      onChanged()
      reread()
    } catch (cause) {
      const info = errorInfo(cause, kind === 'cancel' ? 'It could not be stopped. Check your connection and try again.' : 'It could not be started again. Check your connection and try again.')
      setNotice({ tone: 'error', text: info.message, signedOut: info.signedOut })
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const look = runStatusLook(current.status, current.status_label)
  const outcome = runOutcomeLine(current)
  const facts = [
    current.started_at?.label ? `Started ${current.started_at.label}` : null,
    runFinishedLine(current),
    runTookLine(current),
    reachedWords(current.records_affected),
  ].filter((fact): fact is string => fact !== null)

  return (
    <>
      <RecordDrawer
        open
        onClose={onClose}
        title={current.automation?.name ?? 'Run'}
        description={current.created_at?.label ?? undefined}
        width="lg"
        busy={busy}
        footer={(requestClose) => (
          <div className="flex w-full flex-col gap-2">
            {detail?.can_retry && <p className="text-xs text-muted-foreground">Try again starts it again where it stopped. You can do this up to five times by hand.</p>}
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" className={BUTTON_TOUCH} onClick={requestClose} disabled={busy}>Close</Button>
              {detail?.can_cancel && <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} onClick={() => void act('cancel')}>Cancel run</Button>}
              {detail?.can_retry && <Button type="button" className={BUTTON_TOUCH} disabled={busy} onClick={() => void act('retry')}>Try again</Button>}
            </div>
          </div>
        )}
      >
        <div className="space-y-6">
          {notice && (
            <Notice tone={notice.tone}>
              <span className="min-w-0 break-words">{notice.text}</span>
              {notice.signedOut && <SignInAgain />}
            </Notice>
          )}

          <section className="space-y-2" aria-label="What happened">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip look={look} />
              {isOpenRun(current.status) && detail && (
                <Button type="button" variant="ghost" size="sm" className={BUTTON_TOUCH} onClick={reread}>
                  <RefreshCw className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  Refresh
                </Button>
              )}
            </div>
            <p className="break-words text-sm text-foreground">{current.why}</p>
            {outcome && <p className="break-words text-sm text-foreground">{outcome}</p>}
            {current.subject && <p className="break-words text-sm text-muted-foreground">It was about {current.subject}.</p>}
            {facts.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {facts.map((fact) => <li key={fact} className="break-words">{fact}</li>)}
              </ul>
            )}
          </section>

          {!detail && !error && (
            <div role="status" aria-label="Loading this run" className="space-y-3">
              <Skeleton className="h-16 rounded-lg motion-reduce:animate-none" />
              <Skeleton className="h-24 rounded-lg motion-reduce:animate-none" />
            </div>
          )}

          {error && (
            <ErrorState
              className="py-8"
              title="This run could not be loaded"
              description={error.message}
              action={error.signedOut ? <SignInAgain /> : <Button type="button" className={BUTTON_TOUCH} onClick={reread}>Try again</Button>}
            />
          )}

          {detail && (
            <section className="space-y-2" aria-labelledby={`steps-${run.id}`}>
              <h3 id={`steps-${run.id}`} className="text-sm font-medium text-foreground">Steps</h3>
              {detail.steps.length === 0
                ? <p className="text-sm text-muted-foreground">It has no steps.</p>
                : (
                  <ol className="space-y-2">
                    {detail.steps.map((step) => {
                      const line = stepOutcomeLine(step)
                      const retry = stepRetryLine(step)
                      const reached = reachedWords(step.records_affected)

                      return (
                        <li key={step.key} className="space-y-1 rounded-lg border border-border p-3">
                          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                            <p className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">{step.sentence}</p>
                            <StatusChip look={stepStatusLook(step.status, step.status_label)} />
                          </div>
                          {line && <p className="break-words text-sm text-foreground">{line}</p>}
                          {reached && <p className="text-xs text-muted-foreground">{reached}</p>}
                          {retry && <p className="break-words text-xs text-muted-foreground">{retry}</p>}
                        </li>
                      )
                    })}
                  </ol>
                )}
            </section>
          )}
        </div>
      </RecordDrawer>
      {confirmDialog}
    </>
  )
}
