'use client'

import { cn } from '@/lib/utils'
import { usePriorityText } from './priority-labels'

const styles: Record<string, string> = {
  low: 'border-success/30 bg-success/10 text-green-700 dark:text-green-300',
  medium: 'border-warning/40 bg-warning/10 text-amber-700 dark:text-amber-300',
  high: 'border-destructive/35 bg-destructive/10 text-red-700 dark:text-red-300',
  critical: 'border-purple-800/40 bg-purple-950/15 text-purple-800 dark:text-purple-300',
  urgent: 'border-purple-800/40 bg-purple-950/15 text-purple-800 dark:text-purple-300',
}

/**
 * A priority as a coloured pill. `priority` is the stored KEY: the colour follows it (lower-cased), and the pill prints the organisation's word for it (a renamed Urgent shows as its new
 * word, in Urgent's colour). `label` overrides the word to print, for a list that is not the task priorities (a support ticket's own words) and so must be shown as it was stored.
 */
export function PriorityBadge({ priority, label, className }: { priority?: string | null; label?: string; className?: string }) {
  const word = usePriorityText(priority)

  if (!priority) return <span className="text-muted-foreground">—</span>
  const key = priority.trim().toLowerCase()
  return <span className={cn(
    'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold capitalize leading-none',
    styles[key] ?? 'border-border bg-muted text-muted-foreground',
    className,
  )}>{label ?? word}</span>
}
