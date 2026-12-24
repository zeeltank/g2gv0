'use client'

import { useId } from 'react'
import { ArrowRight, CircleCheck, ListChecks } from 'lucide-react'

import { cn } from '@/lib/utils'
import { barShare, isUnfinished, progressFraction, progressOf, SCOPE_OF_TAB, unopenedCount } from '@/lib/onboarding-guide/guide'
import type { JourneySummary, OnboardingModule } from '@/services/onboarding-guide/types'
import { StatusBadge } from './onboarding-ui'

/**
 * The journeys on the central page, as the K12 onboarding home draws its modules: a card each (name, one line about it, "3 of 8" with a bar, what comes next) in a grid from 640px
 * up, and one native select below that, where a grid of eight cards would push the journey off the screen.
 *
 * A card chooses the journey on this same page (it is a button, not a link); the chosen card has the brand border. It is drawn only when there is more than one journey to
 * choose from, and never when the page is pinned to a module with `?module=`.
 */
export function ModuleCards({ journeys, tab, selected, onSelect }: {
  journeys: readonly JourneySummary[]
  tab: 'start' | 'setup'
  selected: OnboardingModule | null
  onSelect: (module: OnboardingModule) => void
}) {
  const labelId = useId()
  const selectId = useId()
  const unopened = unopenedCount(journeys)

  return (
    <div className="min-w-0">
      <div className="hidden sm:block">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <p id={labelId} className="text-sm font-medium text-foreground">Modules</p>
          {unopened > 0 && <p className="text-xs text-muted-foreground tabular-nums">{`${unopened} not opened yet`}</p>}
        </div>
        <nav aria-labelledby={labelId}>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {journeys.map((journey) => {
              const progress = progressOf(journey, tab)
              const isSelected = journey.module === selected
              const unfinished = isUnfinished(progress)
              // The next step is the person's first step still to do, on either tab: name it only when it is on THIS tab.
              const nextHere = unfinished && journey.next && journey.next.scope === SCOPE_OF_TAB[tab] ? journey.next.title : null

              return (
                <li key={journey.module}>
                  <button
                    type="button"
                    data-module={journey.module}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => onSelect(journey.module)}
                    className={cn(
                      'group flex h-full w-full touch-manipulation flex-col rounded-2xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected ? 'border-primary ring-1 ring-primary' : 'border-border',
                    )}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-foreground">{journey.title}</span>
                        {journey.blurb && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{journey.blurb}</span>}
                      </span>
                      {unfinished
                        ? <ListChecks className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        : <CircleCheck className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                    </span>

                    <span className="mt-3 block">
                      <span className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">Steps</span>
                        <span data-figure className="font-medium text-foreground tabular-nums">{progressFraction(progress)}</span>
                      </span>
                      <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(barShare(progress) * 100)}%` }} />
                      </span>
                    </span>

                    <span className="mt-3 flex items-end justify-between gap-2 border-t border-border pt-3">
                      <span className="min-w-0">
                        {unfinished
                          ? (
                              <>
                                <span className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{nextHere ? 'Next up' : 'To do'}</span>
                                <span className="block truncate text-xs text-foreground">{nextHere ?? `${progress.total - progress.done} left`}</span>
                              </>
                            )
                          : <StatusBadge visual="done" />}
                        {journey.isNew && <span className="mt-1 block text-xs text-muted-foreground">Not opened yet</span>}
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>

      <div className="sm:hidden">
        <label htmlFor={selectId} className="mb-1 block text-sm font-medium text-foreground">Module</label>
        <select
          id={selectId}
          name="module"
          value={selected ?? ''}
          onChange={(event) => onSelect(event.target.value as OnboardingModule)}
          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20"
        >
          {journeys.map((journey) => (
            <option key={journey.module} value={journey.module}>
              {`${journey.title}, ${progressFraction(progressOf(journey, tab))}${journey.isNew ? ', not opened yet' : ''}`}
            </option>
          ))}
        </select>
        {unopened > 0 && <p className="mt-1 text-xs text-muted-foreground tabular-nums">{`${unopened} not opened yet`}</p>}
      </div>
    </div>
  )
}
