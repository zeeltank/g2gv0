'use client'

import * as React from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cn } from '@/lib/utils'
import {
  AXIS_TICK, ChartKey, ChartTable, ChartTooltip, StripePattern, nf, seriesFill, usePatternPrefix, type ChartSeries,
} from './chart-parts'

export interface ColumnDatum {
  /** Short, for the axis ("Jul"). */
  label: string
  /** Long, for the hover card and the table ("July 2026"). */
  fullLabel?: string
  /** One number per series key. A missing key is 0. */
  values: Record<string, number>
}

export interface ColumnChartProps {
  data: ColumnDatum[]
  series: ChartSeries[]
  /** Stack the series on one column (parts of one total) or put them side by side. Stacked by default. */
  stacked?: boolean
  /** Names the chart and its table for a screen reader. */
  ariaLabel: string
  /** First column of the hidden table ("Month"). */
  categoryHeader: string
  height?: number
  className?: string
}

/**
 * Columns over categories (months, levels). One series is one hue; a second series of the same thing is the same hue striped. Thin rounded columns, hairline grid, no animation, no
 * labels on every bar: the hover card and the table carry the exact numbers, and the key under the chart names each series.
 */
export function ColumnChart({ data, series, stacked = true, ariaLabel, categoryHeader, height = 224, className }: ColumnChartProps) {
  const prefix = usePatternPrefix()
  const rows = data.map((d) => ({ label: d.label, fullLabel: d.fullLabel ?? d.label, ...d.values }))
  const last = series.length - 1

  return (
    <figure aria-label={ariaLabel} className={cn('m-0 flex flex-col gap-3', className)}>
      <div aria-hidden="true" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height }}>
          <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap="30%" accessibilityLayer={false}>
            <defs>
              {series.filter((s) => s.texture === 'striped').map((s) => <StripePattern key={s.key} id={`${prefix}-${s.key}`} color={s.color} />)}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={AXIS_TICK} interval={0} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={AXIS_TICK} />
            <Tooltip cursor={{ fill: 'var(--muted)', fillOpacity: 0.6 }} content={<ChartTooltip series={series} />} />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={stacked ? 'stack' : undefined}
                fill={seriesFill(s, `${prefix}-${s.key}`)}
                fillOpacity={s.opacity ?? 1}
                stroke={stacked ? 'var(--card)' : undefined}
                strokeWidth={stacked ? 2 : 0}
                radius={!stacked || i === last ? [4, 4, 0, 0] : 0}
                maxBarSize={36}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {series.length > 1 && <ChartKey items={series} />}

      <ChartTable
        caption={ariaLabel}
        categoryHeader={categoryHeader}
        columns={series.map((s) => s.label)}
        rows={data.map((d) => ({ label: d.fullLabel ?? d.label, cells: series.map((s) => nf(d.values[s.key] ?? 0)) }))}
      />
    </figure>
  )
}
