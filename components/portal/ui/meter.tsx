import type { StepState } from '@/lib/portal/types'
import { cn } from '@/lib/utils'

const SEGMENT: Record<StepState, string> = {
  done: 'bg-primary',
  in_progress: 'bg-primary/30 ring-1 ring-inset ring-primary',
  on_hold: 'bg-warning/40 ring-1 ring-inset ring-warning',
  upcoming: 'bg-[var(--chart-track)]',
}

/**
 * One segment per setup step. The bar is a picture of the sentence under it, so it is hidden from screen
 * readers and nothing depends on telling its colours apart.
 */
export function StepMeter({ done, total, states }: { done: number; total: number; states?: StepState[] }) {
  if (!total) return null
  const segments = states?.length
    ? states
    : Array.from({ length: total }, (_, index): StepState => (index < done ? 'done' : 'upcoming'))

  return (
    <div className="space-y-1.5">
      {segments.length > 24 ? (
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[var(--chart-track)]">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((done / total) * 100)}%` }} />
        </div>
      ) : (
        <div aria-hidden="true" className="flex gap-1">
          {segments.map((state, index) => (
            <span key={index} className={cn('h-2 flex-1 rounded-full', SEGMENT[state] ?? SEGMENT.upcoming)} />
          ))}
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">
          {done} of {total}
        </span>{' '}
        steps done
      </p>
    </div>
  )
}
