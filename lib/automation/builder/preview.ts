/**
 * "Try it": asking the server what the form means, without hammering it.
 *
 * The form asks again after every change, but not on every keystroke: a request goes out half a second after the last change, and a newer request makes every older answer
 * worthless. The client has no way to call an old request off once it is on the wire (`platformRequest` takes no abort signal), so the queue does the next best thing: it
 * numbers its requests and only ever delivers the answer to the newest one that was SENT.
 *
 * Two kinds of answer reach the screen:
 *   - a FRESH answer: the newest request was sent and nothing newer is waiting. The screen shows it as it is.
 *   - a STALE answer: the answer to a request that was sent, while a newer change is already waiting out its half second. It is still the best the screen has, so it stays on the
 *     page, dimmed, until the fresh one replaces it. The screen never goes blank between two answers.
 *
 * `flush` sends whatever is waiting at once and resolves when its answer (or failure) has been delivered; "Save and switch on" uses it, so it never decides on an answer to a
 * question the form has since moved on from.
 *
 * Framework-free, with the clock injected, so the timing is tested without waiting. Tested in preview.test.ts.
 */

export const PREVIEW_DELAY_MS = 500

export interface Timers {
  set(callback: () => void, ms: number): unknown
  clear(handle: unknown): void
}

const REAL_TIMERS: Timers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export interface PreviewQueueOptions<Req, Res> {
  delay?: number
  timers?: Timers
  /** Asks the server. */
  run: (request: Req) => Promise<Res>
  /** The answer to the newest request that was sent. `fresh` is false while a newer change is still waiting. */
  onAnswer: (answer: Res, fresh: boolean) => void
  onFailure: (error: unknown, fresh: boolean) => void
  /** A change was made and its answer is on the way: whatever is shown is now out of date. */
  onPending: () => void
  /** There is nothing to ask (the form is not complete enough to be tried). */
  onIdle: () => void
}

export interface PreviewQueue<Req> {
  /** The form changed. `null` means it cannot be asked yet. */
  request(request: Req | null): void
  /** Sends what is waiting now. Resolves once the newest answer, or its failure, has been delivered. */
  flush(): Promise<void>
  /** The screen is going away: nothing more is sent or delivered. */
  cancel(): void
}

export function createPreviewQueue<Req, Res>(options: PreviewQueueOptions<Req, Res>): PreviewQueue<Req> {
  const delay = options.delay ?? PREVIEW_DELAY_MS
  const timers = options.timers ?? REAL_TIMERS
  let timer: unknown = null
  let waiting: Req | null = null
  let sent = 0
  let inFlight: Promise<void> = Promise.resolve()
  let closed = false

  const stopTimer = () => {
    if (timer !== null) timers.clear(timer)
    timer = null
  }

  const send = (request: Req) => {
    stopTimer()
    waiting = null
    sent += 1
    const mine = sent
    let asked: Promise<Res>
    try {
      asked = options.run(request)
    } catch (error) {
      asked = Promise.reject(error)
    }
    inFlight = asked
      .then(
        (answer) => {
          if (!closed && mine === sent) options.onAnswer(answer, waiting === null)
        },
        (error: unknown) => {
          if (!closed && mine === sent) options.onFailure(error, waiting === null)
        },
      )
  }

  return {
    request(request) {
      if (closed) return
      stopTimer()
      waiting = null
      if (request === null) {
        // Anything still on the wire is about a form that no longer exists.
        sent += 1
        options.onIdle()

        return
      }
      waiting = request
      options.onPending()
      timer = timers.set(() => {
        const next = waiting
        if (next !== null) send(next)
      }, delay)
    },

    flush() {
      if (!closed && waiting !== null) send(waiting)

      return inFlight
    },

    cancel() {
      closed = true
      stopTimer()
      waiting = null
      sent += 1
    },
  }
}

/**
 * Several layers of sentences about the form, as one: the first layer that has a sentence for a field wins. Callers pass the sentences from a refused save first (they are the
 * newest word from the server), then what the form can see for itself, then the preview's.
 */
export function mergeProblems(...layers: Array<Readonly<Record<string, string>> | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const layer of layers) {
    if (!layer) continue
    for (const [key, message] of Object.entries(layer)) {
      if (message.trim() !== '' && !(key in out)) out[key] = message
    }
  }

  return out
}
