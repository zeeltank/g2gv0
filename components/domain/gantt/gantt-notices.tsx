'use client'

import type { ReactNode } from 'react'
import { CircleAlert, Lock, TriangleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { violationText } from './text'

/**
 * THE NOTICES ABOVE THE CHART: why it is read-only, how many tasks start before the one they depend on, a failed save with Retry, a conflict with its two choices, a move that was refused.
 *
 * A failure is `role="alert"`: it is read as it appears, so it is not repeated in the polite region. The sentence is the server's own (D10). The words are in the ink of the text tokens, with the
 * state in the icon and the border (the Task Calendar's red-on-pink banner measures below 4.5:1; this does not rely on it).
 */

const BANNER = 'flex items-start gap-3 rounded-lg border px-3 py-2 text-sm text-foreground'

export function ReadOnlyBanner({ reason }: { reason: string }) {
  return (
    <div data-gantt-readonly className={cn(BANNER, 'items-center border-border bg-muted/50')}>
      <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <span>{reason}</span>
    </div>
  )
}

export function ViolationStrip({ count, onShow, children }: { count: number; onShow: () => void; children?: ReactNode }) {
  return (
    <div data-gantt-strip className={cn(BANNER, 'items-center border-border bg-card')}>
      <TriangleAlert className="size-4 shrink-0 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      <span>{violationText(count)}</span>
      <button type="button" onClick={onShow} className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {count === 1 ? 'Show it' : 'Show the first'}
      </button>
      {children}
    </div>
  )
}

export function FailureBanner({ text, onRetry, onDismiss }: { text: string; onRetry: () => void; onDismiss: () => void }) {
  return (
    <div role="alert" data-gantt-failure className={cn(BANNER, 'border-destructive/40 bg-destructive/5')}>
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      <span className="min-w-0 flex-1">{text}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
      <Button variant="ghost" size="sm" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}

export function ConflictBanner({ text, onMine, onTheirs }: { text: string; onMine: () => void; onTheirs: () => void }) {
  return (
    <div role="alert" data-gantt-conflict className={cn(BANNER, 'border-border bg-card')}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      <span className="min-w-0 flex-1">{text}</span>
      <Button variant="outline" size="sm" onClick={onMine}>
        Use mine
      </Button>
      <Button variant="outline" size="sm" onClick={onTheirs}>
        Keep theirs
      </Button>
    </div>
  )
}

export function NoticeBanner({ text, details, onDismiss }: { text: string; details: readonly string[]; onDismiss: () => void }) {
  return (
    <div role="alert" data-gantt-notice className={cn(BANNER, 'border-destructive/40 bg-destructive/5')}>
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p>{text}</p>
        {details.length > 0 && (
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
            {details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={onDismiss}>
        <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </Button>
    </div>
  )
}

export function SkippedNote({ count }: { count: number }) {
  return (
    <p data-gantt-skipped className="text-xs text-muted-foreground">
      {count === 1 ? 'One item could not be drawn.' : `${count} items could not be drawn.`}
    </p>
  )
}
