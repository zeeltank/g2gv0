'use client'

/**
 * What the screen says about what it just did: a success in a polite live region (`role="status"`, read out without taking the cursor) and a failure in an alert (`role="alert"`, read out at once,
 * with the server's sentence). The two regions are always on the page, even when empty, because a screen reader only announces a change in a region that was there before it changed.
 */

import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Notice {
  tone: 'success' | 'problem'
  text: string
}

export function NoticeRegion({ notice, onDismiss }: { notice: Notice | null; onDismiss: () => void }) {
  return (
    <>
      <div role="status" aria-live="polite">{notice?.tone === 'success' && <NoticeLine notice={notice} onDismiss={onDismiss} />}</div>
      <div role="alert">{notice?.tone === 'problem' && <NoticeLine notice={notice} onDismiss={onDismiss} />}</div>
    </>
  )
}

function NoticeLine({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const Icon = notice.tone === 'success' ? CircleCheck : CircleAlert
  return (
    <p className={cn('flex items-start gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-foreground', notice.tone === 'success' ? 'border-success/40' : 'border-destructive/40')}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', notice.tone === 'success' ? 'text-muted-foreground' : 'text-destructive')} strokeWidth={1.5} aria-hidden="true" />
      <span className="min-w-0 flex-1">{notice.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss this message"
        className="-my-1 -mr-1 inline-grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <X className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </p>
  )
}
