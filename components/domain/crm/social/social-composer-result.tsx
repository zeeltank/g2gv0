'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { CheckCircle2, CircleDot, CircleX, ExternalLink, Info, SearchCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ResultSummary, ResultTone, ResultTrack, TrackState } from '@/lib/social/composer-result'
import { PlatformIcon, platformLabel } from './social-platform'
import { FOCUS_RING, TONE_BOX, TONE_TEXT } from './social-composer-tones'

const TONE_ICON: Record<ResultTone, typeof CheckCircle2> = { success: CheckCircle2, warning: TriangleAlert, error: CircleX, info: Info }

type StepLook = 'done' | 'current' | 'todo' | 'failed' | 'check'

/** The three steps an account goes through. A failed account ends in "Failed", one whose outcome is unknown in "Needs checking". */
function stepsOf(state: TrackState): { label: string; look: StepLook }[] {
  switch (state) {
    case 'waiting': return [{ label: 'Waiting', look: 'current' }, { label: 'Publishing', look: 'todo' }, { label: 'Live', look: 'todo' }]
    case 'sending': return [{ label: 'Waiting', look: 'done' }, { label: 'Publishing', look: 'current' }, { label: 'Live', look: 'todo' }]
    case 'live': return [{ label: 'Waiting', look: 'done' }, { label: 'Publishing', look: 'done' }, { label: 'Live', look: 'done' }]
    case 'failed': return [{ label: 'Waiting', look: 'done' }, { label: 'Publishing', look: 'done' }, { label: 'Failed', look: 'failed' }]
    case 'removed': return [{ label: 'Waiting', look: 'done' }, { label: 'Publishing', look: 'done' }, { label: 'Removed', look: 'todo' }]
    default: return [{ label: 'Waiting', look: 'done' }, { label: 'Publishing', look: 'done' }, { label: 'Needs checking', look: 'check' }]
  }
}

const STEP_STYLE: Record<StepLook, string> = {
  done: 'text-muted-foreground',
  current: 'bg-primary/10 text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))] font-medium',
  todo: 'text-muted-foreground/70',
  failed: 'bg-destructive/10 font-medium text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]',
  check: 'bg-warning/10 font-medium text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))] dark:text-warning',
}

function StepIcon({ look }: { look: StepLook }) {
  const className = 'size-3.5'
  if (look === 'done') return <CheckCircle2 className={className} aria-hidden="true" />
  if (look === 'failed') return <CircleX className={className} aria-hidden="true" />
  if (look === 'check') return <SearchCheck className={className} aria-hidden="true" />
  return <CircleDot className={className} aria-hidden="true" />
}

/** The signature move of the module in small: one account, one horizontal track, and the plain next step when it did not go out. */
function DeliveryTrack({ track }: { track: ResultTrack }) {
  const steps = stepsOf(track.state)
  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
          <PlatformIcon platform={track.platform} boxed />
          <span className="truncate">{track.name || platformLabel(track.platform)}</span>
        </span>
        <ol className="flex flex-wrap items-center gap-1 text-xs" aria-label={`Progress for ${track.name || platformLabel(track.platform)}`}>
          {steps.map((step, index) => (
            <li key={step.label} className="flex items-center gap-1">
              {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-border" />}
              <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5', STEP_STYLE[step.look])}><StepIcon look={step.look} />{step.label}</span>
            </li>
          ))}
        </ol>
        {track.permalink && (
          <a href={track.permalink} target="_blank" rel="noreferrer" className={cn('ml-auto inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary underline underline-offset-4', FOCUS_RING)}>
            View post <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
      {track.state !== 'live' && (
        <p className="text-sm text-muted-foreground">
          {track.text}
          {track.fix === 'connectors' && <> <Link href="/ingestion" className={cn('rounded-sm font-medium text-primary underline underline-offset-4', FOCUS_RING)}>Open Connectors</Link></>}
        </p>
      )}
      {track.detail && <p className="text-xs text-muted-foreground">{track.detail}</p>}
    </li>
  )
}

export interface ComposerResultProps {
  summary: ResultSummary
  onDone: () => void
  onAnother: () => void
}

/** What happened, once the big button worked: told from what the server answered, with each account's own track. The person chooses what to do next. */
export function ComposerResult({ summary, onDone, onAnother }: ComposerResultProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const Icon = TONE_ICON[summary.tone]
  return (
    <section aria-labelledby="social-composer-result-title" className="mx-auto w-full max-w-2xl space-y-6 py-6">
      <div className={cn('flex items-start gap-4 rounded-xl border p-4', TONE_BOX[summary.tone])}>
        <Icon className={cn('mt-0.5 size-6 shrink-0', TONE_TEXT[summary.tone])} aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 id="social-composer-result-title" ref={heading} tabIndex={-1} className="text-xl font-semibold text-foreground outline-none">{summary.title}</h2>
          <p className="text-sm text-foreground">{summary.detail}</p>
        </div>
      </div>
      {summary.tracks.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card" aria-label="Each account">
          {summary.tracks.map((track) => <DeliveryTrack key={track.id} track={track} />)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 md:h-9" onClick={onDone}>Done</Button>
        <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onAnother}>Write another post</Button>
      </div>
    </section>
  )
}
