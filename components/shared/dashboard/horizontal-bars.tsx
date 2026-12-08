'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

export interface BarRow {
  key: string
  label: string
  /** The number the bar is drawn from. */
  value: number
  /** The same number as words the person reads ("24 below", "62%"). */
  valueLabel: string
  /** One quiet line under the name. */
  detail?: string
  onSelect?: () => void
  /** Set (true or false) when the bar is a filter that can be switched on and off. */
  selected?: boolean
  ariaLabel?: string
}

export interface HorizontalBarsProps {
  rows: BarRow[]
  /** What a full bar means. Defaults to the biggest value, so the longest bar always fills its track. */
  max?: number
  /** Percent positions for the vertical grid lines and the scale under the bars ([0, 50, 100]). Leave out for a plain ranked chart. */
  ticks?: number[]
  /** How a tick is written ("50%"). */
  formatTick?: (percent: number) => string
  ariaLabel: string
  className?: string
}

/*
 * From `sm` up the label column, the value column and the gap between them are fixed widths, so the grid lines (drawn once, behind every row) line up with every bar: `left` is label
 * width (11rem) + gap (0.75rem); `right` is value width (4rem) + gap. On a phone there is no room for a label column AND a bar, so the name sits on its own line above the bar, the
 * bar takes the rest of the line, and the grid lines and scale (which need the fixed columns) are left out.
 */
const LABEL_W = 'w-full sm:w-44'
const VALUE_W = 'w-16'
const TRACK_LEFT = 'sm:left-[11.75rem]'
const TRACK_RIGHT = 'right-[4.75rem]'

/**
 * A horizontal bar chart made of real rows: a name, a bar on a faint track with grid lines behind it, and the number. Built from HTML rather than a drawing so that every row can be a
 * real button (a chosen Center, a gap that opens its course), wraps long names instead of cutting them, and needs no hidden table: the rows ARE the text a screen reader reads.
 */
export function HorizontalBars({ rows, max, ticks, formatTick = (p) => `${p}`, ariaLabel, className }: HorizontalBarsProps) {
  const top = max ?? rows.reduce((m, r) => Math.max(m, r.value), 0)
  const anySelected = rows.some((r) => r.selected === true)

  return (
    <div className={cn('relative flex flex-col', className)}>
      {ticks && (
        <div aria-hidden="true" className={cn('pointer-events-none absolute inset-y-0 hidden sm:block', TRACK_LEFT, TRACK_RIGHT)}>
          {ticks.map((t) => (
            <span key={t} className="absolute inset-y-0 w-px bg-border" style={{ left: `${t}%` }} />
          ))}
        </div>
      )}

      <ul aria-label={ariaLabel} className="relative flex flex-col">
        {rows.map((row) => {
          const percent = top > 0 ? Math.min(100, (row.value / top) * 100) : 0
          const width = percent > 0 ? Math.max(percent, 2) : 0
          const dim = anySelected && row.selected === false
          const content = (
            <>
              <span className={cn('flex shrink-0 flex-col gap-0.5', LABEL_W)}>
                <span className="break-words text-sm text-foreground">{row.label}</span>
                {row.detail && <span className="text-xs text-muted-foreground">{row.detail}</span>}
              </span>
              <span aria-hidden="true" className="relative h-3 min-w-24 flex-1 overflow-hidden rounded-sm bg-muted/60">
                <span className={cn('block h-full rounded-r-sm bg-primary transition-colors', dim && 'bg-primary/35')} style={{ width: `${width}%` }} />
              </span>
              <span className={cn('shrink-0 text-right text-sm tabular-nums text-foreground', VALUE_W)}>{row.valueLabel}</span>
            </>
          )
          const base = '-mx-2 flex w-[calc(100%+1rem)] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md px-2 py-2 text-left sm:flex-nowrap'

          return (
            <li key={row.key} data-row={row.key}>
              {row.onSelect ? (
                <button
                  type="button"
                  onClick={row.onSelect}
                  aria-label={row.ariaLabel}
                  aria-pressed={row.selected}
                  className={cn(base, 'transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', row.selected && 'bg-muted')}
                >
                  {content}
                </button>
              ) : (
                <div className={base}>{content}</div>
              )}
            </li>
          )
        })}
      </ul>

      {ticks && (
        <div aria-hidden="true" className="relative hidden h-5 sm:block">
          <div className={cn('absolute inset-y-0', TRACK_LEFT, TRACK_RIGHT)}>
            {ticks.map((t) => (
              <span
                key={t}
                className={cn('absolute top-1 text-xs tabular-nums text-muted-foreground', t === 0 ? '' : t === 100 ? '-translate-x-full' : '-translate-x-1/2')}
                style={{ left: `${t}%` }}
              >
                {formatTick(t)}
              </span>
            ))}
          </div>
        </div>
      )}

    </div>
  )
}
