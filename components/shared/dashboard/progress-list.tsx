'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Meter } from './meter'
import { RowShell } from './row-shell'

export interface ProgressRow {
  key: string
  label: string
  /** 0-100. null means there is nothing to measure yet; that is NOT 0%, and the row says so. */
  percent: number | null
  /** "12 of 30". */
  detail?: string
  onSelect?: () => void
  ariaLabel?: string
}

export interface ProgressListProps {
  rows: ProgressRow[]
  ariaLabel: string
  className?: string
}

/** Several "how far along" figures, each a label, a percentage and a thin bar. A row with nothing to measure says "No data yet" instead of drawing an empty bar. */
export function ProgressList({ rows, ariaLabel, className }: ProgressListProps) {
  return (
    <ul aria-label={ariaLabel} className={cn('-mx-3 flex flex-col', className)}>
      {rows.map((row) => {
        const measured = row.percent !== null
        return (
          <li key={row.key} data-row={row.key}>
            <RowShell onSelect={row.onSelect} ariaLabel={row.ariaLabel} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words text-sm text-foreground">{row.label}</span>
                <span className={cn('shrink-0 text-sm tabular-nums', measured ? 'text-foreground' : 'text-muted-foreground')}>
                  {measured ? `${row.percent}%` : 'No data yet'}
                </span>
              </span>
              <Meter percent={measured ? (row.percent as number) : 0} />
              {measured && row.detail && <span className="text-xs text-muted-foreground">{row.detail}</span>}
            </RowShell>
          </li>
        )
      })}
    </ul>
  )
}
