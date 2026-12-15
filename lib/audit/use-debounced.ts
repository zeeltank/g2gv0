'use client'

import { useEffect, useState } from 'react'

/**
 * A value that follows `value` after it has stopped changing for `delay` ms.
 *
 * State is set only inside the timer's callback, never synchronously in the effect body, so the first render shows `value` itself and a typist's keystrokes do not each
 * start a request.
 */
export function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)

    return () => clearTimeout(timer)
  }, [value, delay])

  return settled
}
