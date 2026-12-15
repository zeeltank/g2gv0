'use client'

import { useCallback, useRef } from 'react'

/**
 * Hands keyboard focus back to the control that opened a drawer when the drawer closes.
 *
 * The run drawer, the workflow drawer and the builder are opened by a button of the page, not by a trigger the drawer knows about, so when one closes the dialog library has
 * nowhere to return focus to and it falls to the top of the page: a person using the keyboard has to tab through the whole page to get back to where they were (found in a
 * real browser, 15 Dec 2026). `remember()` is called as the drawer opens, `restore()` as it closes.
 *
 * `remember(true)` keeps the opener already held: a workflow drawer that opens the builder ("Edit") and closes itself must not make the builder return focus to a button inside
 * the drawer that no longer exists, but to the control that opened the drawer. If the opener is gone by then (the row left the list), focus stays where it is.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null)

  const remember = useCallback((keep = false) => {
    if (keep && opener.current) return
    const now = document.activeElement
    opener.current = now instanceof HTMLElement && now !== document.body ? now : null
  }, [])

  const restore = useCallback(() => {
    const element = opener.current
    opener.current = null
    if (!element) return
    // After the drawer's own cleanup, which also moves focus.
    setTimeout(() => {
      if (element.isConnected) element.focus()
    }, 0)
  }, [])

  return { remember, restore }
}
