'use client'

/**
 * Support → Support Projects: the list (the approved mock-up, screen 1).
 *
 * A Support Project is one customer's implementation: a project that belongs to a customer organisation, may hang under a main project, and holds its own tasks, tickets and timeline. This is the
 * page a support team opens first, so it answers four things without a word of help: which customer each project is for (under its name), which main project it belongs to, who runs it, and how far
 * along and how late it is. The one primary action, "New Support Project", is top right.
 *
 * Built from the product's own scaffolds (ListPage, useListQuery, ListSearch, NativeSelect): search, the four filters and the page live in the ADDRESS, so Back, a refresh and a pasted link open the
 * same view. The screen is reached through the content map, which mounts it with no props.
 *
 * States: loading is a skeleton of the table, and a refetch keeps the rows on screen, dimmed, instead of blanking them; an empty list says what a Support Project is and offers the next step; an empty
 * result of a filter says so and offers to clear it; an error says what to do and has Retry; a person who may look but not create sees the button disabled, with the reason.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Building2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import { ListPage, type ListStatus } from '@/components/shared/scaffolds/list-page'
import { ListSearch } from '@/components/shared/scaffolds/list-search'
import { useListQuery } from '@/components/shared/scaffolds/use-list-query'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { supportProjectsService } from '@/services/support-projects'
import type { SupportProjectListItem, SupportProjectOptions } from '@/types/support-projects'
import { cn } from '@/lib/utils'
import { CONTROL_TOUCH, TABLE_FRAME, TD, TH } from './look'
import { LateCount, Person, ProgressTrack } from './marks'
import { useProjectRights } from './menu-rights'
import {
  activeFilterCount, filtersFromQuery, filtersToPatch, isFiltered, lastPageOf, LIST_CONFIG, listRow, nameInRows, NO_FILTERS, PAGE_SIZE, toListParams, withChosen,
  type ListFilters,
} from './list-model'
import { NewSupportProjectPanel } from './new-support-project-panel'
import { projectHref } from './routes'
import { explain, NO_VALUE, PROJECT_STATUSES } from './words'

type Phase = 'loading' | 'ready' | 'error'

export const NO_ADD_REASON = 'You can look at Support Projects but not create one. Ask an administrator for the right to add.'

export function SupportProjectsListView() {
  const router = useRouter()
  const { query, setQuery, setPage } = useListQuery(LIST_CONFIG)
  const filters = useMemo(() => filtersFromQuery(query), [query])
  const rights = useProjectRights()
  const context = useMemo(() => getLaravelContext(), [])

  const [items, setItems] = useState<SupportProjectListItem[]>([])
  const [total, setTotal] = useState(0)
  const [phase, setPhase] = useState<Phase>('loading')
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [options, setOptions] = useState<SupportProjectOptions | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  useEffect(() => {
    let active = true
    // Deferred so the first setState lands after this render, like every list in this module.
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) {
        setError('Your sign-in has run out. Sign in again to see the Support Projects.')
        setPhase('error')
        return
      }
      setRefreshing(true)
      supportProjectsService.list(context, toListParams(filters))
        .then((response) => {
          if (!active) return
          setItems(response.data.projects)
          setTotal(response.data.pagination?.total ?? response.data.projects.length)
          setError('')
          setPhase('ready')
        })
        .catch((reason: unknown) => {
          if (!active) return
          setError(explain(reason, 'The Support Projects could not be loaded.'))
          setPhase('error')
        })
        .finally(() => { if (active) setRefreshing(false) })
    })
    return () => { active = false }
  }, [context, filters, attempt])

  // The pickers of the filters. A failure leaves them offering "All" only: the list still works, so it is not an error of the screen.
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active || !isLaravelContextReady(context)) return
      supportProjectsService.getOptions(context)
        .then((response) => { if (active) setOptions(response.data) })
        .catch(() => { /* the filters offer only "All"; the search box and the list still work */ })
    })
    return () => { active = false }
  }, [context])

  const change = useCallback((next: Partial<ListFilters>) => setQuery(filtersToPatch(next)), [setQuery])
  const clear = useCallback(() => setQuery(filtersToPatch(NO_FILTERS)), [setQuery])

  const organisations = useMemo(() => withChosen(
    (options?.customers ?? []).map((customer) => ({ value: String(customer.id), label: customer.name })),
    filters.organisation, nameInRows(items, 'organisation', filters.organisation), 'This organisation',
  ), [options, filters.organisation, items])
  const mainProjects = useMemo(() => withChosen(
    (options?.main_projects ?? []).map((project) => ({ value: String(project.id), label: project.name })),
    filters.main, nameInRows(items, 'main', filters.main), 'This main project',
  ), [options, filters.main, items])
  const departments = useMemo(() => withChosen(
    (options?.departments ?? []).map((department) => ({ value: String(department.id), label: department.name })),
    filters.department, nameInRows(items, 'department', filters.department), 'This department',
  ), [options, filters.department, items])

  const filtered = isFiltered(filters)
  const canAdd = rights.add
  const lastPage = lastPageOf(total)

  const newButton = (
    <Button
      type="button"
      className={cn(CONTROL_TOUCH, 'w-full sm:w-auto')}
      onClick={() => setPanelOpen(true)}
      disabled={!canAdd}
      title={canAdd ? undefined : NO_ADD_REASON}
      aria-describedby={canAdd ? undefined : 'sp-no-add-reason'}
    >
      <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
      New Support Project
    </Button>
  )

  const status: ListStatus = phase === 'error' ? 'error' : phase === 'ready' && items.length === 0 ? 'empty' : 'ready'

  const empty = filtered
    ? {
        title: 'No Support Project matches',
        description: 'Try another word, or clear the filters to see them all.',
        action: <Button type="button" variant="outline" onClick={clear}>Clear filters</Button>,
      }
    : {
        title: 'No Support Projects yet',
        description: canAdd
          ? 'Create one for a customer to plan its tasks, link its tickets and see its timeline in one place.'
          : 'Support Projects you can see will appear here once someone with access has created one.',
        action: canAdd ? newButton : undefined,
      }

  return (
    <>
      <ListPage
        title="Support Projects"
        description="Implementations for customers, with their tasks, tickets and timeline"
        actions={(
          <>
            {newButton}
            {!canAdd && <span id="sp-no-add-reason" className="sr-only">{NO_ADD_REASON}</span>}
          </>
        )}
        toolbar={(
          <div className="flex w-full flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-full sm:max-w-sm sm:basis-72 [&_input]:h-10 sm:[&_input]:h-8">
              <ListSearch value={filters.q} onSearch={(q) => change({ q })} placeholder="Search by project or organisation…" label="Search Support Projects" />
            </div>
            <Filter label="Organisation" all="All organisations" value={filters.organisation} onChange={(organisation) => change({ organisation })} options={organisations} width="sm:w-48" />
            <Filter label="Main project" all="All main projects" value={filters.main} onChange={(main) => change({ main })} options={mainProjects} width="sm:w-48" />
            {departments.length > 0 && (
              <Filter label="Department" all="All departments" value={filters.department} onChange={(department) => change({ department })} options={departments} width="sm:w-44" />
            )}
            <Filter label="Status" all="Any status" value={filters.status} onChange={(statusSlug) => change({ status: statusSlug })} options={PROJECT_STATUSES.map((item) => ({ value: item.slug, label: item.label }))} width="sm:w-36" />
            {filtered && (
              <Button type="button" variant="ghost" size="sm" className={CONTROL_TOUCH} onClick={clear}>
                Clear filters{activeFilterCount(filters) > 0 ? ` (${activeFilterCount(filters)})` : ''}
              </Button>
            )}
          </div>
        )}
        status={status}
        error={error}
        onRetry={() => { setPhase('loading'); setAttempt((value) => value + 1) }}
        empty={empty}
        footer={status === 'ready' && total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span className="tabular-nums">{total} Support {total === 1 ? 'Project' : 'Projects'}</span>
            {lastPage > 1 && (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className={CONTROL_TOUCH} disabled={filters.page <= 1} onClick={() => setPage(filters.page - 1)}>Previous</Button>
                <span className="tabular-nums">Page {filters.page} of {lastPage}</span>
                <Button type="button" variant="outline" size="sm" className={CONTROL_TOUCH} disabled={filters.page >= lastPage} onClick={() => setPage(filters.page + 1)}>Next</Button>
              </div>
            )}
          </div>
        ) : undefined}
      >
        <ProjectsTable items={items} loading={phase === 'loading'} refreshing={refreshing} onOpen={(href) => router.push(href)} />
      </ListPage>

      <NewSupportProjectPanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        onCreated={(project) => { setPanelOpen(false); router.push(projectHref(project.id)) }}
      />
    </>
  )
}

/** One filter: a native select (a label for a screen reader, "All ..." as its first choice so the closed box already names what it filters). */
function Filter({ label, all, value, onChange, options, width }: {
  label: string
  all: string
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<{ value: string; label: string }>
  width: string
}) {
  return (
    <NativeSelect aria-label={label} name={label.toLowerCase().replace(/\s+/g, '-')} value={value} onChange={(event) => onChange(event.target.value)} className={cn(CONTROL_TOUCH, 'min-w-0 flex-1 sm:flex-none', width)}>
      <option value="">{all}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </NativeSelect>
  )
}

function ProjectsTable({ items, loading, refreshing, onOpen }: {
  items: readonly SupportProjectListItem[]
  loading: boolean
  refreshing: boolean
  onOpen: (href: string) => void
}) {
  return (
    <div className={cn(TABLE_FRAME, 'transition-opacity duration-200 motion-reduce:transition-none', refreshing && !loading && 'opacity-60')} aria-busy={loading || refreshing}>
      {loading && <p role="status" className="sr-only">Loading Support Projects…</p>}
      <Table className="min-w-[56rem]" aria-label="Support Projects">
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className={cn(TH, 'min-w-72')}>Project</TableHead>
            <TableHead className={TH}>Main project</TableHead>
            <TableHead className={TH}>Manager</TableHead>
            <TableHead className={TH}>Progress</TableHead>
            <TableHead className={TH}>Due</TableHead>
            <TableHead className={cn(TH, 'text-right')}>Late</TableHead>
            <TableHead className={cn(TH, 'text-right')}>Open tickets</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 5 }, (_, index) => <SkeletonRow key={index} />)
            : items.map((item) => {
                const row = listRow(item)
                return (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer transition-colors hover:bg-muted/50 focus-within:bg-muted/50"
                    // A mouse convenience: the project's name is the real link (keyboard, screen reader, new tab); a click anywhere else on the row does the same.
                    onClick={(event) => { if (!event.defaultPrevented && !(event.target as HTMLElement).closest('a,button')) onOpen(row.href) }}
                  >
                    <TableCell className={TD}>
                      <Link href={row.href} className="rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{row.name}</Link>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <Building2 className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        <span className="truncate">{row.organisation ?? NO_VALUE}</span>
                      </p>
                    </TableCell>
                    <TableCell className={cn(TD, 'text-sm', row.mainProject ? 'text-foreground' : 'text-muted-foreground')}>{row.mainProject ?? 'None'}</TableCell>
                    <TableCell className={TD}><Person name={row.manager} empty={NO_VALUE} /></TableCell>
                    <TableCell className={TD}>
                      <span className="inline-flex items-center gap-2 text-sm tabular-nums text-muted-foreground">
                        {item.progress.total > 0 && <ProgressTrack percent={row.percent} />}
                        {row.progress}
                      </span>
                    </TableCell>
                    <TableCell className={cn(TD, 'text-sm tabular-nums text-foreground')}>{row.due}</TableCell>
                    <TableCell className={cn(TD, 'text-right')}><LateCount count={row.late} /></TableCell>
                    <TableCell className={cn(TD, 'text-right text-sm tabular-nums', row.openTickets > 0 ? 'text-foreground' : 'text-muted-foreground')}>{row.openTickets}</TableCell>
                  </TableRow>
                )
              })}
        </TableBody>
      </Table>
    </div>
  )
}

function SkeletonRow() {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className={TD}><Skeleton className="h-4 w-56" /><Skeleton className="mt-2 h-3 w-32" /></TableCell>
      <TableCell className={TD}><Skeleton className="h-4 w-16" /></TableCell>
      <TableCell className={TD}><Skeleton className="h-4 w-28" /></TableCell>
      <TableCell className={TD}><Skeleton className="h-4 w-32" /></TableCell>
      <TableCell className={TD}><Skeleton className="h-4 w-20" /></TableCell>
      <TableCell className={cn(TD, 'text-right')}><Skeleton className="ml-auto h-4 w-6" /></TableCell>
      <TableCell className={cn(TD, 'text-right')}><Skeleton className="ml-auto h-4 w-6" /></TableCell>
    </TableRow>
  )
}
