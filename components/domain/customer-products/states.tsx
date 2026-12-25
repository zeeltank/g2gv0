'use client'

/** The few things every customer implementation screen says the same way: a chip, a saved-or-failed line, a section the role may not read, a wait. */

import { ShieldOff } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { CHIP_BASE, CHIP_TONE, NOTICE_TONE, type ChipTone, type NoticeTone } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'

export function Chip({ tone = 'neutral', children, className }: { tone?: ChipTone; children: React.ReactNode; className?: string }) {
  return <span className={cn(CHIP_BASE, CHIP_TONE[tone], className)}>{children}</span>
}

export interface NoticeValue {
  tone: NoticeTone
  text: string
}

/** Announced when it appears: an error at once, a success politely. */
export function Notice({ notice, children }: { notice: NoticeValue | null; children?: React.ReactNode }) {
  if (!notice) return null
  return (
    <div role={notice.tone === 'error' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm', NOTICE_TONE[notice.tone])}>
      <span className="min-w-0 break-words">{notice.text}</span>
      {children}
    </div>
  )
}

/** `heading` follows the page: 'h2' straight under a page title, 'h3' inside a section that has its own. */
export function NoRight({ title, body, heading: Heading = 'h3' }: { title: string; body: string; heading?: 'h2' | 'h3' }) {
  return (
    <section className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
      <ShieldOff className="mb-3 size-7 text-muted-foreground" aria-hidden="true" />
      <Heading className="text-base font-semibold text-foreground">{title}</Heading>
      <p className="mt-1 max-w-md text-pretty text-sm text-muted-foreground">{body}</p>
    </section>
  )
}

export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className="h-16 w-full" />)}
    </div>
  )
}
