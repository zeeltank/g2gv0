'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import {
  SCOPE_OF_TAB, pickNextStep, progressFromSteps, stepsOfScope, withReturnMarker,
} from '@/lib/onboarding-guide/guide'
import { rememberGuideAddress } from '@/lib/onboarding-guide/return-memory'
import { changeStep, fetchJourney } from '@/services/onboarding-guide/api'
import type { JourneySummary, OnboardingModule, StepAction } from '@/services/onboarding-guide/types'
import { LoadingRows, Notice } from './guide-parts'
import { JourneyFinish } from './journey-finish'
import { JourneyRibbon, rowId } from './journey-ribbon'
import { OnboardingLegend, OnboardingPanel, ProgressMeter, THEME_STYLE } from './onboarding-ui'
import { StepActionDialog, type ManualAction } from './step-action-dialog'
import { StepDrawer, type StepTarget } from './step-drawer'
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
 * One journey, for one tab, in the look of the K12 onboarding screen: a panel with the journey's name, how far it is and what the colours mean; the steps as a ribbon (a stacked
 * list on a phone) that ends in a pill; and the step the person pressed in a drawer, with its one primary button.
 *
 * The steps are read from the server and only ever replaced by a newer read. Skipping, marking done and reopening ask the server, and the list is read again when it has
 * answered: a step's status is the server's to work out from the organisation's records, so nothing here changes it ahead of time. The drawer is open on a step KEY, so when the
 * newer list lands it shows the newer answer; if the step is no longer in the list the drawer closes.
 */
export function JourneyView({ module, tab, summary, refresh, links, nextJourney, onOpenJourney, onChanged }: {
  module: OnboardingModule
  tab: 'start' | 'setup'
  summary: JourneySummary
  /** Bumped by the screen to read again (window focus, after a change). */
  refresh: number
  links: StepLinks
  /** The next journey with something left, offered at the end of this one. */
  nextJourney: JourneySummary | null
  onOpenJourney: (module: OnboardingModule) => void
  /** Called after the server accepted a change, so the screen reads everything again. */
  onChanged: () => void
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const drawerTitle = useRef<HTMLHeadingElement>(null)
  const pathname = usePathname()
  const search = useSearchParams()?.toString() ?? ''
  const journey = useLoaded(() => fetchJourney(module), 'Your steps could not be loaded.', module, refresh)

  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  const [dialog, setDialog] = useState<{ stepKey: string; mode: ManualAction } | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // After a change the list is read again; this remembers where to put the person's place back once the newer list has landed (`stale` is the list they acted on).
  const [focusRequest, setFocusRequest] = useState<{ key: string; stale: typeof journey.data } | null>(null)
  const focusHandled = useRef<object | null>(null)

  const steps = stepsOfScope(journey.data, SCOPE_OF_TAB[tab])
  const progress = progressFromSteps(steps)
  const next = pickNextStep(steps)
  const remaining = progress.total - progress.done
  const stepByKey = (key: string) => journey.data?.steps.find((step) => step.key === key) ?? null
  const selected = selectedKey ? steps.find((step) => step.key === selectedKey) ?? null : null

  // A step that is no longer in the list (the server stopped offering it) closes its drawer instead of leaving it open on nothing, and forgets it, so it does not reopen on its own
  // if the step comes back. This is state adjusted while rendering, the pattern React gives for state that follows a read.
  if (selectedKey && journey.data && !selected) setSelectedKey(null)

  // After a change the list is read again, and the person's place is put back: on the drawer's title when it is open, else on the step they acted on, else on the heading.
  useEffect(() => {
    if (!focusRequest || focusRequest === focusHandled.current || journey.data === focusRequest.stale || !journey.data) return
    focusHandled.current = focusRequest
    const target = selectedKey ? drawerTitle.current : (document.getElementById(rowId(focusRequest.key)) ?? heading.current)
    target?.focus()
  }, [focusRequest, journey.data, selectedKey])

  const targetOf = (key: string, link: string): StepTarget => {
    const href = links.resolve(link)

    return { href: href === null ? null : withReturnMarker(href, key), pending: !links.ready }
  }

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

  const dialogStep = dialog ? stepByKey(dialog.stepKey) : null

  const finish = (pointsLeft: boolean, height: number) => (
    <JourneyFinish remaining={remaining} next={nextJourney} pointsLeft={pointsLeft} height={height} onOpenNext={onOpenJourney} />
  )

  return (
    <section aria-labelledby={headingId} aria-busy={journey.loading} data-journey={module} className="min-w-0 space-y-4" style={THEME_STYLE}>
      <OnboardingPanel>
        <header>
          <h2 id={headingId} ref={heading} tabIndex={-1} className="text-lg font-semibold text-balance text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">{summary.title}</h2>
          {summary.blurb && <p className="mt-0.5 text-sm text-muted-foreground">{summary.blurb}</p>}
        </header>

        {journey.data && steps.length > 0 && (
          <div className="mt-4">
            <ProgressMeter progress={progress} />
            {remaining === 0 && <p data-finished className="mt-2 text-sm text-foreground">{`Everything in ${summary.title} is done.`}</p>}
            <div className="mt-4 border-t border-border pt-4"><OnboardingLegend /></div>
          </div>
        )}
      </OnboardingPanel>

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

          {steps.length > 0 && (
            <section className="overflow-x-auto rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8">
              <JourneyRibbon steps={steps} nextKey={next?.key ?? null} selectedKey={selectedKey} onSelect={(step) => setSelectedKey(step.key)} finish={finish} />
            </section>
          )}
        </>
      )}

      <div role="status" aria-live="polite" className="sr-only">{announcement}</div>

      <StepDrawer
        step={selected}
        number={selected ? steps.indexOf(selected) + 1 : 0}
        total={steps.length}
        isNext={selected !== null && next?.key === selected.key}
        target={selected ? targetOf(selected.key, selected.action.link) : { href: null, pending: false }}
        busy={selected !== null && busyKey === selected.key}
        error={selected ? rowErrors[selected.key] || null : null}
        titleRef={drawerTitle}
        canOpenStep={(other) => steps.some((candidate) => candidate.key === other)}
        onClose={() => setSelectedKey(null)}
        onOpenScreen={(step) => rememberGuideAddress(step.key, search ? `${pathname}?${search}` : pathname)}
        onManual={(step, mode) => { setDialogError(null); setDialog({ stepKey: step.key, mode }) }}
        onReopen={(step) => void reopen(step.key)}
        onGoTo={(key) => setSelectedKey(key)}
      />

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
