import { Infinity as InfinityIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ONGOING_DESCRIPTION, ONGOING_LABEL, ONGOING_SR_SUFFIX } from '@/lib/task/ongoing-display'

/**
 * "Ongoing": the word where a due date would be, for a standing responsibility (CONTRACT C10.6).
 *
 * One badge on every screen, so a responsibility reads the same in My Tasks, the Dashboard, the Calendar and the task panel, and is never mistaken for a task whose date somebody
 * forgot. The visible word is short; a screen reader is told the whole sentence (the visible word plus the rest of it), and the tooltip says the same for a mouse. The colour backs
 * the word up and carries nothing alone.
 */
export function OngoingBadge({ className }: { className?: string }) {
  return (
    <span
      title={ONGOING_DESCRIPTION}
      className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 text-xs font-medium leading-none text-foreground', className)}
    >
      <InfinityIcon className="size-3 text-primary" aria-hidden="true" />
      {ONGOING_LABEL}
      <span className="sr-only">{ONGOING_SR_SUFFIX}</span>
    </span>
  )
}
