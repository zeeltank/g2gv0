'use client'

/**
 * The state of the public "Book a call" page, as ONE reducer (so every move of the page is a named, testable step) and the handful of calls that feed it.
 *
 * What the page does with the server's answers:
 *   - the page loads: the first free day is open and nothing is chosen yet (a call the person already has opens the page on the booked card instead);
 *   - a time is chosen: the note box and the Book button appear;
 *   - "That time was just taken" / "not on offer": the days are fetched again IN THE BACKGROUND, the person's note is kept, the chosen time is dropped, a calm sentence says so;
 *   - the link does not work (any 404): one card, nothing else;
 *   - a limit, no connection or a fault while booking: the sentence is shown by the Book button and nothing the person typed is lost.
 */

import * as React from 'react'
import {
  BOOKING_FAULT_SENTENCE,
  BookingError,
  bookingApi,
  type BookingConfirmation,
  type BookingPageData,
  type BookingRecord,
} from '@/lib/booking-api'
import { chosenLabel, dayWords, findDay, findSlot, settleDate, timesWord } from '@/lib/booking-model'

/** What the page says after a call is cancelled. */
export const CANCELLED_SENTENCE = 'Your call is cancelled. You can pick another time whenever you like.'

/** What the page says when the call was already gone (cancelled from another tab, or from the e-mail). */
export const ALREADY_CANCELLED_SENTENCE = 'That call was already cancelled. You can pick another time whenever you like.'

export type Working = 'booking' | 'cancelling' | 'refreshing' | null

export interface BookingState {
  phase: 'loading' | 'invalid' | 'failed' | 'ready'
  /** The sentence of a page that could not be loaded. */
  failure: string | null
  page: BookingPageData | null
  /** The open day (`2027-01-04`). */
  date: string | null
  /** The chosen time (a slot's `start`). */
  start: string | null
  note: string
  working: Working
  /** What went wrong with the last Book or Cancel press (not a taken time: that is a notice). */
  problem: string | null
  /** A calm sentence above the picker; `seq` makes the same sentence say itself again. */
  notice: { text: string; seq: number } | null
  /** The person has a call and pressed "Pick a different time". */
  changing: boolean
  confirmation: BookingConfirmation | null
  /** For the screen-reader region. */
  announcement: string
  /** The call was booked a moment ago, in this visit: the booked card takes focus. */
  justBooked: boolean
  /** The note the person typed for the call they just booked. */
  bookedNote: string | null
}

export const initialBookingState: BookingState = {
  phase: 'loading',
  failure: null,
  page: null,
  date: null,
  start: null,
  note: '',
  working: null,
  problem: null,
  notice: null,
  changing: false,
  confirmation: null,
  announcement: '',
  justBooked: false,
  bookedNote: null,
}

export type BookingAction =
  | { type: 'loading' }
  | { type: 'loaded'; page: BookingPageData; keepPosition: boolean; notice?: string | null }
  | { type: 'failed'; kind: BookingError['kind'] | 'fault'; message: string }
  | { type: 'pick-day'; date: string }
  | { type: 'pick-time'; start: string }
  | { type: 'note'; value: string }
  | { type: 'working'; what: Exclude<Working, null> }
  | { type: 'booked'; booking: BookingRecord; confirmation: BookingConfirmation }
  | { type: 'change'; on: boolean }

export function bookingReducer(state: BookingState, action: BookingAction): BookingState {
  switch (action.type) {
    case 'loading':
      return { ...initialBookingState, note: state.note }

    case 'loaded': {
      const date = settleDate(action.page.days, action.keepPosition ? state.date : null)
      const has = action.page.booking !== null

      return {
        ...state,
        phase: 'ready',
        failure: null,
        page: action.page,
        date,
        start: null,
        working: null,
        problem: null,
        notice: action.notice ? { text: action.notice, seq: (state.notice?.seq ?? 0) + 1 } : null,
        changing: has ? state.changing : false,
        confirmation: has ? state.confirmation : null,
        bookedNote: has ? state.bookedNote : null,
        justBooked: false,
        // a notice speaks for itself (it takes focus), so the live region is left quiet
        announcement: '',
      }
    }

    case 'failed': {
      if (action.kind === 'invalid') return { ...state, phase: 'invalid', working: null, problem: null, notice: null }
      // a page that is already on the screen keeps its picker: the sentence sits by the button
      if (state.phase === 'ready') return { ...state, working: null, problem: action.message, announcement: action.message }

      return { ...state, phase: 'failed', failure: action.message, working: null }
    }

    case 'pick-day': {
      const day = findDay(state.page?.days ?? [], action.date)
      if (!day) return state

      return { ...state, date: day.date, start: null, problem: null, announcement: `${dayWords(day)}: ${timesWord(day.slots.length)} free.` }
    }

    case 'pick-time': {
      const day = findDay(state.page?.days ?? [], state.date)
      const slot = findSlot(day, action.start)
      if (!day || !slot) return state

      return { ...state, start: slot.start, problem: null, announcement: `${chosenLabel(day, slot)} chosen. Add a note if you like, then book it.` }
    }

    case 'note':
      return { ...state, note: action.value }

    case 'working':
      return { ...state, working: action.what, problem: null }

    case 'booked': {
      if (!state.page) return state

      return {
        ...state,
        page: { ...state.page, booking: action.booking },
        start: null,
        working: null,
        problem: null,
        notice: null,
        changing: false,
        confirmation: action.confirmation,
        justBooked: true,
        bookedNote: state.note.trim() === '' ? null : state.note.trim(),
        announcement: `Your call is booked: ${action.booking.label}.`,
      }
    }

    case 'change':
      return { ...state, changing: action.on, problem: null, justBooked: false, announcement: action.on ? 'Choose a new time.' : 'Your call is kept.' }
  }
}

/** What a failure of a call means for the reducer. */
const failure = (error: unknown): BookingAction =>
  error instanceof BookingError
    ? { type: 'failed', kind: error.kind, message: error.message }
    : { type: 'failed', kind: 'fault', message: BOOKING_FAULT_SENTENCE }

export function useBookingFlow(token: string) {
  const [state, dispatch] = React.useReducer(bookingReducer, initialBookingState)
  // the answer of a call that finishes after the page is gone is thrown away
  const alive = React.useRef(true)

  React.useEffect(() => {
    alive.current = true
    bookingApi.load(token).then(
      (page) => {
        if (alive.current) dispatch({ type: 'loaded', page, keepPosition: false })
      },
      (error) => {
        if (alive.current) dispatch(failure(error))
      },
    )

    return () => {
      alive.current = false
    }
  }, [token])

  /** Retry of a page that did not load. */
  const reload = async () => {
    dispatch({ type: 'loading' })
    try {
      const page = await bookingApi.load(token)
      if (alive.current) dispatch({ type: 'loaded', page, keepPosition: false })
    } catch (error) {
      if (alive.current) dispatch(failure(error))
    }
  }

  /** Fetches the days again without taking the picker away. Returns false when it could not. */
  const refresh = async (notice: string | null) => {
    dispatch({ type: 'working', what: 'refreshing' })
    try {
      const page = await bookingApi.load(token)
      if (alive.current) dispatch({ type: 'loaded', page, keepPosition: true, notice })
    } catch (error) {
      if (alive.current) dispatch(failure(error))
    }
  }

  const day = findDay(state.page?.days ?? [], state.date)
  const slot = findSlot(day, state.start)

  const book = async () => {
    if (!slot || state.working) return

    dispatch({ type: 'working', what: 'booking' })
    try {
      const answer = await bookingApi.book(token, slot.start, state.note)
      if (alive.current) dispatch({ type: 'booked', booking: answer.booking, confirmation: answer.confirmation })
    } catch (error) {
      if (!alive.current) return

      if (error instanceof BookingError && (error.kind === 'taken' || error.kind === 'unavailable')) {
        // the note stays; the days are fetched again and the person is told in one calm sentence
        await refresh(error.message)
        return
      }

      dispatch(failure(error))
    }
  }

  const cancel = async () => {
    if (state.working) return

    dispatch({ type: 'working', what: 'cancelling' })
    try {
      await bookingApi.cancel(token)
      const page = await bookingApi.load(token)
      if (alive.current) dispatch({ type: 'loaded', page, keepPosition: false, notice: CANCELLED_SENTENCE })
    } catch (error) {
      if (!alive.current) return

      // "nothing to cancel" is the same answer as a bad link: look again before saying the link is bad
      if (error instanceof BookingError && error.kind === 'invalid') {
        try {
          const page = await bookingApi.load(token)
          if (alive.current) dispatch({ type: 'loaded', page, keepPosition: false, notice: page.booking ? null : ALREADY_CANCELLED_SENTENCE })
        } catch (again) {
          if (alive.current) dispatch(failure(again))
        }
        return
      }

      dispatch(failure(error))
    }
  }

  return {
    state,
    day,
    slot,
    pickDay: (date: string) => dispatch({ type: 'pick-day', date }),
    pickTime: (start: string) => dispatch({ type: 'pick-time', start }),
    setNote: (value: string) => dispatch({ type: 'note', value }),
    startChange: () => dispatch({ type: 'change', on: true }),
    keepCall: () => dispatch({ type: 'change', on: false }),
    book,
    cancel,
    reload,
  }
}
