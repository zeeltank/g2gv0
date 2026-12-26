/**
 * Decides WHEN each row of the Monthly Payroll asks the server for its pay lines, and which answers are still worth keeping.
 *
 * Three rules, each one a bug the screen had:
 *
 *  1. Debounce per row. Typing "17" is two keystrokes; the old screen asked after the first one and then switched the box off while it waited,
 *     so the second digit never arrived. Here the box is never switched off, and the server is asked once, after the typing pauses.
 *  2. Latest wins. If a row's days change while an earlier question is still in flight, the earlier answer is thrown away when it lands. Without this an
 *     answer for 1 day could arrive after the answer for 17 and overwrite it.
 *  3. A short queue. A month of 122 employees is 122 questions; they run a few at a time so the page and the server are not flooded, and a question a
 *     person is waiting on (priority "high") goes ahead of the background ones.
 *
 * Plain TypeScript with an injected `compute`, so it is tested without React and without a network.
 */

export type Priority = 'high' | 'low'

export interface SchedulerOptions<R> {
  compute: (key: string, days: string) => Promise<R>
  /** Called only for an answer that is still the latest for its key. */
  onResult: (key: string, days: string, result: R) => void
  onError: (key: string, days: string, error: unknown) => void
  /** How many questions run at once. */
  concurrency?: number
}

interface Job {
  key: string
  days: string
  token: number
  generation: number
}

export interface BreakdownScheduler {
  /** Ask for `key`'s lines for `days`. A newer call for the same key replaces this one, queued or in flight. */
  schedule: (key: string, days: string, options?: { delay?: number; priority?: Priority }) => void
  /** Forget everything about one key (its row became a saved payslip). */
  cancel: (key: string) => void
  /** Forget everything: a new search replaces the rows. Answers still in flight are dropped when they land. */
  cancelAll: () => void
  /** Keys that have been asked for and not answered yet. */
  outstanding: () => number
}

export function createBreakdownScheduler<R>(options: SchedulerOptions<R>): BreakdownScheduler {
  const concurrency = Math.max(1, options.concurrency ?? 4)

  const latest = new Map<string, { days: string; token: number }>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const high: Job[] = []
  const low: Job[] = []
  let running = 0
  let sequence = 0
  let generation = 0

  const dropQueued = (key: string) => {
    for (const queue of [high, low]) {
      for (let index = queue.length - 1; index >= 0; index -= 1) {
        if (queue[index].key === key) queue.splice(index, 1)
      }
    }
  }

  const isCurrent = (job: Job) => job.generation === generation && latest.get(job.key)?.token === job.token

  const settle = (job: Job, deliver: () => void) => {
    running -= 1
    try {
      if (isCurrent(job)) {
        latest.delete(job.key)
        deliver()
      }
    } finally {
      pump()
    }
  }

  const start = (job: Job) => {
    running += 1
    let started: Promise<R>
    try {
      started = options.compute(job.key, job.days)
    } catch (error) {
      started = Promise.reject(error)
    }
    started.then(
      (result) => settle(job, () => options.onResult(job.key, job.days, result)),
      (error) => settle(job, () => options.onError(job.key, job.days, error)),
    )
  }

  function pump() {
    while (running < concurrency) {
      const next = high.shift() ?? low.shift()
      if (!next) return
      if (isCurrent(next)) start(next)
    }
  }

  const enqueue = (job: Job, priority: Priority) => {
    ;(priority === 'high' ? high : low).push(job)
    pump()
  }

  return {
    schedule(key, days, { delay = 0, priority = 'low' } = {}) {
      sequence += 1
      const job: Job = { key, days, token: sequence, generation }
      latest.set(key, { days, token: sequence })

      const waiting = timers.get(key)
      if (waiting) clearTimeout(waiting)
      timers.delete(key)
      dropQueued(key)

      if (delay > 0) {
        timers.set(
          key,
          setTimeout(() => {
            timers.delete(key)
            enqueue(job, priority)
          }, delay),
        )
      } else {
        enqueue(job, priority)
      }
    },

    cancel(key) {
      const waiting = timers.get(key)
      if (waiting) clearTimeout(waiting)
      timers.delete(key)
      dropQueued(key)
      latest.delete(key)
    },

    cancelAll() {
      generation += 1
      for (const waiting of timers.values()) clearTimeout(waiting)
      timers.clear()
      high.length = 0
      low.length = 0
      latest.clear()
    },

    outstanding: () => latest.size,
  }
}
