'use client'

import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { UNAVAILABLE_TEXT } from '@/lib/releases/errors'
import { ERROR_TEXT, FOCUS, HEIGHT } from './styles'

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
 *
 * A notice has the role that announces it (`alert` for a failure, `status` for the plain tone). A `status` that appears already filled is often not announced, because a screen reader
 * only speaks changes to a live region it already knows: where the notice is feedback to something the person just did, it goes inside a live region that was on the page before and
 * says `live={false}` so that it carries no role of its own.
 */
export function Notice({ tone, message, action, className, live = true }: {
  tone: 'plain' | 'error'
  message: string
  action?: { label: string; onClick: () => void }
  className?: string
  live?: boolean
}) {
  return (
    <div
      role={live ? (tone === 'error' ? 'alert' : 'status') : undefined}
      data-notice={tone}
      className={cn('flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm', tone === 'error' ? 'border-destructive/40' : 'border-border', className)}
    >
      <p className={cn('min-w-0 flex-1 break-words', tone === 'error' ? ERROR_TEXT : 'text-foreground')}>{message}</p>
      {action && (
        <Button type="button" variant="outline" className={cn(HEIGHT, FOCUS)} onClick={action.onClick}>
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

/**
 * Nothing to read yet. For a platform owner it is also the way to the first release. When the form for that release is cancelled the page comes back without the button that opened
 * the form, and `takeFocus` puts the keyboard on the sentence that says where the person is.
 */
export function EmptyReleases({ canManage, onNew, takeFocus, onFocused }: { canManage: boolean; onNew: () => void; takeFocus?: boolean; onFocused?: () => void }) {
  const sentence = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!takeFocus) return

    sentence.current?.focus()
    onFocused?.()
  }, [takeFocus, onFocused])

  return (
    <div data-empty={canManage ? 'owner' : 'reader'} className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border px-6 py-16 text-center">
      <p ref={sentence} tabIndex={-1} className="text-base font-medium text-foreground outline-none">{canManage ? 'There are no releases yet' : 'No releases have been published yet'}</p>
      {canManage && (
        <Button type="button" className={HEIGHT} onClick={onNew}>
          New release
        </Button>
      )}
    </div>
  )
}
