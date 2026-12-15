'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { NOTE_TONE, TOUCH } from './look'

/**
 * A sentence that says what just happened, on the page, until the person does something else. Never a toast: a toast is gone before it has been read on a phone.
 * An error is announced at once (`role="alert"`) and a success politely (`role="status"`), so a screen reader hears each without being interrupted by the other.
 */
export function Notice({ tone, children, className }: { tone: 'success' | 'error' | 'info' | 'caution'; children: ReactNode; className?: string }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm', NOTE_TONE[tone], className)}>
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
