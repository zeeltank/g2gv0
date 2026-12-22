'use client'

/**
 * Master setup: a quiet cue that a strip scrolls sideways.
 *
 * The leave-type tabs are one row that scrolls when the types do not fit. Without a cue the last tab is simply cut off, as if it were not there. This wraps the strip and draws a cue
 * (an arrow on a small solid edge) on the side that has more, measured from the strip itself, so the cue is gone when everything fits. The cues are decoration: they take no clicks and say nothing to
 * a screen reader, which reads the tabs and moves through them with the arrow keys as before.
 *
 * The house look keeps decoration to the product's own tokens, so the cue is a small solid edge in the page's own background with an arrow on it, and nothing softer.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { scrollSides, type ScrollSides } from '@/lib/master-setup/scroll-cue'
import { cn } from '@/lib/utils'

const EDGE = 'pointer-events-none absolute inset-y-0 flex w-6 items-center bg-background text-muted-foreground'

export function ScrollCue({ children, selector = '[role="tablist"]' }: { children: ReactNode; selector?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const measure = useRef<() => void>(() => undefined)
  const [sides, setSides] = useState<ScrollSides>({ before: false, after: false })

  useEffect(() => {
    const strip = host.current?.querySelector<HTMLElement>(selector)
    if (!strip) return undefined

    const read = () => {
      const next = scrollSides(strip.scrollLeft, strip.clientWidth, strip.scrollWidth)
      setSides((previous) => (previous.before === next.before && previous.after === next.after ? previous : next))
    }

    measure.current = read
    read()
    strip.addEventListener('scroll', read, { passive: true })
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    resized?.observe(strip)

    return () => {
      strip.removeEventListener('scroll', read)
      resized?.disconnect()
    }
  }, [selector])

  // A tab renamed or added ("Casual leave · not set" becoming "Casual leave") changes the strip's width without changing its box: measure again after each render.
  useEffect(() => {
    measure.current()
  })

  return (
    <div ref={host} className="relative">
      {children}
      {sides.before && (
        <span data-scroll-cue="before" aria-hidden="true" className={cn(EDGE, 'left-0 justify-start')}>
          <ChevronLeft className="size-4" strokeWidth={1.5} />
        </span>
      )}
      {sides.after && (
        <span data-scroll-cue="after" aria-hidden="true" className={cn(EDGE, 'right-0 justify-end')}>
          <ChevronRight className="size-4" strokeWidth={1.5} />
        </span>
      )}
    </div>
  )
}
