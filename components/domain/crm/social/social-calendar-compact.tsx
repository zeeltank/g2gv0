'use client'

/**
 * The calendar on a phone: a small month where each day carries a few dots, and under it the posts of the day that is chosen. A phone cannot drag a chip across a grid, so moving
 * a post is done from its drawer; everything else (open a post, start one on a day) works the same.
 */
import { format, isSameDay, isSameMonth, isToday } from 'date-fns'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { chipTime, clickTimeForDay, dotsForDay, isPastDay, itemsOnDay, monthGrid, timeLead, type ChipAppearance } from '@/lib/social/calendar-model'
import { platformsInScope, type WorkspaceFilters } from '@/lib/social/workspace-filters'
import { postHeadline } from '@/lib/social/workspace-youtube'
import { PlatformStack, StatusChip } from './social-platform'
import type { SocialCalendarItem } from '@/services/social'

const WEEKDAYS = [['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'], ['Fri', 'Friday'], ['Sat', 'Saturday'], ['Sun', 'Sunday']] as const

const DOT: Record<ChipAppearance, string> = {
  planned: 'border border-muted-foreground bg-transparent',
  scheduled: 'bg-primary',
  publishing: 'bg-primary',
  published: 'bg-success',
  failed: 'bg-destructive',
  needs_check: 'bg-warning',
  removed: 'bg-muted-foreground/50',
}

interface Props {
  anchor: Date
  items: readonly SocialCalendarItem[]
  filters: Pick<WorkspaceFilters, 'platforms' | 'connectorIds'>
  now: Date
  selectedDay: Date
  onSelectDay: (day: Date) => void
  onOpenPost: (postId: number, opener: Element | null) => void
  onCreateAt: (at: Date) => void
}

export function SocialCalendarCompact({ anchor, items, filters, now, selectedDay, onSelectDay, onOpenPost, onCreateAt }: Props) {
  const days = monthGrid(anchor)
  const dayItems = itemsOnDay(items, selectedDay)
  const createAt = clickTimeForDay(selectedDay, now)

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-1.5" role="group" aria-label={`Days of ${format(anchor, 'MMMM yyyy')}`}>
        <div className="grid grid-cols-7 text-center">
          {WEEKDAYS.map(([short, long]) => (
            <span key={short} className="py-1.5 text-xs font-medium text-muted-foreground" title={long}>
              <span aria-hidden="true">{short.slice(0, 1)}</span>
              <span className="sr-only">{long}</span>
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {days.map((day) => {
            const { appearances, extra } = dotsForDay(items, day)
            const selected = isSameDay(day, selectedDay)
            const other = !isSameMonth(day, anchor)
            const over = isPastDay(day, now)
            return (
              <button
                key={day.toISOString()}
                type="button"
                aria-pressed={selected}
                aria-label={`${format(day, 'EEEE d MMMM')}${appearances.length > 0 ? `, ${appearances.length + extra} ${appearances.length + extra === 1 ? 'post' : 'posts'}` : ''}${isToday(day) ? ', today' : ''}`}
                onClick={() => onSelectDay(day)}
                className={cn(
                  'flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border border-transparent text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  selected ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-accent',
                  (other || over) && !selected && 'text-muted-foreground',
                  other && 'opacity-60',
                )}
              >
                <span className={cn('inline-flex size-6 items-center justify-center rounded-full', isToday(day) && 'bg-primary font-semibold text-primary-foreground')}>{format(day, 'd')}</span>
                <span className="flex h-3 items-center gap-0.5" aria-hidden="true">
                  {appearances.map((appearance, index) => <span key={index} className={cn('size-1.5 rounded-full', DOT[appearance])} />)}
                  {extra > 0 && <span className="text-xs leading-none text-muted-foreground">+{extra}</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <section aria-label={`Posts on ${format(selectedDay, 'EEEE d MMMM')}`} className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">{format(selectedDay, 'EEEE d MMMM')}</h3>
        {dayItems.length === 0 ? (
          <p className="text-sm text-muted-foreground">{isPastDay(selectedDay, now) ? 'Nothing was planned for this day.' : 'Nothing planned for this day yet.'}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {dayItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-social-post-id={item.id}
                  onClick={(event) => onOpenPost(item.id, event.currentTarget)}
                  className="flex min-h-14 w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
                >
                  <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{chipTime(new Date(item.at))}</span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="line-clamp-2 block text-sm text-foreground">{postHeadline(item, 140)}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <PlatformStack platforms={platformsInScope(item.targets, filters)} />
                      <StatusChip status={item.status} size="sm" />
                      <span className="text-xs text-muted-foreground">{timeLead(item.status, item.at_kind)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {createAt ? (
          <Button type="button" variant="outline" size="lg" className="h-11 w-full" onClick={() => onCreateAt(createAt)}>
            <Plus className="size-4" />
            New post for {format(selectedDay, 'EEE d MMM')}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">This day has passed, so a new post cannot start here.</p>
        )}
      </section>
    </div>
  )
}
