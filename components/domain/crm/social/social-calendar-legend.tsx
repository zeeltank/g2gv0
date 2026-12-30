'use client'

/**
 * The key under the calendar: the colours of the chips, and the one thing that is not a colour (a dashed outline means "wanted, not scheduled yet"). It can be hidden and brought back,
 * and it says in one line what a click and a drag do, so the calendar explains itself.
 */
import { Info, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ChipAppearance } from '@/lib/social/calendar-model'
import { chipLook } from './social-calendar-chip'
import { STATUS_META } from './social-platform'
import type { SocialStatus } from '@/services/social'

const KEY: { appearance: ChipAppearance; status: SocialStatus; label: string }[] = [
  { appearance: 'planned', status: 'draft', label: 'Planned: not scheduled yet' },
  { appearance: 'scheduled', status: 'scheduled', label: 'Scheduled' },
  { appearance: 'published', status: 'published', label: 'Published' },
  { appearance: 'failed', status: 'failed', label: 'Failed' },
  { appearance: 'needs_check', status: 'needs_check', label: 'Needs checking' },
  { appearance: 'removed', status: 'removed', label: 'Removed' },
]

export function SocialCalendarLegend({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!open) {
    return (
      <div className="flex">
        <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground max-sm:h-10" onClick={() => onOpenChange(true)}>
          <Info className="size-3.5" />
          Show the key
        </Button>
      </div>
    )
  }
  return (
    <section aria-label="What the colours mean" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <ul className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {KEY.map(({ appearance, status, label }) => {
          const { Icon } = STATUS_META[status]
          return (
            <li key={appearance} className={cn('inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 text-xs font-normal', chipLook(appearance))}>
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </li>
          )
        })}
      </ul>
      <p className="max-sm:hidden">Click an empty day to start a post. Drag a post to move it.</p>
      <Button type="button" variant="ghost" size="icon-sm" className="ml-auto text-muted-foreground max-sm:size-10" aria-label="Hide the key" onClick={() => onOpenChange(false)}>
        <X className="size-4" />
      </Button>
    </section>
  )
}
