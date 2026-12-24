'use client'

/**
 * The few pieces "My Talent", "My onboarding" and "My exit" have in common: how a date and a status read to a person, and what a section says while it
 * loads, when it is empty and when it fails.
 *
 * Written once so the three screens cannot drift apart. Nothing here knows about the HR centers; the refusal sentence is the one every other lifecycle
 * screen uses (./onboarding/screen-access).
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { MyTalentFailure } from '@/types/my-talent'
import { accessDeniedText } from './onboarding/screen-access'

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * "12 Jan 2027" for a stored date or date-time; null when there is nothing to show.
 * Written out rather than left to Intl so the same day reads the same in every browser and in the tests.
 */
export function formatDay(value?: string | null): string | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return null
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${day} ${MONTHS[month - 1]} ${match[1]}`
}

/** "first_day" / "in-progress" -> "First day" / "In progress". For any word the server sends that no table below knows. */
export function sentenceCase(value?: string | null): string {
  const words = String(value ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : ''
}

/** A status word with its spelling and punctuation taken out, so "in-progress", "in_progress" and "In Progress" are one word. */
export function statusKey(value?: string | null): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

export interface StatusWords {
  label: string
  /** A sentence that says what the status means for the person; null for a status the screen has no sentence for. */
  sentence: string | null
}

/**
 * The exit workflow in plain English. HR's screen and this one see the same column in two spellings ("Notice Period" from HR's own status change,
 * "notice-period" from the model's constants), so both read here.
 */
const EXIT_STATUS: Record<string, StatusWords> = {
  initiated: { label: 'Submitted', sentence: 'HR has your resignation and will confirm the next steps.' },
  resignationsubmitted: { label: 'Submitted', sentence: 'HR has your resignation and will confirm the next steps.' },
  noticeperiod: { label: 'Serving notice', sentence: 'You are working your notice period.' },
  clearance: { label: 'Clearance', sentence: 'Each department confirms that you have handed back what you hold.' },
  exitinterview: { label: 'Exit interview', sentence: 'Your exit interview is the next step.' },
  awaitingfnf: { label: 'Final settlement', sentence: 'Your final settlement is being prepared.' },
  awaitingff: { label: 'Final settlement', sentence: 'Your final settlement is being prepared.' },
  closed: { label: 'Closed', sentence: 'Your exit is complete.' },
  cancelled: { label: 'Cancelled', sentence: 'This exit was cancelled. Your employment continues.' },
}

export function exitStatusWords(status?: string | null): StatusWords {
  return EXIT_STATUS[statusKey(status)] ?? { label: sentenceCase(status) || 'Not known', sentence: null }
}

/** An exit that is still in flight: not closed and not cancelled. */
export function isActiveExit(status?: string | null): boolean {
  const key = statusKey(status)
  return key !== 'closed' && key !== 'cancelled'
}

/* ------------------------------------------------------------------ *
 * Layout
 * ------------------------------------------------------------------ */

/** The title of a screen and one sentence under it. */
export function MyScreenHeader({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
    </header>
  )
}

/** A titled section of a screen. The heading names the region for people who move by headings. */
export function MySection({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const headingId = React.useId()
  return (
    <section aria-labelledby={headingId} className={cn('mt-8', className)}>
      <h2 id={headingId} className="text-base font-semibold text-foreground">
        {title}
      </h2>
      {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** Short facts as term and value, two columns when there is room. */
export function MyFacts({ facts }: { facts: Array<{ term: string; value: React.ReactNode }> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
      {facts.map((fact) => (
        <div key={fact.term}>
          <dt className="text-xs text-muted-foreground">{fact.term}</dt>
          <dd className="mt-0.5 text-sm text-foreground">{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** What a section says when there is nothing in it: what is missing and, when it helps, what happens next. */
export function MyEmpty({ title, hint, className }: { title: string; hint?: string; className?: string }) {
  return (
    <div className={cn('rounded-lg border border-dashed border-border px-4 py-4', className)}>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

/** Placeholder lines while a section loads. `label` is what a screen reader hears. */
export function MyLoading({ label, rows = 3, className }: { label: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={cn('space-y-2', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className={cn('h-5', index === rows - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  )
}

/**
 * A failure, told apart: a refusal explains itself and offers nothing to press (asking again cannot change the answer), a lost sign-in says to sign in again, and a
 * fault that a second try can fix shows the server's own words and "Retry".
 */
export function MyError({
  failure,
  what,
  onRetry,
  className,
}: {
  failure: MyTalentFailure
  /** What was being loaded, in lower case: "your onboarding". */
  what: string
  onRetry?: () => void
  className?: string
}) {
  const refused = failure.kind === 'refused'
  const canRetry = !refused && failure.kind !== 'session' && Boolean(onRetry)
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm',
        refused ? 'border-border bg-muted/30 text-foreground' : 'border-destructive/30 bg-destructive/5 text-foreground',
        className,
      )}
    >
      <span>{refused ? accessDeniedText(what) : failure.message}</span>
      {canRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  )
}

/**
 * A finished task, or a withdrawn resignation, stops being a button: the button that was pressed leaves the page and keyboard focus falls to the page behind (found by the
 * keyboard run of 23 Dec 2026). When that has happened, nothing has focus, and focus goes to the line that says what happened, so the next Tab carries on from there. Focus that
 * is somewhere real is never moved. `changed` is whatever the screen refreshes when the action is done (the tasks, the case), so the check is made after the refresh, not before.
 * Give the returned ref to MyNotice as `lineRef`.
 */
export function useFocusOnNoticeWhenFocusIsLost(notice: { tone: 'ok' | 'error'; message: string } | null, changed: unknown) {
  const line = React.useRef<HTMLParagraphElement>(null)
  React.useEffect(() => {
    if (notice?.tone !== 'ok' || typeof document === 'undefined') return
    const check = () => {
      const holder = document.activeElement
      // Focus is lost when nothing has it, or when what has it was taken off the page (the button that was pressed).
      if (!holder || holder === document.body || !holder.isConnected) line.current?.focus()
    }
    check()
    // A question that has just been answered keeps focus inside itself until its closing animation ends, so the first check can be too early: look once more after it.
    const later = window.setTimeout(check, 400)
    return () => window.clearTimeout(later)
  }, [notice, changed])
  return line
}

/**
 * A line that says something happened ("Marked complete: ..."). Always on the page, so a screen reader announces the change when the text arrives.
 * `lineRef` is for useFocusOnNoticeWhenFocusIsLost.
 */
export function MyNotice({ notice, lineRef }: { notice: { tone: 'ok' | 'error'; message: string } | null; lineRef?: React.Ref<HTMLParagraphElement> }) {
  return (
    <div aria-live="polite" className="mt-4 empty:hidden">
      {notice ? (
        <p
          ref={lineRef}
          tabIndex={-1}
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'rounded-lg border px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            notice.tone === 'ok' ? 'border-success/30 bg-success/5 text-foreground' : 'border-destructive/30 bg-destructive/5 text-foreground',
          )}
        >
          {notice.message}
        </p>
      ) : null}
    </div>
  )
}
