'use client'

import { useId, useState } from 'react'
import { ChevronDown, CircleCheck, Lock, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ribbonOfHealth } from '@/lib/automation/clock-ribbon'
import { clockDetails, hostLine } from '@/lib/automation/clock-words'
import { ClockRibbon } from './ClockRibbon'
import { BUTTON_TOUCH, NOTE_TONE } from './look'
import { useClockHealth } from './use-clock-health'

/**
 * Is the clock that starts scheduled workflows running? One line, in the server's own words (its message already says who to ask when the answer is no).
 *
 * Three rules, because a strip that is wrong is worse than none:
 *  - It says "running" only when the server has just said so. While it waits it shows a grey bar, not a hopeful sentence, and when a look fails it says it could not check.
 *  - A clock that is late is a warning, and one that has stopped or never started is a prominent one that is announced to a screen reader; the icon repeats the words and
 *    never replaces them.
 *  - "Details" holds the numbers behind it (when it last ran, what is waiting, which servers run it) in words, so the line itself stays one line. They are measured on the
 *    server's clock and name a day in the organisation's zone.
 *
 * A failed look says what failed and nothing more than it knows. A session that has ended says so (and nothing is asked again); a refusal says so; only a look that could not
 * be made at all adds that scheduled workflows may not be starting, because only then is that a fair thing to wonder.
 */
export function ClockStrip({ className }: { className?: string }) {
  const clock = useClockHealth()
  const [open, setOpen] = useState(false)
  const detailsId = useId()

  if (clock.phase === 'loading') {
    return (
      <div role="status" aria-label="Checking the clock" className={className}>
        <Skeleton className="h-10 rounded-lg motion-reduce:animate-none" />
      </div>
    )
  }

  if (clock.phase === 'error' || !clock.health) {
    const about = clock.signedOut || clock.forbidden
    // The server's own words may end without a full stop ("Server Error"); our sentence follows, so it gets one.
    const said = (clock.error ?? 'We could not check whether the clock is running.').trim()

    // A refusal is not a fault: a calm tone and a lock, not the warning of a clock that may not be running.
    const RefusalIcon = clock.forbidden ? Lock : TriangleAlert

    return (
      <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm', clock.forbidden ? NOTE_TONE.info : NOTE_TONE.caution, className)}>
        <RefusalIcon className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <p className="min-w-0 flex-1 break-words">{/[.!?]$/.test(said) ? said : `${said}.`}{about ? '' : ' Scheduled workflows may not be starting.'}</p>
        {clock.signedOut
          ? <a href="/login" className={cn('inline-flex items-center rounded-lg border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50', BUTTON_TOUCH)}>Sign in again</a>
          : clock.forbidden ? null : <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} onClick={clock.retry}>Try again</Button>}
      </div>
    )
  }

  const { health, checkedAt } = clock
  // A clock that starts and fails is as stopped as one that does not start: nothing it is meant to start gets done. A slow clock (every 30 minutes, say) works, but late, so it is
  // a warning and not an alarm, and it is never drawn as "running" in the calm tone. The server decides all of this (S4-CLOCK-CONTRACT.md); an older server sends neither field and
  // the strip draws exactly what it always drew.
  const failing = health.problem === 'failing'
  const stopped = health.status === 'stopped' || health.status === 'never' || failing
  const late = health.status === 'late'
  const slow = health.rhythm === 'slow' && !stopped && !late
  const tone = stopped ? NOTE_TONE.error : late || slow ? NOTE_TONE.caution : NOTE_TONE.info
  const Icon = stopped || late || slow ? TriangleAlert : CircleCheck
  const now = checkedAt ?? new Date(0)
  // The organisation's own zone comes with the answer; an older server sends none, and then no day is named (clock-words.ts).
  const zone = health.zone ?? null
  // The last hour as a picture, from the same starts the sentence was written from; null from an older server.
  const ribbon = ribbonOfHealth(health, now)

  return (
    <div className={className}>
      <div role={stopped ? 'alert' : 'status'} className={cn('rounded-lg border px-3 text-sm', stopped ? 'py-3' : 'py-2', tone)}>
        <div className={cn('flex flex-wrap items-start gap-x-3 gap-y-2', stopped && 'font-medium')}>
          <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          {/* On a phone the sentence takes the whole row (less the icon) and "Details" wraps beneath it: beside the button it was squeezed into six short lines. */}
          <p className="min-w-0 flex-1 basis-[calc(100%-1.75rem)] break-words sm:basis-0">{health.message}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(BUTTON_TOUCH, 'font-normal max-sm:ml-7')}
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((value) => !value)}
          >
            Details
            <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
          </Button>
        </div>
        {ribbon && <ClockRibbon ribbon={ribbon} className="mt-2 sm:pl-7" />}
      </div>

      <div id={detailsId} hidden={!open} className="mt-2 space-y-3 rounded-lg border border-border bg-card p-4 text-sm">
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
          {clockDetails(health, now, zone).map((line) => (
            <div key={line.label} className="contents">
              <dt className="text-muted-foreground">{line.label}</dt>
              <dd className="text-foreground">{line.text}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">Servers that run it</h3>
          {health.hosts.length === 0
            ? <p className="text-muted-foreground">No server has reported yet.</p>
            : <ul className="space-y-1">{health.hosts.map((host) => <li key={host.host} className="break-words text-muted-foreground">{hostLine(host, now, zone)}</li>)}</ul>}
        </div>
      </div>
    </div>
  )
}
