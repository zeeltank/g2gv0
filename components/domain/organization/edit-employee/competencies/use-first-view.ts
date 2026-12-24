'use client'

import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/**
 * Tells a chart when it is first on screen, so it draws itself in then and not while it is still below the fold or on a tab nobody has opened. Once seen it stays seen: scrolling
 * away and back does not play it again. Where the browser cannot tell (no IntersectionObserver) the chart is treated as seen at once.
 */
export function useFirstView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (seen || !node) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      const frame = setTimeout(() => setSeen(true), 0)
      return () => clearTimeout(frame)
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true)
        observer.disconnect()
      }
    }, { threshold: 0.15 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [seen])

  return { ref, seen }
}

/** True when the person asked their system for less motion: nothing then draws itself in, it is simply there. */
export function useCalm(): boolean {
  return useReducedMotion() === true
}
