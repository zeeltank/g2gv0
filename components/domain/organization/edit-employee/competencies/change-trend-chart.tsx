'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_TICK, ChartKey, ChartTable, ChartTooltip, type ChartSeries } from '@/components/shared/dashboard/chart-parts'
import { trendSummary, type changesByMonth } from './capability-figures'
import { useCalm, useFirstView } from './use-first-view'

/** Hues by what they mean on every chart of the dashboard kit: blue for the main thing, then teal and orange (red is left out because it reads as an alarm). */
const SERIES: ChartSeries[] = [
  { key: 'raised', label: 'Raised', color: 'var(--chart-blue)' },
  { key: 'first', label: 'First rating', color: 'var(--dash-teal)' },
  { key: 'lowered', label: 'Lowered', color: 'var(--dash-orange)' },
]

const HEIGHT = 208

/**
 * How capability changed over time: the rating changes on record, counted by the month they were made in and stacked by what they did (a level raised, a first rating, a level
 * lowered). It counts what the history says and nothing else; a month with no change is a month of zero, so the gaps in time show. The columns grow from the baseline the first
 * time the chart is on screen (not at all for a person who asked for less motion). The drawing is hidden from assistive technology; the same numbers are a real table for it and a
 * key for everyone else.
 */
export function ChangeTrendChart({ trend }: { trend: ReturnType<typeof changesByMonth> }) {
  const calm = useCalm()
  const { ref, seen } = useFirstView<HTMLDivElement>()
  const drawn = seen || calm
  const rows = trend.months.map((month) => ({ label: month.short, fullLabel: month.label, raised: month.raised, first: month.first, lowered: month.lowered }))

  return (
    <figure ref={ref} aria-label="Rating changes by month" className="m-0 flex flex-col gap-3">
      <p className="sr-only">{trendSummary(trend)}</p>

      <div aria-hidden="true" style={{ height: HEIGHT }}>
        {drawn && (
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: HEIGHT }}>
            <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap="30%" accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={12} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={AXIS_TICK} />
              <Tooltip cursor={{ fill: 'var(--muted)', fillOpacity: 0.6 }} content={<ChartTooltip series={SERIES} />} />
              {SERIES.map((series, index) => (
                <Bar
                  key={series.key}
                  dataKey={series.key}
                  name={series.label}
                  stackId="changes"
                  fill={series.color}
                  stroke="var(--card)"
                  strokeWidth={2}
                  radius={index === SERIES.length - 1 ? [4, 4, 0, 0] : 0}
                  maxBarSize={36}
                  isAnimationActive={!calm}
                  animationBegin={index * 150}
                  animationDuration={700}
                  animationEasing="ease-out"
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <ChartKey items={SERIES} />

      <ChartTable
        caption="Rating changes by month"
        categoryHeader="Month"
        columns={SERIES.map((series) => series.label)}
        rows={trend.months.map((month) => ({ label: month.label, cells: SERIES.map((series) => String(month[series.key as 'raised' | 'first' | 'lowered'])) }))}
      />

      {trend.older > 0 && <p className="text-xs text-muted-foreground">{trend.older} earlier {trend.older === 1 ? 'change is' : 'changes are'} not drawn. Each competency below lists its own history.</p>}
      {trend.undated > 0 && <p className="text-xs text-muted-foreground">{trend.undated} {trend.undated === 1 ? 'change has' : 'changes have'} no date and {trend.undated === 1 ? 'is' : 'are'} not on the chart.</p>}
    </figure>
  )
}
