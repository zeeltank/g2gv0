import { cn } from '@/lib/utils'
import type { Ribbon, Slot } from '@/lib/automation/clock-ribbon'

/**
 * The one-hour picture of the clock (lib/automation/clock-ribbon.ts): sixty marks, one per minute. The height says how the start went as well as the colour: a failed start is the
 * tallest, one that went well is tall, one skipped on purpose is short, and no start is a thin line. The caption below says the same in words, and the picture as a whole is one
 * image with that sentence as its name, so a screen reader hears one sentence and not sixty marks.
 *
 * Colours are the theme's own (`--primary` for a start that went well, `--destructive` for one that failed); nothing here has a colour of its own.
 */
const MARK: Record<Slot, string> = {
  empty: 'h-1 bg-muted',
  skipped: 'h-3 bg-muted-foreground/50',
  ok: 'h-5 bg-primary',
  failed: 'h-6 bg-destructive',
}

export function ClockRibbon({ ribbon, className }: { ribbon: Ribbon; className?: string }) {
  return (
    <figure className={cn('space-y-1', className)}>
      <div role="img" aria-label={`The last hour, one mark for each minute. ${ribbon.caption}`} className="flex h-6 items-end gap-px">
        {ribbon.slots.map((slot, index) => <span key={index} aria-hidden="true" className={cn('min-w-px flex-1 rounded-sm', MARK[slot])} />)}
      </div>
      {/* The picture's own name already says all of this, so a screen reader would hear it twice; and the strip is a live region, so a count that changes every minute here would be read out every minute. */}
      <figcaption aria-hidden="true" className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>An hour ago</span>
        {/* On a phone the sentence has a line of its own under "An hour ago ... Now", so "Now" never wraps away from its end of the picture. */}
        <span className="order-last basis-full text-center sm:order-none sm:basis-auto">{ribbon.caption}</span>
        <span>Now</span>
      </figcaption>
    </figure>
  )
}
