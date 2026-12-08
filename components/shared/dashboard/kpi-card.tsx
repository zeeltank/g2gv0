'use client'

import * as React from 'react'
import { ArrowDown, ArrowUp, Minus, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export interface KpiDelta {
  /** In words, and always against something: "3 more than last month". */
  text: string
  direction: 'up' | 'down' | 'flat'
}

export interface KpiCardProps {
  label: string
  /** The one figure, already formatted ("62%"). */
  value: string
  /** What the figure counts ("of 412 role requirements"). */
  caption?: string
  /** A change, only when the server gave both sides to compare. Neutral grey on purpose: more or fewer is not good or bad by itself. */
  delta?: KpiDelta
  icon?: LucideIcon
  /** loading shows a placeholder; unavailable (a server that does not send this figure yet) shows a dash and says so. */
  state?: 'ready' | 'loading' | 'unavailable'
  /** Makes the whole card one button. */
  onSelect?: () => void
  /** Needed when the card opens something: the accessible name says where. */
  ariaLabel?: string
  /** Under the caption (a slim trust bar). */
  children?: React.ReactNode
  testId?: string
  className?: string
}

/** The grid the key figures sit in: two across on a phone, three on a tablet, six on a wide screen. */
export const KPI_GRID = 'grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6'

const DELTA_ICON = { up: ArrowUp, down: ArrowDown, flat: Minus } as const

/**
 * One key figure: a label, one big number, what it counts and, where there is something to compare it with, how it moved.
 * The figure is 28px, one step below the hero figure; nothing else on the card is bigger than 14px.
 */
export function KpiCard({ label, value, caption, delta, icon: Icon, state = 'ready', onSelect, ariaLabel, children, testId, className }: KpiCardProps) {
  const DeltaIcon = delta ? DELTA_ICON[delta.direction] : null

  const body = (
    <>
      {/* min-h-8 is two lines of the label: a label that wraps (Checked by someone else) must not push its figure below the figures beside it. */}
      <span className="flex min-h-8 items-start justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        {Icon && <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
      </span>

      {state === 'loading' ? (
        <span role="status" aria-label={`Loading ${label}`} className="flex flex-col gap-2">
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-3 w-24" />
        </span>
      ) : (
        <>
          <span className="text-[28px] font-medium leading-8 tabular-nums text-foreground">{state === 'unavailable' ? '—' : value}</span>
          <span className="text-xs text-muted-foreground">{state === 'unavailable' ? 'Not available on this server yet' : caption}</span>
          {state === 'ready' && delta && DeltaIcon && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <DeltaIcon aria-hidden="true" className="size-3 shrink-0" />
              <span>{delta.text}</span>
            </span>
          )}
          {state === 'ready' && children}
        </>
      )}
    </>
  )

  const inner = 'flex h-full w-full flex-col gap-1.5 rounded-[inherit] p-4 text-left'

  return (
    <Card data-testid={testId} className={cn('min-w-0', onSelect && 'transition-colors hover:bg-muted/50', className)}>
      {onSelect && state === 'ready' ? (
        <button
          type="button"
          onClick={onSelect}
          aria-label={ariaLabel}
          className={cn(inner, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
        >
          {body}
        </button>
      ) : (
        <div className={inner}>{body}</div>
      )}
    </Card>
  )
}
