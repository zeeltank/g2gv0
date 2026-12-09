'use client'

import React from 'react'
import { Bell, Check, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { DueInfo, DueTone } from '@/lib/lms/team-learning'
import type { ReminderEntry } from '@/hooks/use-team-learning'

/*
 * The small pieces every tab of Team Learning shares: the due phrase, the reminder button and the lines under it.
 *
 * The due phrase is the one signature of the screen. "Overdue 12 days", "Due in 3 days" and "Due 17 Dec" read the same in the people table, in Needs attention
 * and on a course in the drawer: a status dot, the phrase in tabular figures, and the calendar date underneath when the phrase does not already carry it.
 * Colour is never the only carrier of the meaning: the words say Overdue or Due.
 *
 * The status colours below are the ones the shared StatusBadge uses (a half mix with the page's text colour), which is what keeps small coloured text above 4.5:1 on a
 * card in both themes.
 */

const TONE_TEXT: Record<DueTone, string> = {
  overdue: 'font-medium text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]',
  soon: 'font-medium text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))] dark:text-warning',
  later: 'text-foreground',
  none: 'text-muted-foreground',
}

const TONE_DOT: Record<DueTone, string> = {
  overdue: 'bg-destructive',
  soon: 'bg-warning',
  later: 'bg-muted-foreground/50',
  none: 'bg-muted-foreground/30',
}

export function DuePhrase({ info, note, className }: { info: DueInfo; /** Said after the date, e.g. "2 overdue". */ note?: string; className?: string }) {
  // "Due 17 Dec" already carries its date; the other phrases get the calendar date underneath.
  const second = [info.tone !== 'later' ? info.dateLabel : null, note].filter((part): part is string => Boolean(part))

  return (
    <span className={cn('inline-flex flex-col', className)}>
      <span className={cn('inline-flex items-center gap-2 text-sm tabular-nums', TONE_TEXT[info.tone])}>
        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', TONE_DOT[info.tone])} />
        {info.phrase}
      </span>
      {second.length > 0 && <span className="pl-3.5 text-xs tabular-nums text-muted-foreground">{second.join(' · ')}</span>}
    </span>
  )
}

/** Text colour for a tone, for lines that are not the due phrase itself (the certificate line). */
export function toneText(tone: DueTone): string {
  return TONE_TEXT[tone]
}

/** Someone's name with the employee number and department under it. One shape in every list. */
export function PersonIdentity({
  name,
  employeeNo,
  department,
  className,
}: {
  name: string
  employeeNo: string | null
  department: string | null
  className?: string
}) {
  const meta = [employeeNo, department].filter((part): part is string => Boolean(part && part.trim()))

  return (
    <span className={cn('block min-w-0', className)}>
      <span className="block truncate text-sm font-medium text-foreground">{name}</span>
      {meta.length > 0 && <span className="block truncate text-xs text-muted-foreground">{meta.join(' · ')}</span>}
    </span>
  )
}

/**
 * The reminder button and what it turns into.
 *
 * idle and failed offer "Send reminder"; while the request is out it says "Sending"; once it is sent, or the server says the person was already reminded today
 * (429, which is not an error), it reads "Reminded" and stays in the tab order as a button that does nothing, so keyboard focus is not thrown to the page when
 * it changes. `label` names the thing reminded about for a screen reader ("Send reminder to Asha Menon about Fire safety").
 */
export function ReminderButton({
  entry,
  onSend,
  label,
  variant = 'outline',
  idleText = 'Send reminder',
  disabled = false,
  disabledReason,
  className,
}: {
  entry: ReminderEntry | undefined
  onSend: () => void
  label: string
  variant?: 'outline' | 'ghost' | 'default'
  idleText?: string
  /** Nothing to remind about. Explained in `disabledReason`, which is also the button's tooltip. */
  disabled?: boolean
  disabledReason?: string
  className?: string
}) {
  const state = entry?.state ?? 'idle'

  if (state === 'sent' || state === 'already') {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled="true"
        aria-label={`Reminded: ${label}`}
        className={cn('cursor-default text-muted-foreground hover:bg-background hover:text-muted-foreground', className)}
        onClick={(event) => event.preventDefault()}
      >
        <Check className="size-4 text-success" aria-hidden="true" />
        {state === 'already' ? 'Reminded today' : 'Reminded'}
      </Button>
    )
  }

  const sending = state === 'sending'

  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      className={className}
      aria-label={label}
      aria-busy={sending}
      aria-disabled={sending}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={() => {
        if (!sending) onSend()
      }}
    >
      {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Bell className="size-4" aria-hidden="true" />}
      {sending ? 'Sending' : idleText}
    </Button>
  )
}

/** The line under a reminder button when the server said something: already reminded, person gone, or a real failure. Nothing when all is well. */
export function ReminderNote({ entry, className }: { entry: ReminderEntry | undefined; className?: string }) {
  if (!entry || entry.state === 'sending') return null

  if (entry.state === 'sent') {
    return <p className={cn('text-xs text-muted-foreground', className)}>It shows in their notifications in the app. No e-mail is sent.</p>
  }

  return (
    <p
      className={cn(
        'text-xs',
        entry.state === 'already' ? 'text-muted-foreground' : 'text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]',
        className,
      )}
    >
      {entry.message}
    </p>
  )
}

/** A thin progress bar with its number read out to assistive technology. No animation: the figure is the content. */
export function ProgressLine({ value, label, tone = 'primary', className }: { value: number; label: string; tone?: 'primary' | 'success'; className?: string }) {
  const percent = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)))

  return (
    <span className={cn('flex items-center gap-3', className)}>
      <span
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <span className={cn('block h-full rounded-full', tone === 'success' ? 'bg-success' : 'bg-primary')} style={{ width: `${percent}%` }} />
      </span>
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{percent}%</span>
    </span>
  )
}

/** Rows of the right height while the first answer is on its way. */
export function RowsSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('divide-y divide-border/60', className)} aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
          <Skeleton className="h-8 w-28 shrink-0" />
        </div>
      ))}
    </div>
  )
}
