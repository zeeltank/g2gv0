'use client'

import { ArrowRight, CheckCheck, Lock } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { JourneySummary } from '@/services/onboarding-guide/types'

/**
 * The end of the road: the pill the ribbon's last step points into, in the shape of K12's "Go Live" node.
 *
 * It has three states and only the last one is a button:
 *  - locked, while a step is still to do: "n left", with a lock. Always drawn, because a road should show where it ends.
 *  - done with another journey still to do: "Next: Sales and marketing", a button that opens that journey.
 *  - done with nothing else to do: "All done", plain text. There is nothing to press, so nothing is a button.
 * Where K12's pill opens a dashboard, this one only ever leads somewhere the guide itself has: another journey.
 *
 * `height` is the ribbon's band thickness, so the pill always matches the chevrons beside it.
 */
export function JourneyFinish({ remaining, next, pointsLeft, height, onOpenNext }: {
  /** Steps still to do (skipped steps are not counted). */
  remaining: number
  /** The next journey with something left, offered when this one is finished. */
  next: JourneySummary | null
  pointsLeft: boolean
  height: number
  onOpenNext: (module: JourneySummary['module']) => void
}) {
  const unlocked = remaining === 0
  const classes = cn(
    'relative z-[2] inline-flex items-center gap-2.5 rounded-full border whitespace-nowrap transition-[transform,box-shadow] duration-200 motion-reduce:transition-none',
    pointsLeft ? 'flex-row-reverse pr-1.5 pl-[1.125rem]' : 'pr-[1.125rem] pl-1.5',
    unlocked
      ? 'border-transparent text-white shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_20px_-8px_rgba(109,40,217,0.65)]'
      : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  )
  const fill = unlocked ? { backgroundImage: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 55%, #5b21b6 100%)' } : undefined
  const badge = cn('flex size-9 flex-none items-center justify-center rounded-full', unlocked ? 'bg-white/20 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300')
  const label = 'text-sm leading-none font-semibold tracking-tight'

  if (!unlocked) {
    return (
      <div data-finish="locked" role="status" style={{ height, ...fill }} className={classes}>
        <span className={badge} aria-hidden="true"><Lock className="size-4" /></span>
        <span className={cn(label, 'tabular-nums')}>{`${remaining} left`}</span>
      </div>
    )
  }

  if (next) {
    return (
      <button
        type="button"
        data-finish="next"
        onClick={() => onOpenNext(next.module)}
        style={{ height, ...fill }}
        className={cn(classes, 'cursor-pointer touch-manipulation hover:-translate-y-px hover:shadow-[0_1px_2px_rgba(15,23,42,0.06),0_12px_26px_-8px_rgba(109,40,217,0.75)] active:translate-y-0 active:scale-[0.98] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary')}
      >
        <span className={badge} aria-hidden="true"><ArrowRight className="size-4" /></span>
        <span className={label}>{`Next: ${next.title}`}</span>
      </button>
    )
  }

  return (
    <div data-finish="done" role="status" style={{ height, ...fill }} className={classes}>
      <span className={badge} aria-hidden="true"><CheckCheck className="size-4" /></span>
      <span className={label}>All done</span>
    </div>
  )
}
