'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { UNAVAILABLE_TEXT } from '@/lib/releases/errors'
import { ERROR_TEXT, HEIGHT } from './styles'

/**
 * Placeholder blocks while the first read is out. Still blocks, not a pulse: nothing here moves, and the words are what a screen reader gets.
 */
export function LoadingBlocks({ rows = 4, label = 'Loading releases', className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" data-loading className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className={cn('rounded-lg bg-muted', index === 0 ? 'h-24' : 'h-10')} />
        ))}
      </div>
    </div>
  )
}

/**
 * One plain sentence, and, when it helps, the one button that does the next thing. A failure says what happened in words and is never only red; feedback after a save is the same
 * box with the plain tone. It is always on the page, never a toast, so it is read when the person is ready and stays until the next thing happens.
 */
export function Notice({ tone, message, action, className }: {
  tone: 'plain' | 'error'
  message: string
  action?: { label: string; onClick: () => void }
  className?: string
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-notice={tone}
      className={cn('flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm', tone === 'error' ? 'border-destructive/40' : 'border-border', className)}
    >
      <p className={cn('min-w-0 flex-1 break-words', tone === 'error' ? ERROR_TEXT : 'text-foreground')}>{message}</p>
      {action && (
        <Button type="button" variant="outline" className={HEIGHT} onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}

/** The whole screen's answer when its backend is not there: also what a person sees if the frontend is deployed before the server is. */
export function UnavailableNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-unavailable>
      <Notice tone="error" message={UNAVAILABLE_TEXT} action={{ label: 'Try again', onClick: onRetry }} />
    </div>
  )
}

/** Nothing to read yet. For a platform owner it is also the way to the first release. */
export function EmptyReleases({ canManage, onNew }: { canManage: boolean; onNew: () => void }) {
  return (
    <div data-empty={canManage ? 'owner' : 'reader'} className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border px-6 py-16 text-center">
      <p className="text-base font-medium text-foreground">{canManage ? 'There are no releases yet' : 'No releases have been published yet'}</p>
      {canManage && (
        <Button type="button" className={HEIGHT} onClick={onNew}>
          New release
        </Button>
      )}
    </div>
  )
}
