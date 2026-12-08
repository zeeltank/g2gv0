'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Meter } from './meter'
import { RowShell } from './row-shell'

export interface RankedRow {
  key: string
  label: string
  /** The number the bar is drawn from. */
  value: number
  /** The same number as words the person reads ("24 below"). */
  valueLabel: string
  /** One quiet line under the bar. */
  detail?: string
  onSelect?: () => void
  /** Set (true or false) when the row is a filter that can be switched on and off. */
  selected?: boolean
  ariaLabel?: string
}

export interface RankedBarsProps {
  rows: RankedRow[]
  /** What a full bar means. Defaults to the biggest value, so the longest bar always fills the row. */
  max?: number
  ariaLabel: string
  className?: string
}

/** A ranked list with a thin bar under each name: the standard way to show "who is short on what, biggest first". */
export function RankedBars({ rows, max, ariaLabel, className }: RankedBarsProps) {
  const top = max ?? rows.reduce((m, r) => Math.max(m, r.value), 0)

  return (
    <ul aria-label={ariaLabel} className={cn('-mx-3 flex flex-col', className)}>
      {rows.map((row) => (
        <li key={row.key} data-row={row.key}>
          <RowShell onSelect={row.onSelect} ariaLabel={row.ariaLabel} selected={row.selected} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words text-sm text-foreground">{row.label}</span>
              <span className="shrink-0 text-sm tabular-nums text-foreground">{row.valueLabel}</span>
            </span>
            <Meter percent={top > 0 ? (row.value / top) * 100 : 0} />
            {row.detail && <span className="text-xs text-muted-foreground">{row.detail}</span>}
          </RowShell>
        </li>
      ))}
    </ul>
  )
}
