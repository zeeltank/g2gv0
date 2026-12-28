'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { assessmentApi } from '@/lib/careers-api'
import { ANNOUNCE_TIME_UP, createAnnouncer, makeServerClock, secondsLeftAt, within, type Announcer, type ServerClock } from '@/lib/talent/assessment-clock'

/**
 * THE COUNTDOWN OF THE CANDIDATE'S PAGE (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026).
 *
 * The server owns the time (see lib/talent/assessment-clock.ts): this keeps the DEADLINE and how far this browser's clock is from the server's, and once a second works out the seconds left
 * from them. It never counts down from a number, so a tab that slept, or a browser whose clock is wrong, is right at the next look.
 *
 * It also
 *   - says the three sentences of the live region (5 minutes, 1 minute, time is up), each once;
 *   - tells the page, once, when the time is up (`onTimeUp`): the page submits what was saved;
 *   - asks the server for the clock again every few minutes and when the tab is shown again, so a correction of the offset, and more time given by HR, are picked up while the page is open.
 *     (Only the clock is read from that answer: the answers the candidate typed are never touched.)
 *   - gives the server THE LAST WORD at zero: before the page says "Time is up" and submits, it asks once more. HR gives more time to a candidate who is about to run out, which is exactly
 *     when the last look was minutes ago; a deadline the server has moved later is taken up and the test goes on. A server that cannot be reached within a few seconds is not waited for:
 *     the clock the page has says it is over, and what was saved is submitted.
 *
 * Nothing here is used by an older server's page: with no deadline there is no clock and `secondsLeft` stays null, which is what the shared paper reads as "untimed".
 */

/** How often the server's clock is asked again while the page is open. */
export const CLOCK_RECHECK_MS = 3 * 60_000

/** How long the page waits for the server's last word at zero before it submits without it. */
export const TIME_UP_CHECK_WAIT_MS = 4000

export function useAssessmentClock({ token, onTimeUp }: { token: string; onTimeUp: () => void }) {
  const [clock, setClock] = useState<ServerClock | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState('')

  // what is held between looks and never drawn: what was said, whether time-up was already reported, the deadline in use, which "last word" is the latest, and the latest callbacks
  // (the page's submit sees the latest answers)
  const announcer = useRef<Announcer | null>(null)
  const reportedTimeUp = useRef(false)
  const deadlineMs = useRef<number | null>(null)
  const lastWord = useRef(0)
  const onTimeUpRef = useRef(onTimeUp)
  const askAtZero = useRef<() => void>(() => undefined)

  useEffect(() => {
    onTimeUpRef.current = onTimeUp
  })

  /** Time is up, and the server has had its last word: say so aloud and tell the page, which submits what was saved. */
  const reportTimeUp = useCallback(() => {
    setAnnouncement(ANNOUNCE_TIME_UP)
    onTimeUpRef.current()
  }, [])

  /**
   * One reading of the countdown: draw it, say what is due, and report time-up once. A reading that came straight from the server's answer (`fresh`) is its last word; one taken from the
   * browser's own clock at zero is checked with the server first.
   */
  const observe = useCallback((seconds: number | null, fresh = false) => {
    setSecondsLeft(seconds)

    announcer.current ??= createAnnouncer()
    const sentence = announcer.current.observe(seconds)
    // "5 minutes left" and "1 minute left" are said at once; "Time is up" is said where time-up is reported (below), when the server has had its last word
    if (sentence && seconds !== 0) setAnnouncement(sentence)

    if (seconds === 0) {
      if (reportedTimeUp.current) return
      reportedTimeUp.current = true
      if (fresh) reportTimeUp()
      else askAtZero.current()
    } else if (seconds !== null) {
      // more time was given: time can be up again later
      reportedTimeUp.current = false
    }
  }, [reportTimeUp])

  /** Take the clock from what the server said (`show`, `start`). No deadline = no clock = no countdown. */
  const apply = useCallback(
    (deadlineAt: string | null | undefined, serverTime: string | null | undefined, secondsRemaining?: number | null) => {
      const received = Date.now()
      const next = makeServerClock(deadlineAt, serverTime, received, secondsRemaining)

      deadlineMs.current = next ? next.deadlineMs : null
      lastWord.current += 1 // a question put to the server at zero is answered by this one instead
      reportedTimeUp.current = false
      setClock(next)
      observe(next ? secondsLeftAt(next, received) : null, true)
    },
    [observe],
  )

  /** The test is over (handed in): no more looks, no more asking. */
  const stop = useCallback(() => {
    lastWord.current += 1
    setClock(null)
    setSecondsLeft(null)
  }, [])

  // The last word at zero. Kept in a ref that is renewed after every render, so it always has this render's `token` and `apply`.
  useEffect(() => {
    askAtZero.current = () => {
      lastWord.current += 1
      const turn = lastWord.current

      void (async () => {
        const asked = await within(assessmentApi.show(token), TIME_UP_CHECK_WAIT_MS)
        // somebody else spoke first (a fresh clock was taken, or the test was handed in): this answer is not the last word any more
        if (turn !== lastWord.current) return

        const later = asked && asked.started === true && asked.deadline_at ? Date.parse(asked.deadline_at) : Number.NaN
        if (!Number.isNaN(later) && deadlineMs.current !== null && later > deadlineMs.current) {
          // the server moved the deadline later (HR gave more time): the test goes on
          apply(asked?.deadline_at, asked?.server_time, asked?.seconds_remaining)
          return
        }

        reportTimeUp()
      })()
    }
  })

  // one look a second, from the browser's own time plus the offset
  useEffect(() => {
    if (!clock) return

    const timer = window.setInterval(() => observe(secondsLeftAt(clock, Date.now())), 1000)

    return () => window.clearInterval(timer)
  }, [clock, observe])

  // the server's clock again, every few minutes and whenever the tab is shown again
  useEffect(() => {
    if (!clock) return

    let cancelled = false
    const recheck = () => {
      assessmentApi
        .show(token)
        .then((data) => {
          if (cancelled || data.started !== true || !data.deadline_at) return
          apply(data.deadline_at, data.server_time, data.seconds_remaining)
        })
        .catch(() => {
          /* the clock we have stays: it is the server's deadline, and only the offset could be a little off */
        })
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      observe(secondsLeftAt(clock, Date.now()))
      recheck()
    }

    const timer = window.setInterval(recheck, CLOCK_RECHECK_MS)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [clock, token, apply, observe])

  return { secondsLeft, announcement, apply, stop }
}
