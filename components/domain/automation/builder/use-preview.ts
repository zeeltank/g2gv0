'use client'

/**
 * "Try it" on the screen: the last good answer from the server, kept while the next one is on its way.
 *
 * The timing (a half-second pause, the newest request wins, a flush before saving) is `createPreviewQueue`'s and is tested there; this hook only gives it a place to put its
 * answers and hands the screen one object to read:
 *
 *   - `data`     the last good answer, never cleared by a new request (a screen that goes blank between two answers flickers);
 *   - `stale`    an answer is on its way, so what is shown is out of date: draw it dimmed;
 *   - `failed`   the newest request failed: say so once, plainly, and let her keep editing;
 *   - `first`    nothing has been answered yet and a request is on its way: draw a skeleton, not an empty box.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { previewAutomation, type AutomationPreview, type AutomationPreviewInput } from '@/lib/platform/automations'
import { PlatformApiError } from '@/lib/platform/client'
import { remapStepKeys } from '@/lib/automation/builder/errors'
import { isSignedOut, SIGNED_OUT } from '@/lib/automation/builder/sign-in'
import { createPreviewQueue, PREVIEW_DELAY_MS, type PreviewQueue, type Timers } from '@/lib/automation/builder/preview'

export interface PreviewView {
  data: AutomationPreview | null
  stale: boolean
  first: boolean
  /** What the newest failed attempt said, or null. */
  failure: string | null
  /** Why nothing is being asked, when the form is not complete enough to be tried. */
  blocked: string | null
}

const COULD_NOT_CHECK = 'We could not check this just now. You can keep editing: it will try again after your next change.'

/** One sentence for a failed request: the sign-in sentence when it has run out, the server's own when it gave one, ours when the request never got there. */
export function previewFailure(error: unknown): string {
  if (isSignedOut(error)) return SIGNED_OUT

  return error instanceof PlatformApiError && error.status >= 400 && error.status < 500 && error.message.trim() !== '' ? error.message : COULD_NOT_CHECK
}

export function usePreview(input: AutomationPreviewInput | null, blocked: string | null, delay: number = PREVIEW_DELAY_MS, timers?: Timers): {
  view: PreviewView
  /** Sends what is waiting and resolves with the newest answer, or null when there is none (the form cannot be tried, or the request failed). */
  flush: () => Promise<AutomationPreview | null>
  /** Asks again now. */
  retry: () => void
  /** Steps were moved or removed: move the sentences the last answer filed under them. */
  moveSteps: (map: (index: number) => number | null) => void
} {
  const [data, setData] = useState<AutomationPreview | null>(null)
  const [stale, setStale] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const queueRef = useRef<PreviewQueue<AutomationPreviewInput> | null>(null)
  const latest = useRef<AutomationPreviewInput | null>(input)
  const fresh = useRef<AutomationPreview | null>(null)
  const key = input === null ? '' : JSON.stringify(input)

  useEffect(() => {
    latest.current = input
  })

  useEffect(() => {
    const queue = createPreviewQueue<AutomationPreviewInput, AutomationPreview>({
      delay,
      timers,
      run: (request) => previewAutomation(request),
      onPending: () => { fresh.current = null; setStale(true) },
      onIdle: () => { fresh.current = null; setStale(false); setFailure(null) },
      onAnswer: (answer, isFresh) => {
        setData(answer)
        setFailure(null)
        setStale(!isFresh)
        fresh.current = isFresh ? answer : null
      },
      onFailure: (error, isFresh) => {
        fresh.current = null
        setFailure(previewFailure(error))
        setStale(!isFresh)
      },
    })
    queueRef.current = queue

    return () => {
      queue.cancel()
      queueRef.current = null
    }
  }, [delay, timers])

  useEffect(() => {
    queueRef.current?.request(latest.current)
  }, [key, delay, timers])

  const flush = useCallback(async () => {
    await queueRef.current?.flush()

    return fresh.current
  }, [])

  const retry = useCallback(() => {
    const queue = queueRef.current
    if (!queue) return
    queue.request(latest.current)
    void queue.flush()
  }, [])

  const moveSteps = useCallback((map: (index: number) => number | null) => {
    setData((current) => (current ? { ...current, problems: remapStepKeys(current.problems, map) } : current))
  }, [])

  return { view: { data, stale, first: data === null && stale, failure, blocked: input === null ? blocked : null }, flush, retry, moveSteps }
}
