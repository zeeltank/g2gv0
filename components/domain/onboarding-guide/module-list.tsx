'use client'

import { useId } from 'react'

import { cn } from '@/lib/utils'
import { barShare, progressFraction, progressOf, unopenedCount } from '@/lib/onboarding-guide/guide'
import type { JourneySummary, OnboardingModule } from '@/services/onboarding-guide/types'

/**
 * The journeys on the central page: a list on the left (name, "3 of 8", a thin bar, "Not opened yet" as plain text) from 640px up, and one select below that.
 * Both are in the page and the stylesheet shows one; the select is a native one, so a phone gets its own picker.
 *
 * It is drawn only when there is more than one journey to choose from, and never when the page is pinned to a module with `?module=`.
 */
export function ModuleList({ journeys, tab, selected, onSelect }: {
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
        <p id={labelId} className="mb-1 px-2 text-sm font-medium text-foreground">Modules</p>
        {unopened > 0 && <p className="mb-2 px-2 text-xs text-muted-foreground tabular-nums">{`${unopened} not opened yet`}</p>}
        <nav aria-labelledby={labelId}>
          <ul className="flex flex-col gap-1">
            {journeys.map((journey) => {
              const progress = progressOf(journey, tab)
              const isSelected = journey.module === selected

              return (
                <li key={journey.module}>
                  <button
                    type="button"
                    data-module={journey.module}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => onSelect(journey.module)}
                    className={cn(
                      'flex min-h-12 w-full touch-manipulation flex-col justify-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected && 'bg-muted',
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn('min-w-0 truncate text-sm text-foreground', isSelected && 'font-medium')}>{journey.title}</span>
                      <span data-figure className="shrink-0 text-xs text-muted-foreground tabular-nums">{progressFraction(progress)}</span>
                    </span>
                    <span className="h-1 w-full overflow-hidden rounded-full bg-border" aria-hidden="true">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(barShare(progress) * 100)}%` }} />
                    </span>
                    {journey.isNew && <span className="text-xs text-muted-foreground">Not opened yet</span>}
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
