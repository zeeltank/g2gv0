'use client'

import { useId, useState } from 'react'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import type { AutomationRun } from '@/lib/platform/automations'
import {
  isFilteredHistory, OUTCOME_CHIP_LABEL, OUTCOME_CHIPS, RANGE_LABEL, RANGES, type HistoryFilters, type OutcomeChip,
} from '@/lib/automation/filters'
import { groupRunsByDay } from '@/lib/automation/grouping'
import { runFinishedLine, runOutcomeLine } from '@/lib/automation/runs'
import { runStatusLook } from '@/lib/automation/status'
import { dayKeyInZone } from '@/lib/automation/time'
import { cn } from '@/lib/utils'
import { BUTTON_TOUCH, FILTER_CHIP, FILTER_CHIP_OFF, FILTER_CHIP_ON } from './look'
import { useReturnFocus } from './use-return-focus'
import { Notice, SignInAgain } from './Notice'
import { RunDrawer } from './RunDrawer'
import { StatusChip } from './StatusChip'
import type { FilterControl } from './use-filters'
import { useRunHistory } from './use-run-history'
import { useWorkflowOptions } from './use-workflow-options'

/** From this many runs on, the browser may skip drawing the rows that are off screen. */
const LONG_LIST = 50

/**
 * Run history: what the workflows did, newest first, a heading for each day of the ORGANISATION's calendar, and a drawer for one run.
 *
 * Each row says which workflow, what happened in a word, why it ran (the server's own sentence, which already names the time it was due in the organisation's zone), when
 * it finished, and how it went. The filters are the outcome chips, a workflow, and a quick range; a module's screen shows only that module's runs.
 *
 * The quick ranges start at the start of a day in the organisation's own zone. That zone, and the server's own clock, come with every page of runs (use-run-history.ts), so
 * this view fetches nothing of its own to learn them, and the start of a range is worked out again at every read: a Refresh after midnight asks for the new day.
 */
export function HistoryView({ module, control }: {
  module: string | null
  control: FilterControl<HistoryFilters>
}) {
  const { filters, change, clear } = control
  const id = useId()
  const history = useRunHistory(module, filters)
  const picker = useWorkflowOptions(module, filters.workflow)
  // The run itself is kept, not looked up again in the list: trying a failed run again moves it out of "Needs attention", and the drawer must not close under the person.
  const [selected, setSelected] = useState<AutomationRun | null>(null)
  const returnFocus = useReturnFocus()
  const [openOnPhone, setOpenOnPhone] = useState(filters.range !== 'any' || filters.workflow !== null)

  const filtered = isFilteredHistory(filters)
  const todayKey = history.zone ? dayKeyInZone(history.readAt, history.zone) : null
  const days = groupRunsByDay(history.rows, todayKey)
  const advancedId = `${id}-more`

  return (
    <div className="space-y-4">
      <h2 className="sr-only">Run history</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        Every time one of your workflows ran, did not run, or went wrong, newest first.
      </p>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {OUTCOME_CHIPS.map((chip: OutcomeChip) => {
              const on = filters.outcome === chip

              return (
                <button key={chip} type="button" aria-pressed={on} onClick={() => change({ outcome: chip })} className={cn(FILTER_CHIP, on ? FILTER_CHIP_ON : FILTER_CHIP_OFF)}>
                  {on && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                  {OUTCOME_CHIP_LABEL[chip]}
                </button>
              )
            })}
          </div>
          {filtered && <Button type="button" variant="ghost" size="sm" className={BUTTON_TOUCH} onClick={clear}>Clear filters</Button>}
          <span className="hidden grow sm:block" />
          <Button type="button" variant="ghost" size="sm" className={cn(BUTTON_TOUCH, 'text-muted-foreground')} disabled={history.refreshing} onClick={history.reload} aria-label="Refresh the list">
            <RefreshCw className={cn('size-4', history.refreshing && 'animate-spin motion-reduce:animate-none')} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </Button>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(BUTTON_TOUCH, 'w-full justify-between sm:hidden')}
          aria-expanded={openOnPhone}
          aria-controls={advancedId}
          onClick={() => setOpenOnPhone((value) => !value)}
        >
          {openOnPhone ? 'Fewer filters' : 'More filters'}
          <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', openOnPhone && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
        </Button>

        <div id={advancedId} className={cn('flex-wrap items-end gap-x-4 gap-y-3', openOnPhone ? 'flex' : 'hidden sm:flex')}>
          <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:flex-none sm:basis-auto">
            <label htmlFor={`${id}-workflow`} className="text-sm text-muted-foreground">Workflow</label>
            <NativeSelect
              id={`${id}-workflow`}
              name="workflow"
              value={filters.workflow === null ? 'all' : String(filters.workflow)}
              className="h-10 sm:h-8 sm:w-72"
              onChange={(event) => change({ workflow: event.target.value === 'all' ? null : Number(event.target.value) })}
            >
              <option value="all">All workflows</option>
              {picker.options.map((option) => <option key={option.id} value={String(option.id)}>{option.name}</option>)}
            </NativeSelect>
            {picker.cut && <p className="text-xs text-muted-foreground">Only the first 100 workflows are listed here.</p>}
          </div>
          <div role="group" aria-label="Time" className="flex flex-wrap gap-2">
            {RANGES.map((range) => {
              const on = filters.range === range

              return (
                <button key={range} type="button" aria-pressed={on} onClick={() => change({ range })} className={cn(FILTER_CHIP, on ? FILTER_CHIP_ON : FILTER_CHIP_OFF)}>
                  {on && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                  {RANGE_LABEL[range]}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {history.phase === 'loading' && (
        <div role="status" aria-label="Loading runs" className="space-y-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-20 rounded-lg motion-reduce:animate-none" />)}
        </div>
      )}

      {history.phase === 'error' && history.error && (
        <ErrorState
          className="py-10"
          title="The run history could not be loaded"
          description={history.error.message}
          action={history.error.signedOut ? <SignInAgain /> : <Button type="button" className={BUTTON_TOUCH} onClick={history.reload}>Try again</Button>}
        />
      )}

      {history.phase === 'ready' && history.moreError && (
        <Notice tone="caution">
          <span className="min-w-0 break-words">{history.moreError} What is shown may be out of date.</span>
          <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} onClick={history.reload}>Try again</Button>
        </Notice>
      )}

      {history.phase === 'ready' && history.rows.length === 0 && !history.hasMore && (
        filtered ? (
          <EmptyState
            className="py-10"
            title={filters.outcome === 'attention' && filters.workflow === null && filters.range === 'any' ? 'Nothing needs attention' : 'No runs match'}
            description={filters.outcome === 'attention' && filters.workflow === null && filters.range === 'any' ? 'No run has failed or been missed.' : 'Try another outcome, workflow or time, or take a filter off.'}
            action={<Button type="button" variant="outline" className={BUTTON_TOUCH} onClick={clear}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            className="py-10"
            title="Nothing has run yet"
            description="A run is written here each time a workflow starts. Turn a workflow on, or press Run now on one, and its runs appear here."
          />
        )
      )}

      {history.phase === 'ready' && history.rows.length > 0 && (
        <div className={cn('space-y-6', history.refreshing && 'opacity-70')} aria-busy={history.refreshing || undefined}>
          {days.map((day) => (
            <section key={day.key} aria-labelledby={`${id}-day-${day.key}`} className="space-y-2">
              <h3 id={`${id}-day-${day.key}`} className="text-sm font-medium text-foreground">{day.heading}</h3>
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                {day.items.map((run) => {
                  const outcome = runOutcomeLine(run)
                  const finished = runFinishedLine(run)

                  return (
                    <li
                      key={run.id}
                      data-run={run.id}
                      className={`space-y-2 p-4${history.rows.length > LONG_LIST ? ' [content-visibility:auto] [contain-intrinsic-size:auto_112px]' : ''}`}
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button
                          type="button"
                          onClick={() => { returnFocus.remember(); setSelected(run) }}
                          className="-mx-1 min-h-10 min-w-0 break-words rounded px-1 text-left text-sm font-medium text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
                          aria-label={`Open this run of ${run.automation?.name ?? 'a workflow'}`}
                        >
                          {run.automation?.name ?? 'A workflow'}
                        </button>
                        <StatusChip look={runStatusLook(run.status, run.status_label)} />
                      </div>
                      <p className="break-words text-sm text-muted-foreground">{run.why}</p>
                      {outcome && <p className="break-words text-sm text-foreground">{outcome}</p>}
                      {finished && <p className="break-words text-xs text-muted-foreground">{finished}</p>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}

          {history.hasMore && (
            <div className="flex justify-center">
              <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={history.loadingMore} onClick={() => void history.loadMore()}>
                {history.loadingMore ? 'Loading…' : 'Show more'}
              </Button>
            </div>
          )}
        </div>
      )}

      {selected && <RunDrawer key={selected.id} run={selected} onChanged={history.reload} onClose={() => { setSelected(null); returnFocus.restore() }} />}
    </div>
  )
}
