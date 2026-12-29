'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link2, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { cutLines, initialOf, linkCard } from '@/lib/social/composer-preview'
import { formatWhen } from './social-platform'

/** What a preview draws: the post as the network will receive it. */
export interface PreviewPost {
  /** The name of the account the preview speaks for. */
  accountName: string
  /** The words as the network gets them (for Instagram, and for the others once a file is attached, the link is at the end). */
  text: string
  /** The link, when it is shown as a card under the words (text-only posts on Facebook and LinkedIn). */
  card: string
  media: { kind: 'image' | 'video'; url: string; /** A video's length in milliseconds, when it is known (YouTube shows it on the frame). */ durationMs?: number | null } | null
  /** The time it goes out; null = as soon as it is sent. */
  when: Date | null
  /** The video's title (YouTube). */
  title?: string
}

export function previewTime(when: Date | null): string {
  return when ? formatWhen(when) : 'Just now'
}

/** The round (or, for a company page, square) avatar with the first letter of the account. */
export function PreviewAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center bg-muted text-sm font-semibold text-foreground', className)}>
      {initialOf(name)}
    </span>
  )
}

/** The mark every network puts on a video that is not playing. */
export function PlayBadge() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
      <span className="grid size-14 place-items-center rounded-full bg-foreground/70 text-background">
        <Play className="size-6 translate-x-0.5 fill-current" />
      </span>
    </span>
  )
}

/** The file of the post, drawn the way a feed shows it: a photo as it is, or the first frame of a video with a play mark. `frameClass` sets the shape the network uses. */
export function PreviewMedia({ media, frameClass, label }: { media: NonNullable<PreviewPost['media']>; frameClass: string; label: string }) {
  return (
    <div className={cn('relative w-full overflow-hidden bg-muted', frameClass)}>
      {media.kind === 'image' ? (
        <img src={media.url} alt={label} className="size-full object-cover" />
      ) : (
        <>
          <video src={`${media.url}#t=0.1`} preload="metadata" muted playsInline aria-label={label} className="pointer-events-none size-full bg-foreground/90 object-cover" />
          <PlayBadge />
        </>
      )}
    </div>
  )
}

/** The card a network builds under a link post. The title and picture come from the page itself, which is not asked here, so it shows the site and a title made from the address. */
export function PreviewLinkCard({ url, className }: { url: string; className?: string }) {
  const card = linkCard(url)
  if (!card) return null
  return (
    <div className={cn('overflow-hidden border border-border', className)}>
      <div aria-hidden="true" className="grid aspect-[1.91/1] w-full place-items-center bg-muted text-muted-foreground">
        <Link2 className="size-8" />
      </div>
      <div className="space-y-0.5 bg-muted/40 px-3 py-2">
        <p className="truncate text-xs text-muted-foreground">{card.host}</p>
        <p className="line-clamp-2 text-sm font-semibold text-foreground">{card.title}</p>
      </div>
    </div>
  )
}

/** A stand-in for the like, comment and share row: it draws the row, it does nothing. */
export function FakeActions({ items, className }: { items: { Icon: typeof Play; label: string }[]; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('flex items-center text-muted-foreground', className)}>
      {items.map(({ Icon, label }) => (
        <span key={label} className="flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-medium">
          <Icon className="size-4" />
          {label}
        </span>
      ))}
    </div>
  )
}

/** How many characters of this text fit on one line at the width it is drawn: the width of the box over about half the size of the type. */
function usePerLine(box: RefObject<HTMLElement | null>): number {
  const [perLine, setPerLine] = useState(58)
  useEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const size = parseFloat(getComputedStyle(element).fontSize) || 15
      if (element.clientWidth > 0) setPerLine(Math.max(20, Math.floor(element.clientWidth / (size * 0.52))))
    }
    const frame = requestAnimationFrame(measure)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [box])
  return perLine
}

/**
 * Words cut after a number of lines, the way the network does it: the text stops and its own "see more" follows the last words, inline. The button opens the whole text (and a "see less"
 * closes it again). `lead` is what comes before the button ("… " on Facebook).
 */
export function ClampedText({ text, lines, lead, moreLabel, className }: { text: string; lines: number; lead: string; moreLabel: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const perLine = usePerLine(box)
  const cut = cutLines(text, lines, perLine)
  const showAll = open || !cut.cut
  const button = 'rounded-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50'
  return (
    <div ref={box} className={className}>
      <p className="whitespace-pre-wrap break-words">
        {showAll ? text : cut.shown}
        {!showAll && <>{lead}<button type="button" aria-expanded={false} onClick={() => setOpen(true)} className={button}>{moreLabel}</button></>}
        {open && cut.cut && <>{' '}<button type="button" aria-expanded onClick={() => setOpen(false)} className={button}>See less</button></>}
      </p>
    </div>
  )
}

/** The empty words of a new post: a quiet line, so the card is not a header with nothing under it. */
export function EmptyWords({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>
}
