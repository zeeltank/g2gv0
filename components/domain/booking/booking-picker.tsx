'use client'

import * as React from 'react'
import type { BookingDay, BookingPageData, BookingSlot } from '@/lib/booking-api'
import { bookButtonLabel } from '@/lib/booking-model'
import { DayStrip } from './day-strip'
import { NoteField, ConfirmBar } from './note-and-confirm'
import { TimeGrid } from './time-grid'

/**
 * Day, then time, then (once a time is chosen) a note and the Book button. One card; on a phone it runs edge to edge.
 * `overflow-clip` rounds the foot of the card around the Book bar WITHOUT making the card a scroll container, so the bar can still pin itself to the bottom of the screen.
 */
export function BookingPicker({
  page,
  date,
  day,
  slot,
  note,
  busy,
  problem,
  onPickDay,
  onPickTime,
  onNote,
  onConfirm,
}: {
  page: BookingPageData
  date: string | null
  day: BookingDay | null
  slot: BookingSlot | null
  note: string
  busy: boolean
  problem: string | null
  onPickDay: (date: string) => void
  onPickTime: (start: string) => void
  onNote: (value: string) => void
  onConfirm: () => void
}) {
  const dayHeading = React.useId()
  const timeHeading = React.useId()

  return (
    <section aria-label="Choose a day and a time" className="-mx-4 overflow-clip border-y border-border bg-card sm:mx-0 sm:rounded-xl sm:border">
      <div className="space-y-6 p-4 sm:p-6">
        <div className="space-y-3">
          <h2 id={dayHeading} className="text-base font-semibold text-brand-navy">
            Choose a day
          </h2>
          <DayStrip days={page.days} selected={date} onSelect={onPickDay} labelledBy={dayHeading} />
        </div>

        {day ? <TimeGrid day={day} selected={slot?.start ?? null} onSelect={onPickTime} headingId={timeHeading} /> : null}

        {slot ? (
          <div className="border-t border-border pt-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
            <NoteField value={note} onChange={onNote} />
          </div>
        ) : null}
      </div>

      {day && slot ? <ConfirmBar label={bookButtonLabel(day, slot)} busy={busy} problem={problem} onConfirm={onConfirm} /> : null}
    </section>
  )
}
