'use client'

import React, { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, UserX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SearchInput } from '@/components/ui/search-input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { TeamPeopleState } from '@/hooks/use-team-learning'
import type { TeamPersonRow } from '@/services/lms'
import {
  activityPhrase,
  dueInfo,
  filterLabel,
  learningLine,
  pageRange,
  peopleCount,
  TEAM_FILTERS,
  type TeamFilterId,
} from '@/lib/lms/team-learning'
import { DuePhrase, PersonIdentity } from './team-parts'

/**
 * PEOPLE: everyone in scope, searchable and filterable, overdue first.
 *
 * A table from the medium breakpoint up, a list of rows on a phone: the same fields, the same order, one tap target per person. Paging, filtering and search are
 * the server's (the list can be hundreds of people); while the next page is on its way the rows on screen are dimmed, not blanked, so the table never flashes.
 * Opening a person is the whole row, and it is also a real button on the name so the keyboard reaches it.
 */

const HEAD = 'h-10 px-4 text-xs font-medium normal-case tracking-normal'

export function TeamPeople({
  state,
  filter,
  search,
  page,
  today,
  onFilterChange,
  onSearchChange,
  onPageChange,
  onOpen,
}: {
  state: TeamPeopleState
  filter: TeamFilterId
  search: string
  page: number
  today: Date
  onFilterChange: (filter: TeamFilterId) => void
  onSearchChange: (search: string) => void
  onPageChange: (page: number) => void
  onOpen: (row: TeamPersonRow) => void
}) {
  // The box keeps what was typed; the list reads it 300 ms after the last key, so typing never fires a request per letter. It starts from the screen's search
  // and is the only thing that changes it while this tab is open: a figure on the Overview, which resets the search, opens this tab fresh.
  const [typed, setTyped] = useState(search)

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed.trim() !== search) onSearchChange(typed.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [typed, search, onSearchChange])

  const { rows, meta } = state
  const filtered = filter !== 'all' || search !== ''

  const clearAll = () => {
    setTyped('')
    onSearchChange('')
    onFilterChange('all')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="w-full lg:w-80">
          <SearchInput
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Search people"
            aria-label="Search people by name or employee number"
            icon={<Search className="size-4" aria-hidden="true" />}
          />
        </div>

        <div
          role="group"
          aria-label="Show people who are"
          className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border/60 bg-muted/50 p-1"
        >
          {TEAM_FILTERS.map((item) => {
            const active = item.id === filter
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(item.id)}
                className={cn(
                  'whitespace-nowrap rounded-md px-3 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                  active ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* The count is a live region: after a filter or a search a screen-reader user hears how many people it left. */}
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {state.loading || state.error
          ? ' '
          : filtered
            ? `${peopleCount(meta.total)}${filter !== 'all' ? ` · ${filterLabel(filter)}` : ''}${search ? ` · matching "${search}"` : ''}`
            : peopleCount(meta.total)}
      </p>

      {state.error ? (
        <ErrorState title="Couldn't load the people list" description={state.error.message} retry={state.retry} />
      ) : state.loading ? (
        <PeopleSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<UserX className="size-8" aria-hidden="true" />}
          title={filtered ? 'No one matches' : 'No one to show'}
          description={
            filtered
              ? `No one${search ? ` matching "${search}"` : ''}${filter !== 'all' ? ` is ${filterLabel(filter).toLowerCase()}` : ''}. Try another filter or clear them.`
              : 'The people list is empty.'
          }
          action={
            filtered ? (
              <Button type="button" variant="outline" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={cn('transition-opacity', state.refreshing && 'opacity-60')} aria-busy={state.refreshing}>
          {/* Phone: one row per person. */}
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/80 bg-card md:hidden">
            {rows.map((row) => {
              const line = learningLine(row)
              const due = dueInfo(row.next_due_date, today)
              return (
                <li key={row.user_id}>
                  <button
                    type="button"
                    onClick={() => onOpen(row)}
                    aria-label={`${row.name}, view courses`}
                    className="flex w-full flex-col gap-2 px-4 py-3 text-left outline-none transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <PersonIdentity name={row.name} employeeNo={row.employee_no} department={row.department} />
                      <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </span>
                    <span className="flex items-end justify-between gap-4">
                      <span className="min-w-0 text-sm tabular-nums text-foreground">
                        {line.primary}
                        {line.secondary && <span className="block text-xs text-muted-foreground">{line.secondary}</span>}
                      </span>
                      <DuePhrase info={due} note={row.overdue > 1 ? `${row.overdue} overdue` : undefined} className="shrink-0" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {/* Medium and up: a table. */}
          <div className="hidden overflow-x-auto rounded-xl border border-border/80 bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={HEAD}>Person</TableHead>
                  <TableHead className={HEAD}>Learning</TableHead>
                  <TableHead className={HEAD}>Next due</TableHead>
                  <TableHead className={HEAD}>Last activity</TableHead>
                  <TableHead className={cn(HEAD, 'w-10')}>
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const line = learningLine(row)
                  const due = dueInfo(row.next_due_date, today)
                  return (
                    <TableRow key={row.user_id} className="cursor-pointer" onClick={() => onOpen(row)}>
                      <TableCell className="py-3">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            onOpen(row)
                          }}
                          aria-label={`${row.name}, view courses`}
                          className="max-w-64 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <PersonIdentity name={row.name} employeeNo={row.employee_no} department={row.department} />
                        </button>
                      </TableCell>
                      <TableCell className="py-3 text-sm tabular-nums text-foreground">
                        {line.primary}
                        {line.secondary && <span className="block text-xs text-muted-foreground">{line.secondary}</span>}
                      </TableCell>
                      <TableCell className="py-3">
                        <DuePhrase info={due} note={row.overdue > 1 ? `${row.overdue} overdue` : undefined} />
                      </TableCell>
                      <TableCell className="py-3 text-sm text-muted-foreground">{activityPhrase(row.last_activity_at, today)}</TableCell>
                      <TableCell className="py-3 pl-0">
                        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {meta.last_page > 1 && (
            <nav aria-label="People pages" className="mt-3 flex items-center justify-between gap-3">
              <p className="text-sm tabular-nums text-muted-foreground">{pageRange(page, meta.per_page, meta.total)}</p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || state.refreshing}
                  onClick={() => onPageChange(page - 1)}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.last_page || state.refreshing}
                  onClick={() => onPageChange(page + 1)}
                  aria-label="Next page"
                >
                  Next
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  )
}

function PeopleSkeleton() {
  return (
    <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/80 bg-card" role="status" aria-busy="true" aria-label="Loading people">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-6 px-4 py-3" aria-hidden="true">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
          <Skeleton className="hidden h-4 w-32 md:block" />
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    </div>
  )
}
