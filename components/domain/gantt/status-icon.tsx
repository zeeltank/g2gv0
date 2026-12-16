'use client'

import { CircleAlert, CircleCheck, CircleDashed, CirclePause } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StatusKind } from './status'

/**
 * The status of a row as a shape (lucide, 16 px, stroke 1.5; research C 1.2). The shape carries the state, the word is in the row's accessible name and in the legend, and a hue only repeats
 * what the shape says: green is mixed half with the text colour so the check reads at 5.4:1 on a card (the shared status badge does the same), blue is the accent, red is the one status hue.
 * Every icon is decorative (`aria-hidden`): a row says its state in words.
 */

/** A circle with its right half filled: work has begun. lucide has no such icon; this one is drawn on the same 24 grid with the same stroke. */
function HalfCircle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </svg>
  )
}

export function StatusIcon({ kind, late, className }: { kind: StatusKind; late: boolean; className?: string }) {
  const size = cn('size-4 shrink-0', className)
  if (late) return <CircleAlert className={cn(size, 'text-destructive')} strokeWidth={1.5} aria-hidden="true" />
  switch (kind) {
    case 'completed':
      return <CircleCheck className={cn(size, 'text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success')} strokeWidth={1.5} aria-hidden="true" />
    case 'in-progress':
      return <HalfCircle className={cn(size, 'text-primary')} />
    case 'on-hold':
      return <CirclePause className={cn(size, 'text-muted-foreground')} strokeWidth={1.5} aria-hidden="true" />
    default:
      return <CircleDashed className={cn(size, 'text-muted-foreground')} strokeWidth={1.5} aria-hidden="true" />
  }
}
