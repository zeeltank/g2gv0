'use client'

/**
 * THE DELIVERY TRACK: the one thing this module does that nothing else in the app does. Every account a post goes to is a small horizontal track, Waiting > Publishing > Live, with the
 * logo and the name of the account, the time, and a link to the live post. When an account did not take the post, the track ends in Failed (or Needs checking), says in plain words
 * what happened, and puts the fix right there: Retry, Renew publishing, Edit, or "open the account and look". An account where the post is live also holds the one thing that can be done
 * there: Delete from that network (an administrator, where the network allows it), or the plain reason it cannot be done here.
 */
import Link from 'next/link'
import { Fragment, useState } from 'react'
import { Check, ExternalLink, Loader2, Search, Trash2, TriangleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { canRemoveFrom, whyNotSentence } from '@/lib/social/remote-actions'
import { deliveryCaption, failureAdvice, trackSteps, type StepState, type TrackStep } from '@/lib/social/workspace-actions'
import type { SocialAccount, SocialPost, SocialTarget } from '@/services/social'
import { viewLinkLabel } from '@/lib/social/workspace-youtube'
import { PlatformIcon, TargetStatusChip, formatWhen, platformLabel, PLATFORM_META } from './social-platform'

const RED_TEXT = 'text-[color-mix(in_oklab,var(--destructive)_60%,var(--foreground))]'
const AMBER_TEXT = 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]'

function StepDot({ step }: { step: TrackStep }) {
  const base = 'inline-flex size-5 shrink-0 items-center justify-center rounded-full'
  switch (step.state) {
    case 'done':
      return <span className={cn(base, 'bg-success text-success-foreground')}><Check className="size-3.5" strokeWidth={3} aria-hidden="true" /></span>
    case 'current':
      return step.key === 'publishing'
        ? <span className={cn(base, 'border-2 border-primary text-primary')}><Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /></span>
        : <span className={cn(base, 'border-2 border-primary')}><span className="size-1.5 rounded-full bg-primary" /></span>
    case 'failed':
      return <span className={cn(base, 'bg-destructive text-destructive-foreground')}><X className="size-3.5" strokeWidth={3} aria-hidden="true" /></span>
    case 'check':
      return <span className={cn(base, 'bg-warning text-warning-foreground')}><Search className="size-3" strokeWidth={3} aria-hidden="true" /></span>
    case 'removed':
      return <span className={cn(base, 'bg-muted text-muted-foreground')}><Trash2 className="size-3" aria-hidden="true" /></span>
    default:
      return <span className={cn(base, 'border border-border bg-background')} />
  }
}

const LABEL: Record<StepState, string> = {
  done: 'text-foreground',
  current: 'font-medium text-foreground',
  upcoming: 'text-muted-foreground',
  failed: cn('font-medium', RED_TEXT),
  check: cn('font-medium', AMBER_TEXT),
  removed: 'font-medium text-muted-foreground',
}

/** Waiting > Publishing > Live as a row of three: a dot and a word for each step, joined by a line that fills once the step before it is done. */
function Steps({ steps, name }: { steps: TrackStep[]; name: string }) {
  return (
    <ol aria-label={`Delivery to ${name}`} className="flex items-center gap-2">
      {steps.map((step, index) => {
        const last = index === steps.length - 1
        return (
          <Fragment key={step.key}>
            <li className="flex shrink-0 items-center gap-1.5" aria-current={step.state === 'current' ? 'step' : undefined}>
              <StepDot step={step} />
              <span className={cn('text-xs', LABEL[step.state])}>{step.label}</span>
            </li>
            {!last && <li aria-hidden="true" className={cn('h-px min-w-3 flex-1', step.state === 'done' ? 'bg-success' : 'bg-border')} />}
          </Fragment>
        )
      })}
    </ol>
  )
}

interface Props {
  post: SocialPost
  target: SocialTarget
  accounts: readonly SocialAccount[]
  canDecide: boolean
  busy: boolean
  now: Date
  /** Edit the post (opens the composer); null when the post cannot be edited any more. */
  onEdit: (() => void) | null
  onRetry: (target: SocialTarget) => void
  /** Ask to delete the post from this account; `opener` is the button, so focus can come back to it. */
  onRemove: (target: SocialTarget, opener: Element | null) => void
  onResolve: (target: SocialTarget, result: { result: 'published'; permalink: string } | { result: 'not_published' }) => void
}

export function SocialDrawerTrack({ post, target, accounts, canDecide, busy, now, onEdit, onRetry, onRemove, onResolve }: Props) {
  const [link, setLink] = useState('')
  const steps = trackSteps(target.status)
  const meta = PLATFORM_META[target.platform]
  const name = target.account_name || platformLabel(target.platform)
  const stillConnected = accounts.some((account) => account.id === target.connector_id)
  const trouble = target.status === 'failed' || target.status === 'needs_check'
  const advice = trouble ? failureAdvice(target) : null
  const caption = deliveryCaption(post, target, now)
  const whyNot = whyNotSentence(target)
  const removable = canRemoveFrom(target, { canDecide })

  return (
    <li className={cn('space-y-3 rounded-lg border bg-card p-3', target.status === 'failed' ? 'border-destructive/40' : target.status === 'needs_check' ? 'border-warning/50' : 'border-border')}>
      <div className="flex items-center gap-2.5">
        <PlatformIcon platform={target.platform} boxed />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{name}</p>
          <p className="text-xs text-muted-foreground">{meta?.label} {meta?.accountNoun.toLowerCase()}</p>
        </div>
        <TargetStatusChip status={target.status} />
      </div>

      <Steps steps={steps} name={name} />

      {target.status === 'published' ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{target.published_at ? `Live since ${formatWhen(target.published_at, { zone: true })}` : 'Live'}</span>
          {target.permalink && !whyNot && (
            <a href={target.permalink} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              {viewLinkLabel(target.platform)} <ExternalLink className="size-3" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </p>
      ) : (
        !trouble && (
          <p className="text-xs text-muted-foreground">
            {caption}
            {target.status === 'pending' && target.next_attempt_at && ` Next attempt: ${formatWhen(target.next_attempt_at, { zone: true })}.`}
            {target.status === 'pending' && !target.next_attempt_at && post.status === 'scheduled' && post.scheduled_for && ` ${formatWhen(post.scheduled_for, { zone: true })}.`}
          </p>
        )
      )}

      {!stillConnected && <p className="text-xs text-muted-foreground">This account is no longer connected.</p>}

      {whyNot && (
        <div className="space-y-2 text-sm">
          <p className="text-foreground">{whyNot}</p>
          {target.permalink && (
            <Button asChild size="lg" variant="outline" className="max-sm:h-11">
              <a href={target.permalink} target="_blank" rel="noreferrer noopener">
                Open it <ExternalLink className="size-3.5" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
          )}
        </div>
      )}

      {removable && (
        <Button type="button" size="lg" variant="outline" className={cn('max-sm:h-11', RED_TEXT, 'hover:text-destructive')} disabled={busy} onClick={(event) => onRemove(target, event.currentTarget)}>
          <Trash2 className="size-4" aria-hidden="true" />
          Delete from {platformLabel(target.platform)}
        </Button>
      )}

      {trouble && advice && (
        <div className="space-y-2.5 text-sm">
          {target.error && (
            <p className={cn('flex items-start gap-1.5', target.status === 'failed' ? RED_TEXT : AMBER_TEXT)}>
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{target.error}</span>
            </p>
          )}
          <p className="text-foreground">{advice.sentence}{!canDecide && (advice.fix === 'retry' || advice.fix === 'check') ? ' Ask an administrator to do this.' : ''}</p>

          <div className="flex flex-wrap items-center gap-2">
            {advice.fix === 'edit' && onEdit && <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={onEdit}>Edit post</Button>}
            {advice.fix === 'renew' && canDecide && (
              <Button asChild size="lg" variant="outline" className="max-sm:h-11"><Link href="/ingestion">Renew publishing <ExternalLink className="size-3.5" aria-hidden="true" /></Link></Button>
            )}
            {canDecide && target.status === 'failed' && (advice.fix === 'retry' || advice.fix === 'renew') && (
              <Button type="button" size="lg" variant={advice.fix === 'retry' ? 'default' : 'outline'} className="max-sm:h-11" disabled={busy} onClick={() => onRetry(target)}>
                {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                Retry
              </Button>
            )}
          </div>

          {advice.fix === 'check' && canDecide && (
            <div className="space-y-2">
              <p className="font-medium text-foreground">Is this post on the account?</p>
              <div className="flex flex-wrap gap-2">
                <Input
                  className="min-w-0 flex-1 basis-48 max-sm:h-11"
                  type="url"
                  placeholder="Paste the link of the post"
                  aria-label={`Link of the post on ${name}`}
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                />
                <Button type="button" size="lg" className="max-sm:h-11" disabled={busy || !link.trim()} onClick={() => onResolve(target, { result: 'published', permalink: link.trim() })}>Yes, it is there</Button>
                <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={() => onResolve(target, { result: 'not_published' })}>No, it is not there</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  )
}
