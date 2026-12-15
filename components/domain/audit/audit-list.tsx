'use client'

import { useMemo } from 'react'
import { Loader2, ScrollText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  CURRENT_NAME_MARK,
  EMPTY_COPY,
  OLD_LOG_MARK,
  actorName,
  actorSecondary,
  count,
  dataQualityNote,
  formatTime,
  groupByDay,
  isOldLog,
  outcomeLabel,
} from '@/lib/audit/format'
import type { AuditEntry, AuditOutcome } from '@/services/audit'

/** The outcome as a small dot and a word. The dot is never the only signal: the word is always beside it. */
export function OutcomeMark({ outcome }: { outcome: AuditOutcome }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs text-foreground">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 shrink-0 rounded-full',
          outcome === 'failure' ? 'bg-destructive' : outcome === 'denied' ? 'bg-warning' : 'bg-success',
        )}
      />
      {outcomeLabel(outcome)}
    </span>
  )
}

export interface AuditListProps {
  entries: AuditEntry[]
  /** A request is in flight. The rows already on screen stay, dimmed. */
  loading: boolean
  /** Nothing has answered yet. */
  firstLoad: boolean
  error: string | null
  onRetry: () => void
  hasMore: boolean
  loadingMore: boolean
  moreError: string | null
  onLoadMore: () => void
  onOpen: (entry: AuditEntry) => void
  /** Some filter is set, so an empty list means "nothing matches", not "nothing yet". */
  filtered: boolean
  onResetFilters?: () => void
  /** A record's own history has no use for the module column: it is the same module all the way down. */
  showModule?: boolean
  /** The table's accessible name. */
  label: string
  /** What an empty, unfiltered list says. Defaults to the central log's words. */
  emptyCopy?: { title: string; description: string }
  /** The heading over a failed read. */
  errorTitle?: string
}

/** An entry that comes from an older log says so beside its module name, quietly: it has no before and after values to open. */
export function OldLogMark() {
  return <span className="ml-2 whitespace-nowrap rounded-md border border-border px-1 py-0.5 text-xs text-muted-foreground">{OLD_LOG_MARK}</span>
}

/** A name the server looked up today (the old event did not store it) says so beside the name, in the quiet colour. */
export function CurrentNameMark() {
  return <span className="ml-1 whitespace-nowrap text-xs text-muted-foreground">{CURRENT_NAME_MARK}</span>
}

const SKELETON_ROWS = 6

/**
 * The entries, grouped by the day they happened, one row each.
 *
 * A row is: when (the time; the day is the heading above), who, the sentence, the module and the outcome. There is no id anywhere in it and no JSON: the sentence is
 * the record. It is a real table, so a screen reader announces the columns; the rows reflow into a short stack under 768 px, where five columns do not fit.
 *
 * The sentence is a button, so the keyboard reaches every row, and the whole row is clickable for the mouse. Opening one is the parent's job (it owns the drawer, and
 * puts focus back on the row that opened it).
 */
export function AuditList({
  entries,
  loading,
  firstLoad,
  error,
  onRetry,
  hasMore,
  loadingMore,
  moreError,
  onLoadMore,
  onOpen,
  filtered,
  onResetFilters,
  showModule = true,
  label,
  emptyCopy = EMPTY_COPY.central,
  errorTitle = 'The audit log could not be read',
}: AuditListProps) {
  // `now` is read once per change of the list, so a row never moves between "Today" and "Yesterday" while somebody is reading it.
  const groups = useMemo(() => groupByDay(entries, new Date()), [entries])
  const columns = showModule ? 5 : 4

  if (firstLoad) {
    return (
      <div role="status" aria-label="Loading the audit log" className="space-y-px overflow-hidden rounded-lg border border-border bg-card">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full rounded-none" />
        ))}
      </div>
    )
  }

  if (error && entries.length === 0) {
    return <ErrorState className="py-12" title={errorTitle} description={error} retry={onRetry} />
  }

  if (entries.length === 0) {
    return loading ? (
      <div role="status" aria-label="Loading the audit log" className="space-y-px overflow-hidden rounded-lg border border-border bg-card">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full rounded-none" />
        ))}
      </div>
    ) : (
      <EmptyState
        className="py-12"
        icon={<ScrollText className="size-6" aria-hidden="true" />}
        title={filtered ? 'Nothing matches these filters' : emptyCopy.title}
        description={
          filtered ? 'Widen the dates, or reset the filters to see everything you may read.' : emptyCopy.description
        }
        action={
          filtered && onResetFilters ? (
            <Button variant="outline" onClick={onResetFilters}>
              Reset filters
            </Button>
          ) : undefined
        }
      />
    )
  }

  const cell = 'px-4 py-3 align-top max-md:p-0'

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          {error}
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </p>
      )}

      <div
        aria-busy={loading}
        className={cn('overflow-hidden rounded-lg border border-border bg-card transition-opacity', loading && 'opacity-60')}
      >
        <table role="table" aria-label={label} className="w-full border-collapse text-left text-sm max-md:block">
          <thead role="rowgroup" className="max-md:sr-only">
            <tr role="row" className="border-b border-border text-xs text-muted-foreground">
              <th role="columnheader" scope="col" className="px-4 py-3 font-medium">
                Time
              </th>
              <th role="columnheader" scope="col" className="px-4 py-3 font-medium">
                Who
              </th>
              <th role="columnheader" scope="col" className="px-4 py-3 font-medium">
                What happened
              </th>
              {showModule && (
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">
                  Module
                </th>
              )}
              <th role="columnheader" scope="col" className="px-4 py-3 font-medium">
                Outcome
              </th>
            </tr>
          </thead>

          {groups.map((group) => (
            <tbody key={group.key} role="rowgroup" className="max-md:block">
              <tr role="row" className="border-t border-border bg-muted/40 first:border-t-0 max-md:block">
                <th
                  scope="rowgroup"
                  colSpan={columns}
                  className="px-4 py-2 text-left text-xs font-medium text-muted-foreground max-md:block"
                >
                  {group.heading}
                </th>
              </tr>

              {group.entries.map((entry) => {
                const secondary = actorSecondary(entry.actor)
                const note = dataQualityNote(entry.data_quality)

                return (
                  <tr
                    key={entry.id}
                    role="row"
                    onClick={() => onOpen(entry)}
                    className="cursor-pointer border-t border-border transition-colors hover:bg-muted/60 focus-within:bg-muted/60 max-md:flex max-md:flex-wrap max-md:items-baseline max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3"
                  >
                    <td role="cell" className={cn(cell, 'whitespace-nowrap text-xs tabular-nums text-muted-foreground md:w-24 max-md:order-1')}>
                      {formatTime(entry.occurred_at)}
                    </td>

                    <td role="cell" className={cn(cell, 'md:w-52 max-md:order-4 max-md:text-xs')}>
                      <span className="block break-words text-foreground">
                        {actorName(entry.actor)}
                        {entry.actor.name_is_current && <CurrentNameMark />}
                      </span>
                      {secondary && <span className="block text-xs text-muted-foreground">{secondary}</span>}
                    </td>

                    <td role="cell" className={cn(cell, 'max-md:order-3 max-md:w-full')}>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        data-audit-opener={entry.id}
                        className="block min-h-6 w-full rounded-sm py-0.5 text-left text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        {entry.summary}
                      </button>
                      {note && <span className="mt-1 block text-xs text-muted-foreground">{note}</span>}
                    </td>

                    {showModule && (
                      <td role="cell" className={cn(cell, 'md:w-44 max-md:order-5 max-md:text-xs max-md:text-muted-foreground')}>
                        <span className="block text-foreground max-md:text-muted-foreground">
                          {entry.module.name}
                          {isOldLog(entry) && <OldLogMark />}
                        </span>
                        {entry.sub_module && <span className="block text-xs text-muted-foreground">{entry.sub_module}</span>}
                      </td>
                    )}

                    <td role="cell" className={cn(cell, 'md:w-28 max-md:order-2 max-md:ml-auto')}>
                      <OutcomeMark outcome={entry.outcome} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </div>

      {(hasMore || moreError) && (
        <div className="flex flex-col items-center gap-2">
          {moreError && (
            <p role="alert" className="text-sm text-foreground">
              {moreError}
            </p>
          )}
          <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {loadingMore ? 'Loading…' : moreError ? 'Try again' : 'Show more'}
          </Button>
        </div>
      )}

      {/* Said aloud, not seen: a screen reader hears that "Show more" or a new filter changed the list. Last, so it does not take part in the spacing above it. */}
      <p role="status" className="sr-only">
        {loading ? 'Loading…' : `${count(entries.length, 'entry', 'entries')} shown`}
      </p>
    </div>
  )
}
