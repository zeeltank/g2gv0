'use client'

import type { CSSProperties, ReactNode } from 'react'
import { CircleCheck, CircleDashed, CircleDot, Hourglass, SkipForward, type LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { barShare, progressSentence } from '@/lib/onboarding-guide/guide'
import type { JourneyStep, OnboardingProgress } from '@/services/onboarding-guide/types'

/**
 * The look of the Onboarding screen: the status vocabulary, the progress meter, the panel and the legend, in the language of the K12 onboarding screen (rounded cards on a
 * quiet border, one violet brand colour, a ribbon of coloured steps).
 *
 * The server knows four statuses (`done`, `todo`, `waiting`, `skipped`). The screen draws five: the first step still to do is `next`, so a person's eye goes to one place.
 * `next` is a way of drawing, never a status: it is worked out here from the list on screen, and the server's word for that step stays `todo`.
 *
 * Status is never carried by colour alone: every state pairs a colour with its own icon and a written label (the ribbon, the stacked list, the badge and the legend all do).
 */
export type Visual = 'done' | 'next' | 'todo' | 'waiting' | 'skipped'

/** How a step is drawn: the first step still to do is `next`, every other step is drawn as the server's status says. */
export const visualOf = (status: JourneyStep['status'], isNext: boolean): Visual => (status === 'todo' && isNext ? 'next' : status)

/**
 * The K12 violet, for this screen only: the product's own primary and ring tokens are overridden on the wrapper, so every `bg-primary`, `text-primary` and focus ring below it
 * follows (in light and dark) and nothing outside the Onboarding page changes. Spread it into `style` on the outermost element of each Onboarding block.
 */
export const THEME_STYLE = { '--primary': 'hsl(262 83% 58%)', '--ring': 'hsl(262 83% 58%)' } as CSSProperties

/**
 * The colour of a ribbon segment (and of the numbered disc in the stacked list) for each way a step is drawn. Text on every fill is at least 4.5:1: white on the 700 and 800
 * greens, indigos and slates, dark ink on the light slate and the amber.
 */
const FILL: Record<Visual, { from: string; to: string; ink: string }> = {
  done: { from: '#047857', to: '#065f46', ink: '#ffffff' },
  next: { from: '#4f46e5', to: '#4338ca', ink: '#ffffff' },
  todo: { from: '#cbd5e1', to: '#94a3b8', ink: '#0f172a' },
  waiting: { from: '#fbbf24', to: '#f59e0b', ink: '#451a03' },
  skipped: { from: '#64748b', to: '#475569', ink: '#ffffff' },
}

/** The gradient follows the direction of travel: a lane that runs right-to-left is mirrored without mirroring the words. */
export const fillStyle = (visual: Visual, reverse: boolean): CSSProperties => ({
  backgroundImage: `linear-gradient(${reverse ? 'to left' : 'to right'}, ${FILL[visual].from}, ${FILL[visual].to})`,
  color: FILL[visual].ink,
})

export const VISUAL_ORDER: readonly Visual[] = ['done', 'next', 'todo', 'waiting', 'skipped']

export const VISUAL_META: Record<Visual, { label: string; icon: LucideIcon; badge: string; dot: string }> = {
  done: {
    label: 'Done',
    icon: CircleCheck,
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
    dot: 'bg-emerald-600',
  },
  next: {
    label: 'Next',
    icon: CircleDot,
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-400/40 dark:bg-indigo-500/10 dark:text-indigo-300',
    dot: 'bg-indigo-600',
  },
  todo: {
    label: 'To do',
    icon: CircleDashed,
    badge: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
  waiting: {
    label: 'Waiting',
    icon: Hourglass,
    badge: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  skipped: {
    label: 'Skipped',
    icon: SkipForward,
    badge: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-500',
  },
}

/** A status as a small outlined badge: icon and words together. `text` overrides the words (a waiting step says what it waits on). */
export function StatusBadge({ visual, text }: { visual: Visual; text?: string }) {
  const meta = VISUAL_META[visual]
  const Icon = meta.icon

  return (
    <span data-badge={visual} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', meta.badge)}>
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      {text ?? meta.label}
    </span>
  )
}

/**
 * "3 of 8 done" above a thin bar. The sentence is the figure (`progressSentence`: skipped steps named apart, never folded in); there is no percentage, because the contract gives
 * counts and a percentage of a count that leaves skipped steps out would say more than the server does.
 */
export function ProgressMeter({ progress, label }: { progress: OnboardingProgress; label?: string }) {
  const done = Math.min(progress.done, progress.total)

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
        {label ? <span className="text-muted-foreground">{label}</span> : <span />}
        <span aria-live="polite" aria-atomic="true" data-progress className="font-medium text-foreground tabular-nums">{progressSentence(progress)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label ?? 'Progress'}
        aria-valuemin={0}
        aria-valuemax={Math.max(progress.total, 1)}
        aria-valuenow={done}
        aria-valuetext={progressSentence(progress)}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.round(barShare(progress) * 100)}%` }} />
      </div>
    </div>
  )
}

/** The five ways a step is drawn, each with its dot, so the ribbon can be read without guessing. */
export function OnboardingLegend() {
  return (
    <ul aria-label="What the colours mean" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {VISUAL_ORDER.map((visual) => (
        <li key={visual} data-legend={visual} className="flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-full', VISUAL_META[visual].dot)} aria-hidden="true" />
          {VISUAL_META[visual].label}
        </li>
      ))}
    </ul>
  )
}

/** The card every block of the screen sits in: a heading line and a body. */
export function OnboardingPanel({ title, description, action, children, className, headingId }: {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  headingId?: string
}) {
  return (
    <section className={cn('rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && <h2 id={headingId} className="text-base font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
