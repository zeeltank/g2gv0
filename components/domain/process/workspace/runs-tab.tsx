'use client'

import { useState } from 'react'
import Link from 'next/link'

import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { fetchRuns } from '@/lib/process/client'
import { formatDay } from '@/lib/process/format'
import { segmentsFromProgress, segmentsFromRun } from '@/lib/process/rail'
import { runTitle, waitingOnWords } from '@/lib/process/run-state'
import type { RunStatus } from '@/lib/process/types'
import { RunStatusChip } from '../chips'
import { StepRail } from '../step-rail'
import { useLoad } from '../use-load'
import { ChoiceChips } from '../hub/choice-chips'

type Filter = RunStatus | 'all'

const FILTERS: ReadonlyArray<{ value: Filter; label: string }> = [
  { value: 'running', label: 'In progress' },
  { value: 'completed', label: 'Finished' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
]

const HEAD = 'h-10 px-3 text-xs font-medium normal-case tracking-normal text-muted-foreground'

/** What the list calls a run: what it is about, else its name, else the process, else its number. */
const titleOf = (run: Parameters<typeof runTitle>[0] & { id: number }) => runTitle(run) || `Run ${run.id}`

/**
 * The Runs tab: every use of this process, in progress first, each with its rail and who is being waited on. A run opens on its own page, where each step can be acted on.
 *
 * It has no "Start a run" of its own: the page's header has the one, and it is always above the tabs, so a second one here would be two of the same button a hand's width apart.
 */
export function RunsTab({ processId, canStart, runHref, now = new Date() }: { processId: number; canStart: boolean; runHref: (runId: number) => string; now?: Date }) {
  const [filter, setFilter] = useState<Filter>('running')
  const runs = useLoad(() => fetchRuns({ process_id: processId, status: filter === 'all' ? undefined : filter, limit: 50 }), 'The runs could not be loaded.', `${processId}-${filter}`)
  const rows = runs.data?.rows ?? []

  return (
    <div className="space-y-4">
      <ChoiceChips legend="Show" hideLegend name="runs-status" options={FILTERS} value={filter} onChange={setFilter} />

      {runs.error && !runs.data ? (
        <ErrorState title="The runs could not be loaded" description={runs.error} retry={runs.reload} className="py-12" />
      ) : runs.loading && !runs.data ? (
        <div role="status" aria-label="Loading runs" className="space-y-2">
          {Array.from({ length: 3 }, (_value, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title={filter === 'running' ? 'Nothing is running' : 'No runs to show'}
          description={canStart ? 'Use “Start a run” above to give each step to its person in turn.' : 'A published process can be started by the people it is open to.'}
          className="py-12"
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card" aria-busy={runs.loading}>
          <Table>
            <TableCaption className="sr-only">Runs of this process</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead className={HEAD}>Run</TableHead>
                <TableHead className={`${HEAD} hidden sm:table-cell`}>Steps</TableHead>
                <TableHead className={HEAD}>Status</TableHead>
                <TableHead className={`${HEAD} hidden md:table-cell`}>Now</TableHead>
                <TableHead className={`${HEAD} hidden lg:table-cell`}>Started</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="max-w-0 w-[32%] min-w-40 px-3 py-3">
                    <Link href={runHref(run.id)} title={titleOf(run)} className="line-clamp-2 break-words rounded-sm text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {titleOf(run)}
                    </Link>
                    <span className="mt-1 block sm:hidden">
                      <StepRail segments={run.steps.length > 0 ? segmentsFromRun(run.steps) : segmentsFromProgress(run.progress, run.status)} runStatus={run.status} />
                    </span>
                  </TableCell>
                  <TableCell className="hidden px-3 py-3 sm:table-cell">
                    <StepRail segments={run.steps.length > 0 ? segmentsFromRun(run.steps) : segmentsFromProgress(run.progress, run.status)} runStatus={run.status} />
                  </TableCell>
                  <TableCell className="px-3 py-3">
                    <RunStatusChip status={run.status} />
                  </TableCell>
                  <TableCell className="hidden max-w-0 w-[26%] px-3 py-3 text-sm text-foreground/80 md:table-cell">
                    <p className="truncate">{waitingOnWords({ status: run.status, steps: run.steps, waiting_on: run.waiting_on, completed_at: run.completed_at }, now)}</p>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm tabular-nums text-muted-foreground lg:table-cell">
                    {formatDay(run.started_at, now)}
                    {run.started_by_name ? ` by ${run.started_by_name}` : ''}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
