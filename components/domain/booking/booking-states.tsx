'use client'

import * as React from 'react'
import { CalendarX, Info, Link2Off, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BOOKING_INVALID_SENTENCE } from '@/lib/booking-api'
import { cn } from '@/lib/utils'
import { keepEmailTogether } from './keep-together'

/** The whole page, when nothing has arrived yet. The shapes of what will come, so nothing jumps when it does. */
export function BookingLoading() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading the times" className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-8 w-4/5 bg-border/60 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-3/5 bg-border/60 motion-reduce:animate-none" />
      </div>
      <div className="-mx-4 space-y-6 border-y border-border bg-card p-4 sm:mx-0 sm:rounded-xl sm:border sm:p-6">
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-[4.75rem] w-[4.75rem] shrink-0 bg-border/60 motion-reduce:animate-none" />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 min-[480px]:grid-cols-4 sm:grid-cols-5">
          {Array.from({ length: 9 }, (_, index) => (
            <Skeleton key={index} className="h-11 bg-border/60 motion-reduce:animate-none" />
          ))}
        </div>
      </div>
      <span className="sr-only">Loading the times</span>
    </div>
  )
}

/** A card with one icon, one heading and one or two plain sentences. The heading takes the place of the page's h1. */
function Message({ icon: Icon, title, children, className }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6', className)}>
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-brand-navy sm:text-2xl">{title}</h1>
      <div className="space-y-4 text-base text-muted-foreground">{children}</div>
    </section>
  )
}

/** Every link that cannot work (wrong, ended, the person has gone, unsubscribed) is this one card. It says nothing more, on purpose. */
export function LinkInvalid() {
  return (
    <Message icon={Link2Off} title="We could not open this page">
      <p>{BOOKING_INVALID_SENTENCE}</p>
    </Message>
  )
}

/** The page could not be loaded (no connection, a fault, too many tries). One sentence and a way to try again. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Message icon={WifiOff} title="We could not load the times">
      <p role="alert">{message}</p>
      <Button type="button" size="lg" onClick={onRetry} className="h-11 w-full sm:w-auto">
        Retry
      </Button>
    </Message>
  )
}

/** The days are fetched and none has a free time. */
export function NoFreeDays() {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <CalendarX className="size-5" aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold leading-tight text-brand-navy">No free times right now</h2>
      <p className="text-base text-muted-foreground">{keepEmailTogether('There are no free times in the next 14 days. Please reply to our e-mail and we will find a time.')}</p>
    </section>
  )
}

/**
 * A calm sentence above the picker ("That time was just taken. Here are the times that are still free."). It takes focus when it appears, so a screen reader says it and a keyboard
 * starts from it. `seq` makes the same sentence appear (and speak) again if it happens twice.
 */
export function Notice({ text, seq }: { text: string; seq: number }) {
  const ref = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    ref.current?.focus()
  }, [seq])

  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="flex items-start gap-3 rounded-lg border border-border bg-surface-muted p-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <p>{text}</p>
    </div>
  )
}

/** Shown above the picker while a person who already has a call looks for another time. */
export function ChangingNotice({ label, onKeep }: { label: string; onKeep: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-muted p-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-3">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          You have a call on {label}. A new time replaces it.
        </span>
      </p>
      <Button type="button" variant="outline" size="lg" onClick={onKeep} className="h-11 shrink-0 bg-card">
        Keep my call
      </Button>
    </div>
  )
}

/** What a screen reader is told when something changes that the eye sees but a reader would not notice. */
export function LiveRegion({ text }: { text: string }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {text}
    </div>
  )
}
