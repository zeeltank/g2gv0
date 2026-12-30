import { cn } from '@/lib/utils'
import type { AutomationRow } from '@/lib/platform/automations'

/**
 * How the last seven days went, as one short bar beside the sentence that says it: the share of runs that were done (the theme's primary), failed (destructive) and the rest (muted).
 * It is a picture of the same three numbers the sentence gives, so it is hidden from a screen reader (the sentence is read) and draws nothing for a workflow that has not run.
 */
export function WeekBar({ runs, className }: { runs: AutomationRow['runs_7d']; className?: string }) {
  const total = runs.done + runs.failed + runs.other
  if (total <= 0) return null
  const share = (n: number) => `${(n / total) * 100}%`

  return (
    <span aria-hidden="true" data-week-bar className={cn('inline-flex h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted', className)}>
      <span className="h-full bg-primary" style={{ width: share(runs.done) }} />
      <span className="h-full bg-destructive" style={{ width: share(runs.failed) }} />
      <span className="h-full bg-muted-foreground/50" style={{ width: share(runs.other) }} />
    </span>
  )
}
