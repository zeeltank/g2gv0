'use client'

import * as React from 'react'
import { Cell, Pie, PieChart, Tooltip } from 'recharts'
import { cn } from '@/lib/utils'
import { sharePercent } from './trust-bar'
import {
  ChartLegend, ChartTable, StripePattern, nf, seriesFill, usePatternPrefix, type ChartSeries,
} from './chart-parts'

export interface DonutSlice extends ChartSeries {
  value: number
}

export interface DonutChartProps {
  slices: DonutSlice[]
  /** The figure in the hole ("25%") and what it is ("of requirements met"). */
  centerValue: string
  centerLabel: string
  /** Names the chart and its table for a screen reader. */
  ariaLabel: string
  /** First column of the hidden table. */
  categoryHeader?: string
  /** Sentences under the legend, one per line. */
  notes?: string[]
  /** Diameter in px. */
  size?: number
  className?: string
}

/**
 * A part-to-whole chart: a ring, the one figure in its hole, and a legend that names, counts and gives the share of every part.
 *
 * The ring is a drawing and nothing else (hidden from assistive technology); the legend carries every number, so no part is ever read from its colour alone. A part with no members
 * is left out of the ring but kept in the legend, so "0 not rated" can still be read. 2px gaps of the card colour separate the parts.
 */
export function DonutChart({ slices, centerValue, centerLabel, ariaLabel, categoryHeader = 'Part', notes, size = 168, className }: DonutChartProps) {
  const prefix = usePatternPrefix()
  const total = slices.reduce((sum, s) => sum + s.value, 0)
  const drawn = slices.filter((s) => s.value > 0)

  return (
    <figure aria-label={ariaLabel} className={cn('m-0 flex flex-wrap items-center gap-x-8 gap-y-4', className)}>
      <div aria-hidden="true" className="relative shrink-0" style={{ width: size, height: size }}>
        <PieChart width={size} height={size} accessibilityLayer={false}>
          <defs>
            {drawn.filter((s) => s.texture === 'striped').map((s) => <StripePattern key={s.key} id={`${prefix}-${s.key}`} color={s.color} />)}
          </defs>
          <Pie
            data={drawn}
            dataKey="value"
            nameKey="label"
            innerRadius="70%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            paddingAngle={drawn.length > 1 ? 2 : 0}
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={false}
            rootTabIndex={-1}
          >
            {drawn.map((s) => <Cell key={s.key} fill={seriesFill(s, `${prefix}-${s.key}`)} fillOpacity={s.opacity ?? 1} />)}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              const slice = payload?.[0]?.payload as DonutSlice | undefined
              if (!active || !slice) return null
              return (
                <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-card">
                  <span className="font-medium text-foreground">{slice.label}</span>
                  <span className="text-muted-foreground"> · {nf(slice.value)} ({sharePercent(slice.value, total)}%)</span>
                </div>
              )
            }}
          />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[28px] font-medium leading-8 tabular-nums text-foreground">{centerValue}</span>
          <span className="max-w-[7rem] text-xs text-muted-foreground">{centerLabel}</span>
        </div>
      </div>

      <div className="flex min-w-[12rem] flex-1 flex-col gap-3">
        <ChartLegend
          items={slices.map((s) => ({
            key: s.key,
            label: s.label,
            color: s.color,
            texture: s.texture,
            opacity: s.opacity,
            value: nf(s.value),
            share: total > 0 ? `${sharePercent(s.value, total)}%` : undefined,
          }))}
        />
        {notes && notes.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        )}
      </div>

      <ChartTable
        caption={ariaLabel}
        categoryHeader={categoryHeader}
        columns={['Count', 'Share']}
        rows={slices.map((s) => ({ label: s.label, cells: [nf(s.value), total > 0 ? `${sharePercent(s.value, total)}%` : '0%'] }))}
      />
    </figure>
  )
}
