'use client'

import { useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { readTimeline, writeTimeline, type TimelineState } from './timeline-url'

/**
 * The scale and the filters of a timeline, kept in the address (`timeline-url.ts` is the codec): a link opens the same view, and Back and Forward step through the choices. The page's own
 * parameters (`tab`, `view`, `project`) are kept as they are; only the ones the codec owns are written.
 *
 * `router.replace`, not `push`: a filter is a way of looking, not a place to come back to one click at a time. The scroll position of the page is left alone.
 */
export function useTimelineUrl(): { state: TimelineState; setState: (next: TimelineState) => void } {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const text = searchParams?.toString() ?? ''
  const state = useMemo(() => readTimeline(new URLSearchParams(text)), [text])
  const setState = useCallback(
    (next: TimelineState) => {
      const qs = writeTimeline(new URLSearchParams(text), next).toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [router, pathname, text],
  )
  return { state, setState }
}
