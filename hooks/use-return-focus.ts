'use client'

import { useCallback, useRef } from 'react'

/**
 * GIVE FOCUS BACK TO THE BUTTON THAT OPENED A DIALOG OR A DRAWER (UI-2, 7 Dec 2026; TE4 finding d).
 *
 * Radix hands focus back to a dialog's trigger when it closes - and ONLY to a trigger. A dialog opened from state (a button whose onClick sets `open`), as every screen of this module does, has
 * no trigger, so after Escape or Cancel focus fell to <body> and a keyboard user started again from the top of the page. Call `remember(event.currentTarget)` where the button opens it and pass
 * `onCloseAutoFocus` to the dialog's content: it puts focus back on that button, and does nothing (Radix behaves as before) when the button is gone from the page.
 *
 * `remember` without an argument takes whatever has focus now, which is the button for a keyboard press; a mouse click in Safari does not focus a button, so pass the element when there is one.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null)

  const remember = useCallback((element?: Element | null) => {
    const candidate = element ?? (typeof document !== 'undefined' ? document.activeElement : null)
    opener.current = candidate instanceof HTMLElement && candidate !== document.body ? candidate : null
  }, [])

  const onCloseAutoFocus = useCallback((event: Event) => {
    const target = opener.current
    if (!target || !target.isConnected) return
    event.preventDefault()
    target.focus()
  }, [])

  return { remember, onCloseAutoFocus }
}
