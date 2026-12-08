import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * The pieces every dashboard chart is made of, so a donut and a column chart look and read alike.
 *
 * THE RULES THESE ENFORCE (they come from the dataviz checks, and each chart in the kit relies on them)
 *  - The graphic is for the eye only: it is hidden from assistive technology, and the same numbers are always there twice more as a real table (screen readers) and as a legend with the
 *    numbers in it (everyone). A chart is never the only carrier of a figure.
 *  - Colour never carries a difference alone: a second series that must be told apart from the first is drawn striped, not just in another shade.
 *  - Colours come from the token palette only (`lib/chart-colors.ts`); nothing here invents a hex.
 *  - Marks are thin, data ends are rounded, grid lines are hairlines, nothing animates.
 */

export type ChartTexture = 'solid' | 'striped'

export interface ChartSeries {
  key: string
  label: string
  /** A CSS colour, normally a `var(--chart-*)` token. */
  color: string
  /** Solid by default; striped is for the second of two shades of the same hue (a self-rating next to a checked one). */
  texture?: ChartTexture
  /** 0 to 1, for a neutral part (not rated yet) that should sit back. */
  opacity?: number
}

export const nf = (n: number) => n.toLocaleString()

/** The axis text style, one for every chart. */
export const AXIS_TICK = { fontSize: 12, fill: 'var(--muted-foreground)' } as const

/** A small square showing a series' colour and texture. Decorative: the label beside it carries the meaning. */
export function Swatch({ color, texture = 'solid', opacity = 1, className }: { color: string; texture?: ChartTexture; opacity?: number; className?: string }) {
  const style: React.CSSProperties = texture === 'striped'
    ? {
        backgroundColor: `color-mix(in srgb, ${color} 20%, transparent)`,
        backgroundImage: `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 5px)`,
        opacity,
      }
    : { backgroundColor: color, opacity }
  return <span aria-hidden="true" className={cn('inline-block size-3 shrink-0 rounded-sm', className)} style={style} />
}

/** The stripe pattern for an SVG fill. Put it in the chart's own <defs>, with an id that is unique on the page. */
export function StripePattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill={color} fillOpacity="0.2" />
      <rect width="2" height="6" fill={color} />
    </pattern>
  )
}

/** What an SVG mark of this series is filled with. */
export function seriesFill(series: ChartSeries, patternId: string): string {
  return series.texture === 'striped' ? `url(#${patternId})` : series.color
}

/** A pattern id that is safe to put inside url(#...) (React's useId contains colons). */
export function usePatternPrefix(): string {
  return `p${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`
}

/** The legend a person reads: a swatch, the name, and (when given) the number and its share. */
export function ChartLegend({
  items, className,
}: {
  items: Array<{ key: string; label: string; color: string; texture?: ChartTexture; opacity?: number; value?: string; share?: string }>
  className?: string
}) {
  return (
    <ul className={cn('flex flex-col gap-1.5 text-sm', className)}>
      {items.map((item) => (
        <li key={item.key} className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-foreground">
            <Swatch color={item.color} texture={item.texture} opacity={item.opacity} />
            <span className="min-w-0">{item.label}</span>
          </span>
          {item.value !== undefined && (
            <span className="shrink-0 tabular-nums text-foreground">
              {item.value}
              {item.share && <span className="text-muted-foreground"> · {item.share}</span>}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The same legend laid out in one wrapping row, for charts whose numbers are on the chart itself. */
export function ChartKey({ items }: { items: ChartSeries[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <Swatch color={item.color} texture={item.texture} opacity={item.opacity} />
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * The chart as a real table, for screen readers (visually hidden).
 *
 * The visually-hidden class goes on a wrapping <div>, not on the <table>: a table ignores a 1px width and sizes itself to its content, so a hidden table on its own pushed the whole page
 * sideways (found in the real browser, 8 Dec 2026). A div with `overflow: hidden` and a 1px box clips it properly.
 */
export function ChartTable({
  caption, categoryHeader, columns, rows,
}: {
  caption: string
  categoryHeader: string
  columns: string[]
  rows: Array<{ label: string; cells: string[] }>
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{categoryHeader}</th>
            {columns.map((c) => <th key={c} scope="col">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, i) => <td key={`${row.label}-${columns[i]}`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface TooltipPayload {
  payload?: Record<string, unknown>
}

/** The hover card, in the page's own tokens. Recharts hands it the hovered row; it lists every series with its colour and number. */
export function ChartTooltip({
  active, payload, series, title,
}: {
  active?: boolean
  payload?: TooltipPayload[]
  series: ChartSeries[]
  /** Which field of the row names it. */
  title?: string
}) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  const heading = String(row[title ?? 'fullLabel'] ?? row.label ?? '')

  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-card">
      <p className="mb-1 font-medium text-foreground">{heading}</p>
      <ul className="flex flex-col gap-1">
        {series.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Swatch color={s.color} texture={s.texture} opacity={s.opacity} />
              {s.label}
            </span>
            <span className="tabular-nums text-foreground">{nf(Number(row[s.key] ?? 0))}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
