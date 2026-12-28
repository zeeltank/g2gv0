/**
 * Opening the resume in a new tab (My interviews).
 *
 * The signed address is asked for AFTER the button is pressed, so a browser would count a tab opened then as one the page opened by itself and block it. The tab is therefore opened FIRST,
 * inside the press (blank, and cut off from this page: `opener` is cleared, which is what `rel="noopener"` does for a link), and sent to the address when it arrives. When the browser
 * refused the tab, the screen shows the address as an ordinary link (`rel="noopener noreferrer"`) for the person to press.
 *
 * The address is never stored, logged or shown except in that link; it works for a few minutes.
 */

/** Opens a blank tab now, cut off from this page, or returns null when the browser did not allow one. */
export function openBlankTab(): Window | null {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return null

  const tab = window.open('about:blank', '_blank')
  if (!tab) return null

  try {
    tab.opener = null
  } catch {
    // a browser that does not allow it: the tab is still blank and holds nothing of this page
  }

  return tab
}

/** Sends a tab opened by openBlankTab to the address. False when the tab was closed in the meantime. */
export function sendTabTo(tab: Window | null, url: string): boolean {
  if (!tab || tab.closed) return false

  tab.location.replace(url)
  return true
}
