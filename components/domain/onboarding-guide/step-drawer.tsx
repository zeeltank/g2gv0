'use client'

import Link from 'next/link'
import { useState, type RefObject } from 'react'

import { Button, buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { doneWhenLine, foundLine, stateLine, statusText } from '@/lib/onboarding-guide/guide'
import type { JourneyStep } from '@/services/onboarding-guide/types'
import type { ManualAction } from './step-action-dialog'
import { StatusBadge, THEME_STYLE, visualOf } from './onboarding-ui'
import { rowId } from './journey-ribbon'

/** What a step's button does: where it goes, and whether the person's menu is still being read. */
export interface StepTarget {
  /** The address with the return marker, or null when the person's menu has no such screen. */
  href: string | null
  /** The menu is still loading, so a missing address may yet arrive. */
  pending: boolean
}

const FOCUS = 'touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/**
 * One step, in a drawer on the right (a full-height sheet on a phone), as in K12: what the step is for, what the system looks for, what it found, the button that opens the
 * real screen and, quietly, what else the person may do with it.
 *
 * It only shows what the server last said and asks the server for every change: skipping, marking done and reopening change nothing here until the list has been read again
 * (the drawer is open on a step KEY, so it shows the newer answer when it lands). Exactly one button on the whole screen is the primary one: the next step's. When the drawer
 * closes, the cursor goes back to the step's segment.
 */
export function StepDrawer({ step, number, total, isNext, target, busy, error, titleRef, canOpenStep, onClose, onOpenScreen, onManual, onReopen, onGoTo }: {
  step: JourneyStep | null
  /** Its place in the journey, from 1. */
  number: number
  total: number
  isNext: boolean
  target: StepTarget
  busy: boolean
  error: string | null
  /** The drawer's title, so the screen can put the cursor on it after a change. It has no `id` of its own to set: Radix names the dialog from the id it gives the title. */
  titleRef: RefObject<HTMLHeadingElement | null>
  /** The step this one waits on is on screen, so "Go to that step" can open it. */
  canOpenStep: (key: string) => boolean
  onClose: () => void
  /** The person pressed the button that opens the real screen. */
  onOpenScreen: (step: JourneyStep) => void
  onManual: (step: JourneyStep, action: ManualAction) => void
  onReopen: (step: JourneyStep) => void
  onGoTo: (key: string) => void
}) {
  // The last step shown, so the drawer keeps its words while it slides closed (state adjusted while rendering, not a ref read during it).
  const [last, setLast] = useState<JourneyStep | null>(step)
  if (step && step !== last) setLast(step)
  const shown = step ?? last

  return (
    <Sheet open={step !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      {shown && (
        <SheetContent
          side="right"
          data-step-drawer={shown.key}
          style={THEME_STYLE} className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
          onOpenAutoFocus={(event) => { event.preventDefault(); titleRef.current?.focus() }}
          onCloseAutoFocus={(event) => { event.preventDefault(); document.getElementById(rowId(shown.key))?.focus() }}
        >
          <DrawerBody
            step={shown}
            number={number}
            total={total}
            isNext={isNext}
            target={target}
            busy={busy}
            error={error}
            titleRef={titleRef}
            canOpenStep={canOpenStep}
            onOpenScreen={onOpenScreen}
            onManual={onManual}
            onReopen={onReopen}
            onGoTo={onGoTo}
          />
        </SheetContent>
      )}
    </Sheet>
  )
}

function DrawerBody({ step, number, total, isNext, target, busy, error, titleRef, canOpenStep, onOpenScreen, onManual, onReopen, onGoTo }: {
  step: JourneyStep
  number: number
  total: number
  isNext: boolean
  target: StepTarget
  busy: boolean
  error: string | null
  titleRef: RefObject<HTMLHeadingElement | null>
  canOpenStep: (key: string) => boolean
  onOpenScreen: (step: JourneyStep) => void
  onManual: (step: JourneyStep, action: ManualAction) => void
  onReopen: (step: JourneyStep) => void
  onGoTo: (key: string) => void
}) {
  const found = foundLine(step)
  const doneWhen = doneWhenLine(step.doneWhen)
  const manual = stateLine(step)
  const waiting = step.status === 'waiting'
  const visual = visualOf(step.status, isNext)
  const primary = isNext && step.status === 'todo'

  return (
    <>
      <header className="border-b border-border p-5 pr-14">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase tabular-nums">{`Step ${number} of ${total}`}</p>
        <SheetTitle ref={titleRef} tabIndex={-1} className="mt-0.5 text-lg leading-snug font-semibold tracking-normal text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {step.title}
        </SheetTitle>
        <SheetDescription asChild>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge visual={visual} text={statusText(step)} />
            {isNext && step.status === 'todo' && <span className="text-xs text-muted-foreground">Next step</span>}
          </div>
        </SheetDescription>
      </header>

      <div data-drawer-body className="flex-1 space-y-4 overflow-y-auto p-5">
        {step.why && <p className="text-sm leading-relaxed text-muted-foreground">{step.why}</p>}

        {(doneWhen || found) && (
          <div className="rounded-xl border border-border bg-muted/50 p-4">
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">What the system looks for</p>
            {doneWhen && <p className="text-sm text-foreground">{doneWhen}</p>}
            {found && <p className="mt-2 text-sm font-medium text-foreground tabular-nums">{found}</p>}
          </div>
        )}

        {manual && (
          <p className="text-sm text-muted-foreground">
            {manual}
            {step.state?.note ? <span className="mt-1 block break-words">{step.state.note}</span> : null}
          </p>
        )}

        {waiting && step.waitingOn && (
          <p className="text-sm text-foreground">
            {`Waiting on ${step.waitingOn.title}. `}
            {canOpenStep(step.waitingOn.key) && (
              <button
                type="button"
                onClick={() => onGoTo(step.waitingOn!.key)}
                className={cn('inline-flex min-h-10 items-center rounded-md px-1 text-sm text-primary underline-offset-4 hover:underline', FOCUS)}
              >
                Go to that step
              </button>
            )}
          </p>
        )}
      </div>

      <footer className="space-y-3 border-t border-border p-5">
        {!waiting && step.action.label && <StepLink step={step} target={target} primary={primary} onOpen={() => onOpenScreen(step)} />}

        <div className="flex flex-wrap items-center gap-2">
          {step.canSkip && step.status !== 'skipped' && step.status !== 'done' && (
            <QuietButton disabled={busy} onClick={() => onManual(step, 'skip')}>Skip this step</QuietButton>
          )}
          {step.canAcknowledge && step.status !== 'done' && !waiting && (
            <QuietButton disabled={busy} onClick={() => onManual(step, 'acknowledge')}>Mark as done</QuietButton>
          )}
          {step.state && <QuietButton disabled={busy} onClick={() => onReopen(step)}>Reopen</QuietButton>}
        </div>

        {!waiting && step.action.label && target.href === null && !target.pending && (
          <p className="text-sm text-muted-foreground">This screen is not in your menu.</p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </footer>
    </>
  )
}

function StepLink({ step, target, primary, onOpen }: { step: JourneyStep; target: StepTarget; primary: boolean; onOpen: () => void }) {
  const classes = cn(buttonVariants({ variant: primary ? 'default' : 'outline', size: 'lg' }), 'min-h-10 w-full justify-center px-4', FOCUS)

  if (target.href === null) {
    // The menu is still being read, or the screen is not in it: a button that goes nowhere would be a dead control, so it is drawn disabled and the reason is written below.
    return target.pending ? (
      <span aria-disabled="true" className={cn(classes, 'pointer-events-none opacity-50')}>{step.action.label}</span>
    ) : null
  }

  return (
    <Link href={target.href} data-step-link={step.key} className={classes} onClick={onOpen}>
      {step.action.label}
    </Link>
  )
}

function QuietButton({ children, disabled, onClick }: { children: string; disabled: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="lg" disabled={disabled} onClick={onClick} className={cn('min-h-10 px-3 text-muted-foreground hover:text-foreground', FOCUS)}>
      {children}
    </Button>
  )
}
