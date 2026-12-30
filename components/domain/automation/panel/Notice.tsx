'use client'

import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { NOTE_TONE, TOUCH } from './look'

/**
 * A sentence that says what just happened, on the page, until the person does something else. Never a toast: a toast is gone before it has been read on a phone.
 * An error is announced at once (`role="alert"`) and a success politely (`role="status"`), so a screen reader hears each without being interrupted by the other.
 *
 * `focusOnShow` is for a sentence that takes the place of the button that was pressed (the button goes away with what it did): it takes the focus too, so a keyboard user is not sent
 * back to the top of the page. Everything else leaves the focus where it is.
 */
export function Notice({ tone, children, className, focusOnShow = false }: { tone: 'success' | 'error' | 'info' | 'caution'; children: ReactNode; className?: string; focusOnShow?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusOnShow) ref.current?.focus()
  }, [focusOnShow])

  return (
    <div
      ref={ref}
      tabIndex={focusOnShow ? -1 : undefined}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm', focusOnShow && 'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50', NOTE_TONE[tone], className)}
    >
      {children}
    </div>
  )
}

/** The link a notice may offer when the session has ended. A plain anchor, because it leaves the app for the sign-in page. */
export function SignInAgain({ className }: { className?: string }) {
  return (
    <a href="/login" className={cn('inline-flex items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50', TOUCH, className)}>
      Sign in again
    </a>
  )
}
