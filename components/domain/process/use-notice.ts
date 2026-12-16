'use client'

import { useCallback, useEffect, useState } from 'react'

/** How long a sentence about what just happened stays on the page before it clears itself. */
export const NOTICE_MS = 6000

/**
 * The one sentence a screen keeps about what has just been done ("Published as version 2.", "You took “Review the offer”."), which clears itself after a few seconds and which the
 * screen clears at once on the person's next move. A sentence that stayed would sit above the work for ever, pushing it down, and would say "just now" about something done an
 * hour ago. Saying the same words again starts the time again (every `say` makes a new object, so the timer below sees a new sentence even when the words are the same).
 */
export function useNotice(ms: number = NOTICE_MS): { notice: string | null; say: (text: string | null) => void } {
  const [said, setSaid] = useState<{ text: string } | null>(null)

  useEffect(() => {
    if (said === null) return
    const timer = setTimeout(() => setSaid(null), ms)

    return () => clearTimeout(timer)
  }, [said, ms])

  const say = useCallback((text: string | null) => setSaid(text === null ? null : { text }), [])

  return { notice: said?.text ?? null, say }
}
