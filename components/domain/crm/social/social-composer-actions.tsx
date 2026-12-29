'use client'

import { useEffect, useRef } from 'react'
import { CalendarClock, CircleCheck, CircleX, Info, Loader2, RefreshCw, Save, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { PrimaryAction, PrimaryKind } from '@/lib/social/composer-actions'
import type { CheckLine, CheckTarget } from '@/lib/social/composer-checks'
import type { ComposerError } from '@/lib/social/composer-result'
import { TONE_TEXT } from './social-composer-tones'
import type { Busy } from './social-composer-controller'

const ICON: Record<PrimaryKind, typeof Send> = { publish_now: Send, schedule: CalendarClock, update_schedule: RefreshCw, submit: Send, resubmit: Send, none: Send }

export interface ComposerActionsProps {
  action: PrimaryAction
  busy: Busy | null
  canSaveDraft: boolean
  canSend: boolean
  blockers: CheckLine[]
  error: ComposerError | null
  notice: string | null
  saveState: SaveState
  onSaveDraft: () => void
  onSend: (opener: HTMLElement) => void
  onFix: (target: CheckTarget) => void
}

/** Where the person's work stands: just saved (and when), changed since, or nothing yet. */
export interface SaveState {
  kind: 'saved' | 'unsaved' | 'idle'
  text: string
}

export function saveStateOf(isNew: boolean, dirty: boolean, savedAt: Date | null): SaveState {
  if (dirty) return { kind: 'unsaved', text: savedAt ? `Unsaved changes. Last saved ${formatClock(savedAt)}.` : 'Unsaved changes.' }
  if (savedAt) return { kind: 'saved', text: `Saved ${formatClock(savedAt)}.` }
  return { kind: 'idle', text: isNew ? '' : 'All changes saved.' }
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/**
 * The bar that stays at the bottom of the screen while the form scrolls: what is wrong or what just happened on the left, Save draft and the big button on the right. An error appears
 * here, next to the button that was pressed, and an unavailable big button says why and takes the person to the first thing to fix.
 */
export function ComposerActions({ action, busy, canSaveDraft, canSend, blockers, error, notice, saveState, onSaveDraft, onSend, onFix }: ComposerActionsProps) {
  const PrimaryIcon = ICON[action.kind]
  // An error appears in this bar, which stays in view while the form scrolls. If it is ever not fully in view it is brought in by the least movement: the form is not sent to its top (the person
  // is in the middle of writing) and focus stays where it is (the alert is announced by its role).
  const errorBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (error) errorBox.current?.scrollIntoView?.({ block: 'nearest' }) }, [error])
  const savingDraft = busy?.origin === 'draft'
  const sending = busy?.origin === 'send'
  const justSaved = saveState.kind === 'saved'
  const first = blockers[0]
  // Why the big button is not available: said after a save too, so "Saved" never leaves a greyed button unexplained.
  const blockerHint = action.kind !== 'none' && blockers.length > 0 ? (
    <>
      <span>{blockers.length === 1 ? '1 thing to fix before you can send it.' : `${blockers.length} things to fix before you can send it.`}</span>
      {first.target && <Button type="button" variant="link" className="h-auto min-h-11 p-0 md:min-h-0" onClick={() => onFix(first.target as CheckTarget)}>Show me</Button>}
    </>
  ) : null

  return (
    <div className="sticky bottom-3 z-20 mt-8 rounded-xl border border-border bg-card p-3 shadow-card-lg">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <div className="min-w-0 flex-1 text-sm" aria-live="polite">
          {error ? (
            <div ref={errorBox} role="alert" className="flex flex-wrap items-start gap-x-2 gap-y-1 text-foreground">
              <CircleX className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1">
                <p>{error.message}</p>
                {error.lines && error.lines.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
                    {error.lines.map((line) => <li key={line}>{line}</li>)}
                  </ul>
                )}
              </div>
              {error.target && <Button type="button" variant="outline" size="sm" className="h-11 md:h-7" onClick={() => onFix(error.target as CheckTarget)}>Go to the file</Button>}
            </div>
          ) : notice ? (
            <p className="flex items-start gap-2 text-foreground"><Info className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.info)} aria-hidden="true" /><span>{notice}</span></p>
          ) : justSaved ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground">
              <CircleCheck className={cn('size-4 shrink-0', TONE_TEXT.success)} aria-hidden="true" />
              <span>{saveState.text}</span>
              {blockerHint}
            </p>
          ) : blockerHint ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground">{blockerHint}</p>
          ) : action.note ? (
            <p className="text-muted-foreground">{action.note}</p>
          ) : (
            <p className="text-muted-foreground">{saveState.text}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 md:h-9 @2xl:flex-none" disabled={!canSaveDraft} onClick={onSaveDraft}>
            {savingDraft ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save aria-hidden="true" />}
            {savingDraft ? 'Saving…' : 'Save draft'}
          </Button>
          {action.kind !== 'none' && (
            <Button type="button" className="h-11 flex-1 md:h-9 @2xl:flex-none" disabled={!canSend} onClick={(event) => onSend(event.currentTarget)}>
              {sending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <PrimaryIcon aria-hidden="true" />}
              {sending ? action.busyLabel : action.label}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
