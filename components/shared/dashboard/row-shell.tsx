'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * The one wrapper every clickable dashboard row uses: a real button when the row opens something, a plain block when it does not.
 * Keyboard focus is always visible, and a row that is a toggle (a chosen Center) says so with aria-pressed.
 */
export interface RowShellProps {
  onSelect?: () => void
  ariaLabel?: string
  /** true / false makes the row a toggle button; undefined means it is an ordinary button. */
  selected?: boolean
  className?: string
  children: React.ReactNode
}

const BASE = 'w-full rounded-lg px-3 py-2 text-left'

export function RowShell({ onSelect, ariaLabel, selected, className, children }: RowShellProps) {
  if (!onSelect) return <div className={cn(BASE, className)}>{children}</div>

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={ariaLabel}
      aria-pressed={selected}
      className={cn(
        BASE,
        'transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected && 'bg-muted',
        className,
      )}
    >
      {children}
    </button>
  )
}
