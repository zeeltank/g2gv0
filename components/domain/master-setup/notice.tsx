'use client'

import type { ReactNode } from 'react'
import { NOTE_TONE } from '@/lib/workflows/tones'
import { cn } from '@/lib/utils'
import { COPY } from './copy'

/**
 * A sentence that says what just happened, on the page, until the person does something else. Never a toast: a toast is gone before it has been read on a phone.
 * An error is announced at once (`role="alert"`), a success or a note politely (`role="status"`). The look is the product's own: a solid surface with a coloured border and the
 * text in the foreground colour.
 */
export function Notice({ tone, children, className }: { tone: 'success' | 'error' | 'info' | 'caution'; children: ReactNode; className?: string }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm', NOTE_TONE[tone], className)}>
      {children}
    </div>
  )
}

/** The link a notice offers when the session has ended. A plain anchor, because it leaves the app for the sign-in page. */
export function SignInAgain() {
  return (
    <a
      href="/login"
      className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
    >
      {COPY.signInAgain}
    </a>
  )
}
