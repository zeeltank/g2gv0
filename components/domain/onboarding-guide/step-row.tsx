'use client'

import Link from 'next/link'
import { ChevronDown, ChevronRight } from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { doneWhenLine, foundLine, stateLine, statusText } from '@/lib/onboarding-guide/guide'
import type { JourneyStep } from '@/services/onboarding-guide/types'
import type { ManualAction } from './step-action-dialog'
import { StepMark } from './step-mark'

export const rowId = (key: string) => `onboarding-step-${key}`
export const panelId = (key: string) => `onboarding-step-panel-${key}`

/** What a step's button does: where it goes, and whether the person's menu is still being read. */
export interface StepTarget {
  /** The address with the return marker, or null when the person's menu has no such screen. */
  href: string | null
  /** The menu is still loading, so a missing address may yet arrive. */
  pending: boolean
}

const FOCUS = 'touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/**
 * One step of a journey: a checkbox, its title and its status as words on one line, and, when open, why it matters, what the system looks for, what it found, the button that
 * opens the real screen and, quietly, what else the person may do with it.
 *
 * Exactly one button on the whole screen is the primary one: the open NEXT step's. Every other open step has its link in the outline style.
 */
export function StepRow({ step, open, isNext, target, busy, error, canOpenStep, onToggle, onOpenScreen, onManual, onReopen, onGoTo }: {
  step: JourneyStep
  open: boolean
  isNext: boolean
  target: StepTarget
  busy: boolean
  error: string | null
  /** The step this one waits on is in the list on screen, so "Go to" can open it. */
  canOpenStep: (key: string) => boolean
  onToggle: () => void
  /** The person pressed the button that opens the real screen. */
  onOpenScreen: () => void
  onManual: (action: ManualAction) => void
  onReopen: () => void
  onGoTo: (key: string) => void
}) {
  const found = foundLine(step)
  const doneWhen = doneWhenLine(step.doneWhen)
  const manual = stateLine(step)
  const status = statusText(step)
  const waiting = step.status === 'waiting'
  const Chevron = open ? ChevronDown : ChevronRight

  return (
    <li data-step={step.key} data-status={step.status} className="rounded-md">
      <button
        type="button"
        id={rowId(step.key)}
        aria-expanded={open}
        aria-controls={panelId(step.key)}
        onClick={onToggle}
        className={cn(
          'flex min-h-10 w-full items-start gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted',
          FOCUS,
        )}
      >
        <span className="flex h-6 items-center"><StepMark status={step.status} /></span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-sm break-words text-foreground', isNext && 'font-medium')}>{step.title}</span>
          {step.status === 'done' && !open && found && <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">{found}</span>}
        </span>
        <span className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground" title={status}>{status}</span>
        <Chevron className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" strokeWidth={1.5} />
      </button>

      {open && (
        <div id={panelId(step.key)} role="group" aria-labelledby={rowId(step.key)} className="mb-2 ml-8 flex flex-col gap-2 border-l border-border pb-2 pl-4 sm:ml-10">
          {isNext && <p className="text-xs text-muted-foreground">Next step</p>}
          {step.why && <p className="max-w-prose text-sm text-muted-foreground">{step.why}</p>}
          {doneWhen && <p className="max-w-prose text-sm text-muted-foreground">{doneWhen}</p>}
          {found && <p className="text-sm font-medium text-foreground tabular-nums">{found}</p>}
          {manual && (
            <p className="text-sm text-muted-foreground">
              {manual}
              {step.state?.note ? <span className="block break-words">{step.state.note}</span> : null}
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

          <div className="flex flex-wrap items-center gap-2">
            {!waiting && step.action.label && <StepLink step={step} target={target} primary={isNext && step.status === 'todo'} onOpen={onOpenScreen} />}
            {step.canSkip && step.status !== 'skipped' && step.status !== 'done' && (
              <QuietButton disabled={busy} onClick={() => onManual('skip')}>Skip this step</QuietButton>
            )}
            {step.canAcknowledge && step.status !== 'done' && !waiting && (
              <QuietButton disabled={busy} onClick={() => onManual('acknowledge')}>Mark as done</QuietButton>
            )}
            {step.state && <QuietButton disabled={busy} onClick={onReopen}>Reopen</QuietButton>}
          </div>

          {!waiting && step.action.label && target.href === null && !target.pending && (
            <p className="text-sm text-muted-foreground">This screen is not in your menu.</p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </li>
  )
}

function StepLink({ step, target, primary, onOpen }: { step: JourneyStep; target: StepTarget; primary: boolean; onOpen: () => void }) {
  const classes = cn(buttonVariants({ variant: primary ? 'default' : 'outline', size: 'lg' }), 'min-h-10 px-4', FOCUS)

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
