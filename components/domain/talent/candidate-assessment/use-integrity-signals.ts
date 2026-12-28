'use client'

import { useCallback, useEffect, useRef } from 'react'
import { assessmentApi } from '@/lib/careers-api'
import { createSignalBatcher, type SignalBatcher } from '@/lib/talent/assessment-signals'

/**
 * THE INTEGRITY HINTS OF THE CANDIDATE'S PAGE (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026): how many times the candidate left the page, and how many times they pasted into
 * an answer. They are shown to the hiring team beside the result as HINTS; they fail, hold back and lower nobody, and the Start screen says so.
 *
 * While `active` (the paper is drawn and the test is not handed in) this listens for
 *   - the page being hidden (`visibilitychange`) and the window losing focus (`blur`): one departure, counted once (see lib/talent/assessment-signals.ts);
 *   - `pagehide`: whatever is waiting is sent before the page goes.
 * and hands back `onPaste` (the page puts it on its root: a paste event inside the paper, counted without ever reading what was pasted) and `flush` (called just before Submit).
 *
 * Nothing here shows anything, blocks anything or reads any answer text. Sending goes through `assessmentApi.signal`, which never throws.
 */
export function useIntegritySignals({ token, active }: { token: string; active: boolean }) {
  const batcher = useRef<SignalBatcher | null>(null)

  useEffect(() => {
    if (!active) return

    const mine = createSignalBatcher({ send: (type, count, options) => assessmentApi.signal(token, type, count, options) })
    batcher.current = mine

    // a departure: the tab is hidden (the request must outlive a page that is going away) or the window loses focus
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return
      mine.note('left_page', true)
      void mine.flush()
    }
    const onBlur = () => {
      mine.note('left_page')
    }
    const onPageHide = () => {
      void mine.flush()
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('pagehide', onPageHide)
      mine.dispose()
      if (batcher.current === mine) batcher.current = null
    }
  }, [token, active])

  /** A paste happened inside the paper. (The event itself is never read.) */
  const onPaste = useCallback(() => {
    batcher.current?.note('pasted')
  }, [])

  /** Sends what is waiting now; resolves when the requests are over and never rejects. A page that is not collecting hints has nothing to send. */
  const flush = useCallback((): Promise<void> => batcher.current?.flush() ?? Promise.resolve(), [])

  return { onPaste, flush }
}
