'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import type { BookingDay } from '@/lib/booking-api'
import { dayWords, groupSlots } from '@/lib/booking-model'
import { cn } from '@/lib/utils'

/**
 * The free times of the open day, 15 minutes apart. Three to a row on a phone, five on a laptop, every one of them 44 px tall.
 * A long day is split into morning, afternoon and evening so the eye has somewhere to rest; a short one is not.
 * The heading can take focus (tabIndex -1): after the days are fetched again it is where the person is brought back to.
 */
export const TimeGrid = React.forwardRef<HTMLHeadingElement, { day: BookingDay; selected: string | null; onSelect: (start: string) => void; headingId: string }>(
  function TimeGrid({ day, selected, onSelect, headingId }, headingRef) {
    const groups = groupSlots(day.slots)

    return (
      <section aria-labelledby={headingId} className="space-y-3">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="rounded-sm text-base font-semibold text-brand-navy outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Times on {dayWords(day)}
        </h2>

        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.part} role={group.title ? 'group' : undefined} aria-label={group.title || undefined} className="space-y-2">
              {group.title ? <p className="text-sm text-muted-foreground">{group.title}</p> : null}
              <div className="grid grid-cols-3 gap-2 min-[480px]:grid-cols-4 sm:grid-cols-5">
                {group.slots.map((slot) => {
                  const on = slot.start === selected

                  return (
                    <button
                      key={slot.start}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onSelect(slot.start)}
                      className={cn(
                        'relative inline-flex h-11 touch-manipulation items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                        on
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input bg-card text-foreground hover:border-primary hover:bg-accent',
                      )}
                    >
                      {on ? <Check className="absolute left-2 size-3.5" aria-hidden="true" /> : null}
                      {slot.label}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    )
  },
)
