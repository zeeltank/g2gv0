/**
 * SEND THE CONTENT AREA BACK TO ITS TOP (Social Media Publishing, 29 Dec 2026).
 *
 * The page itself never scrolls: the app shell is `h-screen overflow-hidden`, and the content area is ONE inner element, `<main data-page-context-root class="g2g-page-scroll">`
 * (components/shell/gtg-app-shell.tsx; `.g2g-page-scroll` is `overflow-y: auto`, app/globals.css). The calendar, the composer and the agent screen are all drawn inside that one element, so a
 * screen that takes over inherits the scroll position of the one before it: a long form scrolled to its bottom button hands its result, or the calendar, over already scrolled down, and the
 * person meets "it opened at the bottom".
 *
 * `from` is an element the caller draws (the composer's root). The NEAREST ancestor of it that really scrolls (overflow-y auto or scroll, and more content than room) is the one set to 0, so a
 * list scrolling inside a dialog is never mistaken for the page. With no `from`, or one that has already left the page (a cleanup, a screen that is gone), the shell's content area is found by
 * its marker instead; walking up from `document.body` cannot find it, because `main` is below the body, not above it. The window is also sent to 0 when it is itself scrolled (a page
 * outside the shell), and is left alone otherwise. Only the vertical position moves.
 *
 * It jumps at once, even if a stylesheet says `scroll-behavior: smooth`. `smooth` asks to glide, and is ignored when the person asked for reduced motion. It does nothing without a DOM
 * (server rendering) and runs in jsdom, so a screen can call it from an effect or a cleanup. It moves no focus.
 */
export interface ScrollTopOptions {
  /** Glide up instead of jumping. Ignored when the person asked for reduced motion. */
  smooth?: boolean
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
/** The shell's content area: GtgAppShell marks it `data-page-context-root`, GtgPageShell has the class alone. The sidebar's own scroller is a `nav`, so `main` leaves it out. */
const SHELL_SCROLLER = '[data-page-context-root], main.g2g-page-scroll'

function isScroller(element: Element): boolean {
  const overflow = window.getComputedStyle(element).overflowY
  return (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') && element.scrollHeight > element.clientHeight
}

/** The element itself or the closest ancestor that really scrolls. The body and the root are the window's: it is handled apart. */
function nearestScroller(from: Element): Element | null {
  for (let node: Element | null = from; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (isScroller(node)) return node
  }
  return null
}

function toTop(target: Element | Window, smooth: boolean): void {
  try {
    target.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' })
  } catch {
    // A browser that does not know "instant", or an environment with no `Element.scrollTo` (jsdom): the plain forms jump at once.
    if ('scrollTop' in target) target.scrollTop = 0
    else target.scrollTo(0, 0)
  }
}

export function scrollMainToTop(from?: Element | null, options: ScrollTopOptions = {}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const calm = typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches
  const smooth = options.smooth === true && !calm
  const scroller = from?.isConnected ? nearestScroller(from) : document.querySelector(SHELL_SCROLLER)
  if (scroller && scroller.scrollTop > 0) toTop(scroller, smooth)
  if (window.scrollY > 0) toTop(window, smooth)
}
