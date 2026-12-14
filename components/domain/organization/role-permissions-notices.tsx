'use client'

import type { ReactNode } from 'react'
import { AlertCircle, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

type Tone = 'info' | 'warning' | 'error'

const TONE_CLASSES: Record<Tone, string> = {
  info: 'border-border bg-muted/20 text-muted-foreground',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200',
  error: 'border-destructive/20 bg-destructive/5 text-destructive',
}

const TONE_ICONS = { info: Info, warning: TriangleAlert, error: AlertCircle }

/**
 * One full-width line across the top of the permissions pane, in the same shape as the error line
 * the screen has always had: info for something the person should know and nothing more, warning for
 * something that deserves a look, error for something that failed.
 */
export function Notice({
  tone,
  children,
  action,
  role,
}: {
  tone: Tone
  children: ReactNode
  /** A button that does something about it. */
  action?: ReactNode
  /** Errors interrupt a screen reader; the rest wait their turn. Override for a notice that needs the other. */
  role?: 'alert' | 'status'
}) {
  const Icon = TONE_ICONS[tone]

  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={cn('flex items-center gap-2 border-b px-6 py-3 text-sm', TONE_CLASSES[tone])}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">{children}</p>
      {action}
    </div>
  )
}
