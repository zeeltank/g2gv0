'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import type { BookingDay } from '@/lib/booking-api'
import { dayChip } from '@/lib/booking-model'
import { cn } from '@/lib/utils'

/** A person who asked their phone for less motion is not scrolled smoothly. */
function scrollBehaviour(): ScrollBehavior {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  } catch {
    return 'auto'
  }
}

/**
 * The days that have a free time. On a phone: one row that scrolls sideways and snaps, so the next chip is always half in view and says "more this way".
 * On a laptop: a grid of six, so all of them are in sight and nobody needs a mouse wheel for a sideways strip.
 * Plain buttons: Tab to a day, Enter or Space to open it. The open day is filled in the G2G blue AND carries a check, not colour alone.
 */
export function DayStrip({ days, selected, onSelect, labelledBy }: { days: BookingDay[]; selected: string | null; onSelect: (date: string) => void; labelledBy: string }) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-6 sm:snap-none sm:overflow-visible sm:px-0 sm:pb-0"
    >
      {days.map((day) => {
        const chip = dayChip(day)
        const on = day.date === selected

        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={on}
            aria-label={chip.spoken}
            onClick={(event) => {
              onSelect(day.date)
              event.currentTarget.scrollIntoView({ behavior: scrollBehaviour(), block: 'nearest', inline: 'nearest' })
            }}
            className={cn(
              'relative flex min-h-[4.75rem] w-[4.75rem] shrink-0 snap-start touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-2 text-center transition-colors sm:w-auto',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
              on
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-card text-foreground hover:border-primary hover:bg-accent',
            )}
          >
            {on ? <Check className="absolute right-1 top-1 size-3.5" aria-hidden="true" /> : null}
            <span className={cn('text-xs', !on && 'text-muted-foreground')}>{chip.weekday}</span>
            <span className="text-[0.9375rem] font-semibold leading-tight tabular-nums">{chip.date}</span>
            <span className={cn('text-xs', !on && 'text-muted-foreground')}>{chip.count}</span>
          </button>
        )
      })}
    </div>
  )
}
