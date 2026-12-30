'use client'

/**
 * One post on the calendar: the story of the post in a glance. The logos of its accounts, the time, the first words and a status icon. A post that is only WANTED (a draft, one
 * waiting for approval, an approved one with no time yet) is a dashed outline with no fill; a post that is DECIDED (scheduled, publishing, published, failed, needs checking, removed) is a
 * tint with the same colours and the same text contrast as the status chip everywhere else in the module (a removed post is the neutral grey one).
 */
import { CircleDashed, Loader2, Play } from 'lucide-react'
import type { EventContentArg } from '@fullcalendar/core'
import { statusBadgeVariants } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import type { ChipAppearance, SocialEventProps } from '@/lib/social/calendar-model'
import { PlatformStack, STATUS_META } from './social-platform'

const FILLED: Record<Exclude<ChipAppearance, 'planned'>, Parameters<typeof statusBadgeVariants>[0]> = {
  scheduled: { variant: 'primary' },
  publishing: { variant: 'processing' },
  published: { variant: 'success' },
  failed: { variant: 'error' },
  needs_check: { variant: 'warning' },
  removed: { variant: 'inactive' },
}

/** The colour classes of a chip. Exported so the legend draws the very same thing. */
export function chipLook(appearance: ChipAppearance): string {
  if (appearance === 'planned') return 'border border-dashed border-muted-foreground/60 bg-card text-foreground hover:bg-muted/50'
  return cn(statusBadgeVariants(FILLED[appearance]), 'hover:brightness-95')
}

function Thumbnail({ media }: { media: NonNullable<SocialEventProps['media']> }) {
  if (media.kind === 'video') {
    return (
      <span className="hidden size-8 shrink-0 items-center justify-center rounded-md bg-foreground/10 @[9rem]:inline-flex" aria-hidden="true">
        <Play className="size-3.5" />
      </span>
    )
  }
  return <img src={media.url} alt="" loading="lazy" className="hidden size-8 shrink-0 rounded-md object-cover @[9rem]:block" />
}

export function SocialCalendarChip({ arg }: { arg: EventContentArg }) {
  const props = arg.event.extendedProps as SocialEventProps
  const meta = STATUS_META[props.status]
  const StatusIcon = props.moving ? Loader2 : meta.Icon
  const spin = props.moving || meta.spin
  const week = arg.view.type.startsWith('timeGrid')

  const logos = props.platforms.length > 0
    ? <PlatformStack platforms={props.platforms} className="shrink-0" />
    : <span className="inline-flex size-5 items-center justify-center text-muted-foreground" title="No account chosen yet"><CircleDashed className="size-4" aria-hidden="true" /></span>
  const statusIcon = <StatusIcon className={cn('size-3.5 shrink-0', spin && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />

  if (!week) {
    return (
      <div className={cn(chipLook(props.appearance), '@container flex h-6 w-full min-w-0 items-center gap-1.5 rounded-md px-1 py-0 text-xs font-normal transition-[filter,background-color] duration-150', props.moving && 'opacity-70')}>
        {logos}
        <span className="hidden shrink-0 tabular-nums @[11rem]:inline">{props.timeLabel}</span>
        <span className="min-w-0 flex-1 truncate">{props.excerpt}</span>
        {statusIcon}
      </div>
    )
  }

  return (
    <div className={cn(chipLook(props.appearance), '@container flex h-full w-full min-w-0 flex-col items-stretch gap-0.5 overflow-hidden whitespace-normal rounded-lg px-1.5 py-1 text-xs font-normal transition-[filter,background-color] duration-150', props.moving && 'opacity-70')}>
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="flex min-w-0 shrink overflow-hidden">{logos}</span>
        <span className="hidden min-w-0 flex-1 truncate tabular-nums @[7.5rem]:inline">{props.timeLabel}</span>
        <span className="ml-auto shrink-0">{statusIcon}</span>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-1.5">
        <p className="line-clamp-2 min-w-0 flex-1 self-start whitespace-normal break-words leading-snug">{props.excerpt}</p>
        {props.media && <Thumbnail media={props.media} />}
      </div>
    </div>
  )
}
