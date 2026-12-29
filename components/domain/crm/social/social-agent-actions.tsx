'use client'

import { useId } from 'react'
import { CalendarClock, CircleX, Info, Loader2, Save, Send, SquarePen, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AcceptChoice } from '@/lib/social/agent-panel-state'
import type { AgentController } from './social-agent-controller'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'

const ICON: Record<AcceptChoice['action'], typeof Send> = { draft: Save, submit: Send, release: CalendarClock }

/** A notice in the result column's own flow: the warning tone for what the server did less of, or what nobody will read again; the quiet one for anything else it said. */
function Notice({ tone, children }: { tone: 'warning' | 'info'; children: string }) {
  const Icon = tone === 'warning' ? TriangleAlert : Info
  return (
    <p className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-foreground', TONE_BOX[tone])}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT[tone])} aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/**
 * Under the post: what will happen if the big button is pressed (from the run's own review and schedule, with the reason when the server did less than was asked), then ONE button named
 * by what it does, a way to keep the post as a draft, and a way to carry on in the composer. The words sit in the page's own flow; only the row of buttons floats, so the post being
 * read is never covered by a card of text. A failed run has its own box with its own buttons, so the bar does not offer to send it. A daily agent's preview has the same buttons,
 * quieter: its big button is the one on the form.
 */
export function AgentActions({ c }: { c: AgentController }) {
  const base = useId()
  const { run, primary, saveAsDraft } = c
  if (!run || !primary || !saveAsDraft) return null

  const failed = run.status === 'failed'
  const accepting = c.busy?.step === 'accepting' ? c.busy.origin : null
  const waiting = c.busy !== null || c.working
  const error = c.error?.where === 'result' ? c.error.message : null
  const downgraded = run.review.asked !== run.review.effective
  // The post goes out without anybody reading it again: said where the person is looking, in the warning tone.
  const publishesAlone = run.review.effective === 'auto' && primary.action === 'release'
  const PrimaryIcon = ICON[primary.action]
  const reasonId = `${base}-reason`
  const sendsNothing = primary.action === 'draft'

  return (
    <div className="mt-6 space-y-3">
      <div id={reasonId} aria-live="polite" className="space-y-2 text-sm">
        <p>
          <span className="font-medium text-foreground">What will happen. </span>
          <span className="text-muted-foreground">{primary.note}</span>
        </p>
        {run.review.note && <Notice tone={downgraded ? 'warning' : 'info'}>{run.review.note}</Notice>}
        {publishesAlone && !failed && <Notice tone="warning">Nobody reads this again before it goes out.</Notice>}
        {c.primaryBlocked && !failed && (
          <p className="flex items-start gap-2 text-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{c.primaryBlocked}</span>
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-2 text-foreground">
            <CircleX className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
      {!failed && (
        <div className="sticky bottom-3 z-20 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-2 shadow-card-lg">
          <Button
            type="button" size="lg" variant={c.form.daily ? 'outline' : 'default'} disabled={c.primaryBlocked !== null || waiting} aria-describedby={reasonId}
            onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.pressPrimary() }}
          >
            {accepting === 'primary' ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <PrimaryIcon aria-hidden="true" />}
            {accepting === 'primary' ? primary.busyLabel : primary.label}
          </Button>
          {!sendsNothing && (
            <Button type="button" size="lg" variant="outline" disabled={c.draftBlocked !== null || waiting} aria-describedby={reasonId} onClick={c.saveDraft}>
              {accepting === 'draft' ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save aria-hidden="true" />}
              {accepting === 'draft' ? saveAsDraft.busyLabel : saveAsDraft.label}
            </Button>
          )}
          <Button type="button" size="lg" variant="ghost" className="whitespace-nowrap" disabled={c.draftBlocked !== null || waiting} aria-describedby={reasonId} onClick={c.openInComposer}>
            {accepting === 'composer' ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <SquarePen aria-hidden="true" />}
            {accepting === 'composer' ? 'Opening…' : 'Open in composer'}
          </Button>
        </div>
      )}
    </div>
  )
}
