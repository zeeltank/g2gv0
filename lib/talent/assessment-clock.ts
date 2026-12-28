/**
 * THE CLOCK OF A TIMED TEST, as the candidate's page keeps it (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026). Pure: no React, no timers, no `Date.now()` of its own, so each rule
 * can be read and tested on its own.
 *
 * THE SERVER OWNS THE TIME. The page is told two things, the DEADLINE (`deadline_at`) and what time the server thinks it is (`server_time`), and from them it keeps one number: how far this
 * browser's clock is from the server's (`offsetMs`). Every second it asks the browser for its own time, adds the offset, and subtracts it from the deadline:
 *
 *     seconds left = deadline - (now + offset)
 *
 * It never counts down from a number. A counter that takes one off every second drifts as soon as the tab sleeps in the background (a throttled timer fires once a minute, and the counter
 * is a minute behind); this one is right again at the very next look. A browser whose clock is hours wrong shows the right time too, because only the DIFFERENCE between its two readings
 * is used.
 *
 * ROUNDED UP, NEVER DOWN: 0.4 seconds left is "1", so the page shows 0:00, and submits for the candidate, only once the server's deadline has really been reached. (A look at the server
 * takes a moment to reach the browser, so the browser always believes it has a little MORE time than the server says, never less.)
 */

export interface ServerClock {
  /** The deadline, as a time on the SERVER's clock (ms since 1970). */
  deadlineMs: number
  /** Server time minus this browser's time, taken when the server's answer arrived (ms). */
  offsetMs: number
}

/**
 * The clock of a timed test from what the server said, or null for a test that has none: untimed, not started, or an answer that cannot be read (the page then shows no countdown, as it
 * always did). `receivedAtMs` is this browser's own time when the answer arrived.
 *
 * `secondsRemaining` is the fallback for an answer that has no readable deadline: the deadline is then "that many seconds after the answer arrived", on this browser's own clock.
 */
export function makeServerClock(
  deadlineAt: string | null | undefined,
  serverTime: string | null | undefined,
  receivedAtMs: number,
  secondsRemaining?: number | null,
): ServerClock | null {
  const deadlineMs = deadlineAt ? Date.parse(deadlineAt) : Number.NaN

  if (Number.isNaN(deadlineMs)) {
    return typeof secondsRemaining === 'number' && Number.isFinite(secondsRemaining) && secondsRemaining >= 0
      ? { deadlineMs: receivedAtMs + secondsRemaining * 1000, offsetMs: 0 }
      : null
  }

  const serverMs = serverTime ? Date.parse(serverTime) : Number.NaN

  // a server that did not say what time it is: this browser's own clock is trusted (offset 0), nothing is invented
  return { deadlineMs, offsetMs: Number.isNaN(serverMs) ? 0 : serverMs - receivedAtMs }
}

/** Whole seconds left at the browser time `nowMs`, rounded UP and never below zero. */
export function secondsLeftAt(clock: ServerClock, nowMs: number): number {
  return Math.max(0, Math.ceil((clock.deadlineMs - (nowMs + clock.offsetMs)) / 1000))
}

/** "1 minute", "30 minutes". */
export function minutesWord(minutes: number): string {
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
}

/**
 * What `work` answers, or null when it fails or takes longer than `ms`: never rejects, and the timer is cleared as soon as `work` is over so nothing is left pending. For a look at the server
 * that must not hold the candidate up.
 */
export function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}

// ── what the page says, aloud and on screen ──────────────────────────────────────────────────────────────────────────────────────────────────

export const ANNOUNCE_FIVE_MINUTES = '5 minutes left'
export const ANNOUNCE_ONE_MINUTE = '1 minute left'
export const ANNOUNCE_TIME_UP = 'Time is up. Your answers are being submitted.'

/** The sentence of the server's 409 on a saved answer, said when the server did not send its own. */
export const TIME_OVER_SENTENCE = 'The time for this test is over. Press Submit to finish.'

/** When the countdown cannot be trusted to have submitted (no connection at zero): what the candidate is told, and that nothing was lost. */
export const TIME_UP_FAILED_SENTENCE =
  'Your answers could not be submitted. What you answered before the time ran out is saved. Check your connection, then press Try again.'

const LINES = [
  { key: 'five', atSeconds: 300, sentence: ANNOUNCE_FIVE_MINUTES },
  { key: 'one', atSeconds: 60, sentence: ANNOUNCE_ONE_MINUTE },
  { key: 'up', atSeconds: 0, sentence: ANNOUNCE_TIME_UP },
] as const

/**
 * THE THREE SENTENCES OF THE LIVE REGION, each said ONCE: "5 minutes left", "1 minute left", "Time is up. Your answers are being submitted."
 *
 * `observe(secondsLeft)` is told every reading of the countdown and answers with the sentence to say now, or null. Rules:
 *   - a line is spoken when the countdown reaches it, and not again;
 *   - a look that crosses two lines at once (a tab that slept) speaks the lower one only;
 *   - a line that was already behind the countdown at the very FIRST look is not spoken (opening the page with 3 minutes left must not say "5 minutes left"), except time being up;
 *   - when HR gives more time and the countdown goes back above a line, that line can be spoken again when it is reached again;
 *   - an untimed test (null) says nothing.
 */
export function createAnnouncer() {
  const said: Record<(typeof LINES)[number]['key'], boolean> = { five: false, one: false, up: false }
  let looked = false

  return {
    observe(secondsLeft: number | null): string | null {
      if (secondsLeft === null) return null

      const first = !looked
      looked = true
      let sentence: string | null = null

      for (const line of LINES) {
        if (secondsLeft > line.atSeconds) {
          said[line.key] = false
          continue
        }
        if (said[line.key]) continue

        said[line.key] = true
        if (!first || line.key === 'up') sentence = line.sentence
      }

      return sentence
    },
  }
}

export type Announcer = ReturnType<typeof createAnnouncer>
