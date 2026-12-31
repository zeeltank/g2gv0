'use client'

/**
 * THE PUBLIC "BOOK A CALL" PAGE (Outreach, 31 Dec 2026): `/book/<token>`, opened from the button of an Outreach e-mail by someone who has no account of ours.
 *
 * It is public: `/book` is a top-level segment that proxy.ts never guards, and components/portal/portal-boundary.tsx gives it the bare page (none of the employee app's providers,
 * the AI field assistant or analytics). next.config.mjs gives it the headers of every secret-link page. The token travels in the PATH of each call and nowhere else
 * (lib/booking-api.ts): no sign-in, no Authorization header, no cookie.
 *
 * What it shows, in order of arrival: the page is loading -> the picker (a day, then a time, then an optional note and "Book ...") -> the booked card ("Add to calendar", "Change or cancel").
 * A person who already has a call opens on the booked card. A link that does not work is one calm card.
 */

import * as React from 'react'
import { bookingApi } from '@/lib/booking-api'
import { BookedCard } from './booked-card'
import { BookingBand, PickerHeader } from './booking-header'
import { BookingPicker } from './booking-picker'
import { BookingLoading, ChangingNotice, LiveRegion, LinkInvalid, LoadFailed, NoFreeDays, Notice } from './booking-states'
import { useBookingFlow } from './use-booking-flow'
import { useLightTheme } from './use-light-theme'

export function BookingPage({ token }: { token: string }) {
  useLightTheme()
  const flow = useBookingFlow(token)
  const { state, day, slot } = flow
  const page = state.page

  let body: React.ReactNode

  if (state.phase === 'loading') {
    body = <BookingLoading />
  } else if (state.phase === 'invalid') {
    body = <LinkInvalid />
  } else if (state.phase === 'failed' || !page) {
    body = <LoadFailed message={state.failure ?? ''} onRetry={flow.reload} />
  } else if (page.booking && !state.changing) {
    body = (
      <BookedCard
        page={page}
        booking={page.booking}
        confirmation={state.confirmation}
        note={state.bookedNote}
        calendarHref={bookingApi.calendarUrl(token)}
        focusOnMount={state.justBooked}
        busy={state.working === 'cancelling'}
        problem={state.problem}
        onChange={flow.startChange}
        onCancel={flow.cancel}
      />
    )
  } else {
    body = (
      <div className="space-y-6">
        <PickerHeader page={page} />
        {page.booking ? <ChangingNotice label={page.booking.label} onKeep={flow.keepCall} /> : null}
        {state.notice ? <Notice text={state.notice.text} seq={state.notice.seq} /> : null}
        {page.days.length === 0 ? (
          <NoFreeDays />
        ) : (
          <BookingPicker
            page={page}
            date={state.date}
            day={day}
            slot={slot}
            note={state.note}
            busy={state.working === 'booking'}
            problem={state.problem}
            onPickDay={flow.pickDay}
            onPickTime={flow.pickTime}
            onNote={flow.setNote}
            onConfirm={flow.book}
          />
        )}
      </div>
    )
  }

  // the band shows whoever the server named, and only while the page is on show (a link that does not work says nothing about anybody)
  const organisation = state.phase === 'ready' && page ? page.organisation : null

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <BookingBand organisation={organisation} loading={state.phase === 'loading'} />
      <main className="mx-auto w-full max-w-[35rem] flex-1 px-4 pb-12 pt-6 sm:pt-8">
        <LiveRegion text={state.announcement} />
        {body}
        {organisation ? <p className="mt-8 text-xs text-muted-foreground">This page is for you only. Please do not share its address.</p> : null}
      </main>
    </div>
  )
}
