'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

/**
 * True while the window matches `query`. False on the server and on the first client render, so the page that is built there is the one that is
 * hydrated; it settles to the real answer straight after.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)

      return () => list.removeEventListener('change', notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** The three-pane layout (modules, list, reader) needs the list and the reader side by side: from the `lg` breakpoint up. */
export const WIDE_QUERY = '(min-width: 1024px)'

/** From here up the search box is wide enough for its example ("leave request…"); below it the placeholder is the short one, so it is never cut off. */
export const ROOMY_SEARCH_QUERY = '(min-width: 640px)'

/** `value`, but only after it has stopped changing for `delay` ms: a search is asked for when the person pauses, not on every key. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)

    return () => clearTimeout(timer)
  }, [value, delay])

  return settled
}
