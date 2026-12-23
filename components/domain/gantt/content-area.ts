'use client'

import { useEffect, useState, type CSSProperties } from 'react'

/**
 * WHERE THE PAGE'S ROOM IS, read from the app shell instead of written down.
 *
 * Every screen is drawn inside the shell's one scroller, `<main data-page-context-root>` (components/shell/gtg-app-shell.tsx), under a 3rem header, an optional banner or two (the group banner, the
 * onboarding bar, the Platform Services strip) and the shell's own breadcrumb, and inside a `p-6` box. None of those heights is the same on every account or every window, so a screen that wants
 * "all the height that is left" asks the scroller how much it has and where it starts, and listens for it to change, rather than subtracting a number that fits one monitor.
 *
 * Without a shell around it (a test, an isolated render) there is nothing to ask: the helpers answer null and the caller keeps its CSS fallback (a `calc(100dvh - ...)` written from the shell's rem sizes).
 */

/** The shell's scroller. */
export const CONTENT_ROOT = '[data-page-context-root]'

export function contentRootOf(element: Element | null): HTMLElement | null {
  return element === null ? null : element.closest<HTMLElement>(CONTENT_ROOT)
}

/** The box of the scroller on the screen, which an expanded view covers exactly: its top is the foot of the header and the banners, its left the foot of the sidebar, its right the agent panel. */
export interface ContentBox {
  top: number
  left: number
  width: number
  height: number
}

export function contentBoxOf(root: HTMLElement): ContentBox {
  const rect = root.getBoundingClientRect()
  return { top: rect.top, left: rect.left, width: root.clientWidth, height: root.clientHeight }
}

/**
 * The arithmetic of `fillHeightFor`, apart from the page (a test has no layout): what the scroller shows, minus where the block starts inside the scroll content, minus the padding that is to stay
 * under it. Null when that is not a positive whole number of pixels.
 */
export function roomLeft(input: { visible: number; offset: number; below: number }): number | null {
  const height = Math.floor(input.visible - input.offset - input.below)
  return Number.isFinite(height) && height > 0 ? height : null
}

/**
 * The height a block needs to end exactly at the foot of the content area, with the page's own bottom padding left under it: what the scroller shows, minus where the block starts inside the
 * scroll content, minus the padding of every box between the block and the scroller. Null when there is no shell around the block or the room is not positive.
 */
export function fillHeightFor(element: HTMLElement): number | null {
  const root = contentRootOf(element)
  if (root === null) return null
  const offset = element.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop
  let below = 0
  for (let box = element.parentElement; box !== null && box !== root; box = box.parentElement) {
    const style = getComputedStyle(box)
    below += (Number.parseFloat(style.paddingBottom) || 0) + (Number.parseFloat(style.borderBottomWidth) || 0)
  }
  return roomLeft({ visible: root.clientHeight, offset, below })
}

/**
 * A block that fills the content area down to its foot. `attach` goes on the block as its `ref`; `style` carries the measured height while `enabled`, and is undefined otherwise (and until the first measure), so
 * the block's own CSS height is what shows then. The measure is repeated when the window or the scroller changes size (a banner appears, the window is resized, a phone turns round).
 */
export function useFillHeight(enabled: boolean): { attach: (element: HTMLElement | null) => void; style: CSSProperties | undefined } {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [height, setHeight] = useState<number | null>(null)

  useEffect(() => {
    if (!enabled || node === null) return
    const root = contentRootOf(node)
    const measure = () => setHeight(fillHeightFor(node))
    const frame = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    const observer = root !== null && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (root !== null) observer?.observe(root)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [enabled, node])

  return { attach: setNode, style: enabled && height !== null ? { height } : undefined }
}
