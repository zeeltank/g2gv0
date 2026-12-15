'use client'

import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'

import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { clockLine, stripNotices, type StripTone } from '@/lib/communication/strip'
import type { CommunicationOverview } from '@/lib/communication/types'
import { cn } from '@/lib/utils'

import type { LoadState } from './use-load'

const TONE_ICON: Record<StripTone, typeof CheckCircle2> = { good: CheckCircle2, warn: AlertTriangle, bad: XCircle }
const TONE_TEXT: Record<StripTone, string> = {
  good: 'text-foreground',
  warn: 'text-foreground',
  bad: 'text-destructive',
}

/**
 * The strip above the tabs: whether the delivery clock is running, and a banner when the safety floor is enforcing or the organisation is not live.
 *
 * Every sentence is the API's own. The clock is announced politely (`role="status"`) so a screen reader hears it change without being interrupted.
 *
 * The page reads the overview once and hands it over, because the same answer also decides whether the person may be on the page at all.
 */
export function CommunicationStrip({ overview }: { overview: LoadState<CommunicationOverview> }) {
  if (overview.loading && !overview.data) return <Skeleton className="h-16 w-full" />

  if (!overview.data) {
    return (
      <ErrorState
        className="py-6"
        title="The delivery status could not be loaded"
        description={overview.error ?? 'Check your connection and try again.'}
        retry={overview.reload}
      />
    )
  }

  const clock = clockLine(overview.data)
  const notices = stripNotices(overview.data)
  const ClockIcon = TONE_ICON[clock.tone]

  return (
    <div className="space-y-2">
      <p role="status" className={cn('flex items-start gap-2 text-sm', TONE_TEXT[clock.tone])}>
        <ClockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{clock.text}</span>
      </p>
      {notices.map((notice) => (
        <p key={notice.id} className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>{notice.text}</span>
        </p>
      ))}
      {overview.error && <p className="text-xs text-muted-foreground">The status could not be refreshed. What is shown may be out of date.</p>}
    </div>
  )
}
