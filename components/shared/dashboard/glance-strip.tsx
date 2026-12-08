'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

export interface GlanceItem {
  key: string
  /** The count, formatted ("412"). */
  value: string
  /** What it counts, in lower case ("competencies"). */
  label: string
  onSelect: () => void
}

export interface GlanceStripProps {
  items: GlanceItem[]
  ariaLabel: string
  className?: string
}

/**
 * Definitions, not performance: how many competencies, frameworks, roles and so on exist. Quiet on purpose, one wrapping line of links at the foot of the page,
 * so six counters never compete with the figure that matters.
 */
export function GlanceStrip({ items, ariaLabel, className }: GlanceStripProps) {
  if (items.length === 0) return null

  return (
    <nav aria-label={ariaLabel} className={className}>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={item.onSelect}
              className={cn(
                'inline-flex min-h-6 items-baseline gap-1.5 rounded-sm text-sm transition-colors',
                'hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              <span className="tabular-nums text-foreground">{item.value}</span>
              {/* a real space between the two, so the button's name reads "30 competencies", not "30competencies" (the visual gap alone is not text) */}
              {' '}
              <span className="text-muted-foreground">{item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
