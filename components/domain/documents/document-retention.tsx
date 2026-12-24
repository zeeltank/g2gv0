import { Badge } from '@/components/ui/badge'
import { KEEPING_TIME_OVER, isKeepingTimeOver, keepUntilText, type RetentionFields } from '@/lib/documents/retention'
import { cn } from '@/lib/utils'

/**
 * The Document Library's two small signs of a keeping time, drawn the same way on every screen that lists documents (the cards, the table, the detail). Both read what the server put on the row
 * (see lib/documents/retention.ts) and draw nothing when it put nothing there: an organisation with no keeping time, and an older server, see the library exactly as it was.
 * Nothing is deleted and nobody is told: these are only notes so that a person can decide.
 */

/**
 * The small mark "Keeping time over" on a document the server says is past its keeping time. Nothing for any other document.
 * The words are in the normal text colour on purpose: the shared "warning" badge draws its words in the amber itself, and amber on its own pale tint measured 1.89 : 1 in a real browser
 * (axe-core, 24 Dec 2026) where 4.5 : 1 is the least that can be read. The amber stays on the border and the tint, so the mark still looks like a warning.
 */
export function KeepingTimeBadge({ row, className }: { row: RetentionFields; className?: string }) {
  if (!isKeepingTimeOver(row)) return null

  return (
    <Badge variant="warning" className={cn('whitespace-nowrap border-warning/60 text-foreground hover:text-foreground', className)} data-keeping-time-over="">
      {KEEPING_TIME_OVER}
    </Badge>
  )
}

/** The line "Keep until 1 Jan 2028" for a document the server gave a day for, with the mark beside it when its keeping time is over. Nothing when the server sent neither. */
export function KeepingTimeLine({ row, className }: { row: RetentionFields; className?: string }) {
  const until = keepUntilText(row)

  if (until === null && !isKeepingTimeOver(row)) return null

  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-sm text-foreground', className)} data-keeping-time="">
      {until !== null && <span>{until}</span>}
      <KeepingTimeBadge row={row} />
    </div>
  )
}
