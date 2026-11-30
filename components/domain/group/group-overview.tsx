'use client'

import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useGroupOverview } from '@/hooks/use-group-overview'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApiError } from '@/services/core'
import { describeGroupError, type GroupOverview, type GroupOverviewEntity } from '@/services/group'
import {
  formatMetric,
  headlineCards,
  orderEntities,
  overviewSections,
  type FormattedMetric,
} from '@/lib/group/overview-format'

/**
 * THE GROUP OVERVIEW - every institute in the group side by side.
 *
 * `GroupOverviewScreen` owns the states (loading, refused, failed, empty) and
 * `GroupOverviewReport` owns the data: it takes the server's answer and draws it, and nothing
 * else, so it is what the tests render. Every figure is formatted by `lib/group/overview-format.ts`
 * and none is computed here - see that file for why a dash is not a zero.
 *
 * ── A WIDE TABLE MUST NOT WIDEN THE PAGE ────────────────────────────────────────────────────
 *
 * Each table scrolls sideways inside its own container, so on a phone the page itself never
 * moves; the institute name column stays put while the figures scroll beside it. `min-w-0` on
 * the cards is what lets a grid or flex child shrink below its table's natural width.
 */

/** Shown wherever a figure is missing: the dash is for the eye, the reason is for a screen reader and a hover. */
function Figure({ formatted, className }: { formatted: FormattedMetric; className?: string }) {
  return (
    <>
      <span
        title={formatted.reason ?? undefined}
        className={cn('tabular-nums', formatted.measured ? 'font-medium text-foreground' : 'text-muted-foreground', className)}
      >
        {formatted.text}
      </span>
      {!formatted.measured && formatted.reason && formatted.reason !== formatted.note && (
        <span className="sr-only"> ({formatted.reason})</span>
      )}
    </>
  )
}

function MetricCell({ metric }: { metric: Parameters<typeof formatMetric>[0] }) {
  const formatted = formatMetric(metric)

  return (
    <TableCell className="px-3 py-3 text-right align-top whitespace-nowrap">
      <Figure formatted={formatted} />
      {formatted.detail && (
        <span className="block text-xs text-muted-foreground tabular-nums">{formatted.detail}</span>
      )}
      {formatted.note && (
        <span className="mt-0.5 ml-auto block max-w-[14rem] whitespace-normal text-xs font-normal text-muted-foreground">
          {formatted.note}
        </span>
      )}
    </TableCell>
  )
}

function InstituteName({ entity }: { entity: GroupOverviewEntity }) {
  return (
    <div className="flex min-w-[9rem] max-w-[14rem] flex-col gap-1">
      <span className="truncate font-medium text-foreground">{entity.name ?? `Institute ${entity.id}`}</span>
      {(entity.is_parent || !entity.term_open) && (
        <span className="flex flex-wrap gap-1">
          {entity.is_parent && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">Group HQ</span>
          )}
          {!entity.term_open && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">term ended</span>
          )}
        </span>
      )}
    </div>
  )
}

export function GroupOverviewReport({ data }: { data: GroupOverview['data'] }) {
  const entities = orderEntities(data.entities)
  const sections = overviewSections(data)
  const cards = headlineCards(data.totals)

  if (entities.length === 0 || sections.length === 0) {
    return (
      <EmptyState
        title="Nothing to show yet"
        description="None of the institutes in this group has any figures to compare yet. They appear here as soon as one does."
      />
    )
  }

  return (
    <div className="min-w-0 space-y-6">
      {cards.length > 0 && (
        <section aria-label="Group totals" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {cards.map(({ key, label, total }) => {
            const formatted = formatMetric(total)

            return (
              <Card key={key} className="min-w-0 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className="mt-2 text-2xl">
                  <Figure formatted={formatted} className={cn(formatted.measured && 'font-semibold')} />
                </p>
                {formatted.detail && <p className="text-xs text-muted-foreground tabular-nums">{formatted.detail}</p>}
                {formatted.note && <p className="mt-1 text-xs text-muted-foreground">{formatted.note}</p>}
              </Card>
            )
          })}
        </section>
      )}

      {sections.map((section) => (
        <Card key={section.module} className="min-w-0 overflow-hidden" data-module={section.module}>
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base">{section.heading}</CardTitle>
          </CardHeader>

          <div className="overflow-x-auto">
            <Table className="w-max min-w-full">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="sticky left-0 z-10 bg-card px-3">Institute</TableHead>
                  {section.columns.map((column) => (
                    <TableHead key={column.key} className="px-3 text-right whitespace-nowrap">
                      {column.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>

              <TableBody>
                {entities.map((entity) => (
                  <TableRow key={entity.id}>
                    <TableCell className="sticky left-0 z-10 bg-card px-3 py-3 align-top">
                      <InstituteName entity={entity} />
                    </TableCell>
                    {section.columns.map((column) => (
                      <MetricCell key={column.key} metric={entity.metrics?.[column.key]} />
                    ))}
                  </TableRow>
                ))}
              </TableBody>

              <TableFooter>
                <TableRow className="hover:bg-transparent">
                  <TableCell className="sticky left-0 z-10 bg-muted px-3 py-3 align-top font-semibold">Group total</TableCell>
                  {section.columns.map((column) => (
                    <MetricCell key={column.key} metric={data.totals?.[column.key]} />
                  ))}
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </Card>
      ))}
    </div>
  )
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading the group overview">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      {Array.from({ length: 2 }, (_, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ))}
    </div>
  )
}

export function GroupOverviewScreen() {
  const query = useGroupOverview()
  const data = query.data?.data
  const refused = query.error instanceof ApiError && query.error.status === 404

  return (
    <div className="min-w-0">
      <header className="mb-5">
        <h1 className="text-xl font-bold tracking-tight text-foreground lg:text-2xl">Group overview</h1>
        {data && (
          <p className="mt-1 text-sm text-muted-foreground">
            Every institute in your group, side by side. Figures as of {data.as_of}.
          </p>
        )}
      </header>

      {query.isPending && <OverviewSkeleton />}

      {query.isError && refused && (
        <EmptyState
          title="This page is for group administrators."
          action={
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80"
            >
              Back to the dashboard
            </Link>
          }
        />
      )}

      {query.isError && !refused && (
        <ErrorState
          className="py-10"
          title="The group overview could not be loaded"
          description={describeGroupError(query.error, 'Please try again in a moment.')}
          retry={() => void query.refetch()}
        />
      )}

      {data && <GroupOverviewReport data={data} />}
    </div>
  )
}
