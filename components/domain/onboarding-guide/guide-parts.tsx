'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Placeholder rows while the first read is out. Still blocks, not a pulse: nothing here moves, and the words "Loading…" are what a screen reader gets.
 */
export function LoadingRows({ rows, label }: { rows: number; label: string }) {
  return (
    <div role="status" aria-busy="true" data-loading>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="h-10 rounded-md bg-muted" />
        ))}
      </div>
    </div>
  )
}

/** One plain sentence, and, when reading again can help, the one button that does it. An error says what happened in words; it is never only red. */
export function Notice({ tone, message, action }: {
  tone: 'plain' | 'error'
  message: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-notice={tone}
      className={cn('mb-3 flex flex-wrap items-center gap-3 rounded-md border bg-card px-3 py-3 text-sm', tone === 'error' ? 'border-destructive/40' : 'border-border')}
    >
      <p className={cn('min-w-0 flex-1 break-words', tone === 'error' ? 'text-destructive' : 'text-foreground')}>{message}</p>
      {action && (
        <Button type="button" variant="outline" size="lg" className="min-h-10" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}
