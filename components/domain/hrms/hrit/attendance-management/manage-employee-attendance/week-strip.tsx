'use client'

import { Moon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { shiftPaint, stripCells, summariseWeek } from '@/lib/hrms/shift-schedule'
import type { ShiftDay } from '@/services/organization/shifts'

/**
 * A person's or a shift's week in seven small columns.
 *
 * Each worked day is a bar in the shift's own colour, as tall as the day is long against the longest
 * day of the week. That is the whole point of drawing it this way: a half-day Saturday is visibly
 * shorter than Monday without anybody reading a time, and a person who has the usual shift but a
 * different Friday shows it at a glance. A day that is off is an empty column.
 *
 * The colour is DATA (a shift is given one), so it arrives as an inline CSS value; everything else is
 * a token. A bar that ends the next morning carries a small moon. Nothing moves.
 */

const SIZE = {
  sm: { bar: 'h-4 w-2.5', gap: 'gap-0.5' },
  md: { bar: 'h-6 w-3.5', gap: 'gap-[3px]' },
} as const

export function WeekStrip({
  week,
  color,
  size = 'md',
  labels = true,
  muted = false,
  className,
}: {
  week: ReadonlyArray<ShiftDay> | null | undefined
  /** The shift's colour: a hex value or a CSS variable. Falls back to a neutral. */
  color?: string | null
  size?: keyof typeof SIZE
  /** The weekday letters under the bars. */
  labels?: boolean
  /** Draw it as a ghost: a week that is not in force (a shift's pattern next to hours somebody keeps). */
  muted?: boolean
  className?: string
}) {
  const cells = stripCells(week ?? [])
  const paint = shiftPaint(color)
  const dims = SIZE[size]

  return (
    <div
      role="img"
      aria-label={summariseWeek(week ?? [])}
      className={cn('inline-flex items-end', dims.gap, muted && 'opacity-60', className)}
    >
      {cells.map((cell) => (
        <div key={cell.weekday} title={cell.label} className="flex flex-col items-center gap-1">
          <div className={cn('relative flex items-end overflow-hidden rounded-sm bg-muted', dims.bar)}>
            {cell.working && (
              <div
                className="flex w-full items-start justify-center rounded-sm"
                style={{ height: `${Math.round(cell.ratio * 100)}%`, backgroundColor: paint }}
              >
                {cell.overnight && size === 'md' && (
                  <Moon className="mt-0.5 size-2 text-background" aria-hidden="true" />
                )}
              </div>
            )}
          </div>
          {labels && (
            <span
              className={cn(
                'text-[11px] leading-none tabular-nums',
                cell.working ? 'text-muted-foreground' : 'text-muted-foreground/50',
              )}
              aria-hidden="true"
            >
              {cell.letter}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
