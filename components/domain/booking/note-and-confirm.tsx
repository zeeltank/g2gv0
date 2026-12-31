'use client'

import * as React from 'react'
import { CircleAlert, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { BOOKING_NOTE_MAX } from '@/lib/booking-api'

/** An optional note for whoever takes the call. At most 500 characters; the counter says how many are left to type. */
export function NoteField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = React.useId()
  const countId = `${id}-count`

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-base font-semibold text-brand-navy">
        Anything we should know? <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <Textarea
        id={id}
        name="note"
        value={value}
        onChange={(event) => onChange(event.target.value.slice(0, BOOKING_NOTE_MAX))}
        maxLength={BOOKING_NOTE_MAX}
        rows={3}
        autoComplete="off"
        placeholder="For example, the best way to reach you, or what you would like to talk about."
        aria-describedby={countId}
        className="min-h-24 text-base"
      />
      <div className="flex items-start justify-between gap-4 text-xs text-muted-foreground">
        <span>You can change or cancel afterwards.</span>
        <span id={countId} className="shrink-0 tabular-nums">
          {value.length} of {BOOKING_NOTE_MAX}
        </span>
      </div>
    </div>
  )
}

/**
 * The Book button, pinned to the bottom of the screen while the person is still looking at times (so a long day never hides it), and sitting at the foot of the card once they have scrolled
 * to it. It names what pressing it does. Whatever went wrong is said right above it, and nothing the person typed is lost.
 */
export function ConfirmBar({ label, busy, problem, onConfirm }: { label: string; busy: boolean; problem: string | null; onConfirm: () => void }) {
  return (
    <div className="sticky bottom-0 z-10 space-y-2 border-t border-border bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
      {problem ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-foreground">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{problem}</span>
        </p>
      ) : null}
      <Button type="button" size="lg" onClick={onConfirm} disabled={busy} aria-busy={busy} className="h-12 w-full text-base">
        {busy ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : null}
        {busy ? 'Booking' : label}
      </Button>
    </div>
  )
}
