'use client'

/**
 * WHAT A LEARNER SEES WHEN A COURSE THEY KNOW HAS A NEW VERSION (S2, 9 Dec 2026, owner decision D1: "the learner levels up").
 *
 * Two quiet banners and one line, all drawn from GET /api/lms/learning/course-versions (the caller's own data):
 *
 *   refresher  "A new version of this course is available: <note>", with "Take the refresher" (re-opens the learner's OWN completed course) and "Not now" (hides it for this browser
 *              session, for this version; the next version asks again).
 *   reopened   "Updated course: <note>" and what is left to do. The course was re-opened for them ("require"); there is nothing to press, the lessons are right there.
 *   completed  "Completed on version N" - a plain line in the course header; the certificate is untouched by any of this.
 *
 * States: nothing (a learner who is up to date sees no banner at all), refresher (idle), refresher (taking: the button holds and shows a spinner, announced as busy), reopened (focus
 * moves to the banner when a refresher has just re-opened the course, so a keyboard or screen-reader user lands on what changed instead of on a button that is gone), long notes (they
 * wrap, a very long one is clamped to four lines and the full text stays in the title attribute), phone width (the actions stack under the words).
 */

import React, { useEffect, useRef } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { reopenedSentence, refresherSentence, type VersionBanner } from '@/lib/lms/course-versions'

export function CourseVersionBanner({
  banner,
  busy,
  onTake,
  onDismiss,
}: {
  banner: VersionBanner | null
  /** The refresher request is in flight. */
  busy: boolean
  onTake: () => void
  onDismiss: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const previous = useRef<VersionBanner['kind'] | null>(null)

  // a refresher that just re-opened the course: the button that was pressed is gone, so focus goes to the banner that replaced it
  useEffect(() => {
    if (previous.current === 'refresher' && banner?.kind === 'reopened') root.current?.focus()
    previous.current = banner?.kind ?? null
  }, [banner?.kind])

  if (!banner) return null

  const sentence = banner.kind === 'refresher' ? refresherSentence(banner.note) : reopenedSentence(banner.note)

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="status"
      aria-busy={busy}
      className="flex w-full min-w-0 flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 outline-none sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <RefreshCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <p className="line-clamp-4 break-words text-sm font-medium text-foreground" title={sentence}>
            {sentence}
          </p>
          {banner.kind === 'reopened' && banner.left && <p className="mt-0.5 text-sm text-muted-foreground">{banner.left}. Your earlier completion is kept.</p>}
        </div>
      </div>

      {banner.kind === 'refresher' && (
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <Button type="button" variant="ghost" size="sm" className="w-full sm:w-auto" disabled={busy} onClick={onDismiss}>
            Not now
          </Button>
          <Button type="button" size="sm" className="w-full gap-2 sm:w-auto" disabled={busy} onClick={onTake}>
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            Take the refresher
          </Button>
        </div>
      )}
    </div>
  )
}
