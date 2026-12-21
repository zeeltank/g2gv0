'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import {
  SCOPE_OF_TAB, barShare, progressFromSteps, progressSentence, splitSteps, stepsOfScope, withReturnMarker,
} from '@/lib/onboarding-guide/guide'
import { rememberGuideAddress } from '@/lib/onboarding-guide/return-memory'
import { changeStep, fetchJourney } from '@/services/onboarding-guide/api'
import type { Journey, JourneySummary, OnboardingModule, StepAction } from '@/services/onboarding-guide/types'
import { LoadingRows, Notice } from './guide-parts'
import { StepActionDialog, type ManualAction } from './step-action-dialog'
import { StepRow, rowId, type StepTarget } from './step-row'
import { useLoaded } from './use-guide-data'

/** Turns a step's link into an address for THIS person, once their menu is known. */
export interface StepLinks {
  resolve: (link: string) => string | null
  /** The person's menu has been read. Until then an unresolved link may still resolve. */
  ready: boolean
}

const NO_LONGER_AVAILABLE = 'This step is no longer available to you.'

const VERB: Record<StepAction, string> = { skip: 'skipped', acknowledge: 'marked as done', reopen: 'reopened' }

/**
 * One journey, for one tab: the next step open with its one primary button, the other steps on one line each, the done ones folded under "Show completed (n)".
 *
 * The steps are read from the server and only ever replaced by a newer read. Skipping, marking done and reopening ask the server, and the list is read again when it has
 * answered: a step's status is the server's to work out from the organisation's records, so nothing here changes it ahead of time.
 */
export function JourneyView({ module, tab, summary, refresh, links, nextJourney, onOpenJourney, onChanged }: {
  module: OnboardingModule
  tab: 'start' | 'setup'
  summary: JourneySummary
  /** Bumped by the screen to read again (window focus, after a change). */
  refresh: number
  links: StepLinks
  /** The next journey with something left, offered when this one is finished. */
  nextJourney: JourneySummary | null
  onOpenJourney: (module: OnboardingModule) => void
  /** Called after the server accepted a change, so the screen reads everything again. */
  onChanged: () => void
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const pathname = usePathname()
  const search = useSearchParams()?.toString() ?? ''
  const journey = useLoaded(() => fetchJourney(module), 'Your steps could not be loaded.', module, refresh)

  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [showCompleted, setShowCompleted] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  const [dialog, setDialog] = useState<{ stepKey: string; mode: ManualAction } | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // After a change the list is read again; this remembers which row to put the person's place back on once the newer list has landed (`stale` is the list they acted on).
  const [focusRequest, setFocusRequest] = useState<{ key: string; stale: Journey | null } | null>(null)
  const focusHandled = useRef<object | null>(null)

  const steps = stepsOfScope(journey.data, SCOPE_OF_TAB[tab])
  const split = splitSteps(steps)
  const progress = progressFromSteps(steps)
  const stepByKey = (key: string) => journey.data?.steps.find((step) => step.key === key) ?? null

  // After a change the list is read again, and the person's place is put back: on the row they acted on, or, when that row has moved under "Show completed", on the heading.
  useEffect(() => {
    if (!focusRequest || focusRequest === focusHandled.current || journey.data === focusRequest.stale || !journey.data) return
    focusHandled.current = focusRequest
    ;(document.getElementById(rowId(focusRequest.key)) ?? heading.current)?.focus()
  }, [focusRequest, journey.data])

  const targetOf = (key: string, link: string): StepTarget => {
    const href = links.resolve(link)

    return { href: href === null ? null : withReturnMarker(href, key), pending: !links.ready }
  }

  const isOpen = (key: string, isNext: boolean) => toggled[key] ?? isNext

  /** Asks the server. Resolves to the sentence to show when it refused, or null when it said yes. */
  async function ask(key: string, action: StepAction, note?: string): Promise<string | null> {
    try {
      await changeStep(key, action, note)
      setAnnouncement(`${stepByKey(key)?.title ?? 'The step'}: ${VERB[action]}`)
      setFocusRequest({ key, stale: journey.data })
      onChanged()

      return null
    } catch (cause) {
      // A step that is no longer the person's or has moved on is read again, so the list stops offering what the server will not do. The server answers 404 both for a step
      // the person may not see and for one that does not exist (so existence is not revealed): to the person both read as "no longer available".
      onChanged()
      if (cause instanceof PlatformApiError && cause.status === 404) return NO_LONGER_AVAILABLE

      return describePlatformError(cause, 'That did not go through. Try again.')
    }
  }

  async function reopen(key: string) {
    setBusyKey(key)
    setRowErrors((previous) => ({ ...previous, [key]: '' }))
    const problem = await ask(key, 'reopen')
    setBusyKey(null)
    if (problem) setRowErrors((previous) => ({ ...previous, [key]: problem }))
  }

  async function confirmManual(note: string) {
    if (!dialog) return
    setBusyKey(dialog.stepKey)
    setDialogError(null)
    const problem = await ask(dialog.stepKey, dialog.mode, note)
    setBusyKey(null)
    if (problem) setDialogError(problem)
    else setDialog(null)
  }

  function goTo(key: string) {
    setToggled((previous) => ({ ...previous, [key]: true }))
    queueMicrotask(() => document.getElementById(rowId(key))?.focus())
  }

  const dialogStep = dialog ? stepByKey(dialog.stepKey) : null
  const rows = (list: typeof steps) => list.map((step) => {
    const isNext = split.next?.key === step.key

    return (
      <StepRow
        key={step.key}
        step={step}
        open={isOpen(step.key, isNext)}
        isNext={isNext}
        target={targetOf(step.key, step.action.link)}
        busy={busyKey === step.key}
        error={rowErrors[step.key] || null}
        canOpenStep={(other) => steps.some((candidate) => candidate.key === other)}
        onToggle={() => setToggled((previous) => ({ ...previous, [step.key]: !isOpen(step.key, isNext) }))}
        onOpenScreen={() => rememberGuideAddress(step.key, search ? `${pathname}?${search}` : pathname)}
        onManual={(mode) => { setDialogError(null); setDialog({ stepKey: step.key, mode }) }}
        onReopen={() => void reopen(step.key)}
        onGoTo={goTo}
      />
    )
  })

  return (
    <section aria-labelledby={headingId} aria-busy={journey.loading} data-journey={module} className="min-w-0 max-w-3xl">
      <header className="mb-4">
        <h2 id={headingId} ref={heading} tabIndex={-1} className="text-lg font-medium text-balance text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">{summary.title}</h2>
        {summary.blurb && <p className="mt-0.5 text-sm text-muted-foreground">{summary.blurb}</p>}
        {journey.data && steps.length > 0 && (
          <div className="mt-3">
            <p aria-live="polite" aria-atomic="true" data-progress className="text-sm text-foreground tabular-nums">{progressSentence(progress)}</p>
            <div className="mt-2 h-1 w-full max-w-xs overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(barShare(progress) * 100)}%` }} />
            </div>
          </div>
        )}
      </header>

      {journey.loading && journey.data === null && <LoadingRows rows={4} label="Loading your steps…" />}

      {!journey.loading && journey.data === null && (
        <Notice
          tone={journey.missing ? 'plain' : 'error'}
          message={journey.missing ? 'There are no steps here for your role.' : (journey.error ?? 'Your steps could not be loaded.')}
          action={journey.denied || journey.missing ? undefined : { label: 'Try again', onClick: journey.reload }}
        />
      )}

      {journey.data !== null && (
        <>
          {journey.error && <Notice tone="error" message={`These steps could not be refreshed. ${journey.error}`} action={{ label: 'Try again', onClick: journey.reload }} />}

          {steps.length === 0 && <p className="text-sm text-muted-foreground">There are no steps in this list for your role.</p>}

          {steps.length > 0 && split.open.length === 0 && (
            <div className="mb-3 text-sm text-foreground" data-finished>
              <p>{`Everything in ${summary.title} is done.`}</p>
              {nextJourney && (
                <Button type="button" variant="outline" size="lg" className="mt-2 min-h-10" onClick={() => onOpenJourney(nextJourney.module)}>
                  {`Next: ${nextJourney.title}`}
                </Button>
              )}
            </div>
          )}

          {split.open.length > 0 && <ol className="flex flex-col gap-1" aria-label="Steps still to do">{rows(split.open)}</ol>}

          {split.completed.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                aria-expanded={showCompleted}
                aria-controls={`${headingId}-completed`}
                onClick={() => setShowCompleted((open) => !open)}
                className="inline-flex min-h-10 touch-manipulation items-center rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {`${showCompleted ? 'Hide' : 'Show'} completed (${split.completed.length})`}
              </button>
              <ol id={`${headingId}-completed`} hidden={!showCompleted} aria-label="Completed steps" className="mt-1 flex flex-col gap-1">
                {showCompleted ? rows(split.completed) : null}
              </ol>
            </div>
          )}
        </>
      )}

      <div role="status" aria-live="polite" className="sr-only">{announcement}</div>

      {dialog && dialogStep && (
        <StepActionDialog
          mode={dialog.mode}
          stepTitle={dialogStep.title}
          busy={busyKey === dialog.stepKey}
          error={dialogError}
          onCancel={() => { setDialog(null); setDialogError(null) }}
          onConfirm={(note) => void confirmManual(note)}
        />
      )}
    </section>
  )
}
