import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * A thin horizontal bar. Decorative on purpose: the number beside it carries the meaning, so the bar is hidden from assistive technology.
 * One height, one radius, one fill - the dashboard's bars all look alike so that only their length has to be read.
 */
export function Meter({ percent, className }: { percent: number; className?: string }) {
  const clamped = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
  // A bar that is not empty never disappears: 1% of a thin bar is invisible, so anything above zero gets a stub.
  const width = clamped > 0 ? Math.max(clamped, 2) : 0

  return (
    <div aria-hidden="true" className={cn('h-1.5 overflow-hidden rounded-full bg-muted', className)}>
      <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
    </div>
  )
}
