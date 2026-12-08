import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * How much of a figure can be trusted, as a stacked bar.
 *
 * Shade AND texture carry the difference, never colour alone: "checked" is solid, "self" is striped, anything else is plain grey. Every segment is also named,
 * counted and given a percentage in the legend, so the bar can be read without seeing it. The bar is one hue (primary) on purpose: it measures one thing, trust, and the
 * status colours stay reserved for status.
 */
export type TrustFill = 'solid' | 'striped' | 'plain'

export interface TrustSegment {
  key: string
  label: string
  value: number
  fill: TrustFill
}

export interface TrustBarProps {
  segments: TrustSegment[]
  /** What the whole bar is 100% of. Segments that add up to less leave the rest empty. */
  total: number
  /** What a screen reader hears for the bar as a whole. */
  ariaLabel: string
  /** A slim bar with no legend, for inside a small card. The label still says everything the legend would. */
  compact?: boolean
  className?: string
}

const FILL: Record<TrustFill, string> = {
  solid: 'bg-primary',
  striped: 'bg-primary/20 bg-[repeating-linear-gradient(135deg,var(--primary)_0_3px,transparent_3px_7px)]',
  plain: 'bg-muted-foreground/40',
}

const nf = (n: number) => n.toLocaleString()

/** A share as a whole percent. Never rounds a part up to 100 when it is not all of it, and never shows 0 for something that exists. */
export function sharePercent(value: number, total: number): number {
  if (!(total > 0) || !(value > 0)) return 0
  if (value >= total) return 100
  return Math.min(99, Math.max(1, Math.round((value / total) * 100)))
}

export function TrustBar({ segments, total, ariaLabel, compact = false, className }: TrustBarProps) {
  return (
    <div className={cn('flex flex-col gap-3', compact && 'gap-0', className)}>
      <div role="img" aria-label={ariaLabel} className={cn('flex overflow-hidden rounded-full bg-muted', compact ? 'h-1.5' : 'h-3')}>
        {total > 0 &&
          segments.map((s) => (
            <div key={s.key} className={FILL[s.fill]} style={{ width: `${total > 0 ? Math.min(100, (s.value / total) * 100) : 0}%` }} />
          ))}
      </div>
      {!compact && <ul className="flex flex-col gap-1.5 text-sm">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-foreground">
              <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-sm', FILL[s.fill])} />
              <span className="min-w-0">{s.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-foreground">
              {nf(s.value)}
              {total > 0 && <span className="text-muted-foreground"> · {sharePercent(s.value, total)}%</span>}
            </span>
          </li>
        ))}
      </ul>}
    </div>
  )
}
