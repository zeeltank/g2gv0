'use client'

/**
 * Support > Customer Products: what every customer bought and how far setting it up has got, with what is overdue, waiting on the customer and the open
 * tickets. A row opens that organisation's product; the project columns open the delivery project and its Gantt. The search, the filters and the page are
 * kept in the address (`?q=&status=&productId=&page=`), so a refresh, the Back button and a pasted link open the same view.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress-bar'
import { StatusBadge } from '@/components/ui/status-badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ListPage, ListSearch, NativeSelect, useListQuery, type ListQueryConfig, type ListStatus } from '@/components/shared/scaffolds'
import { projectHref, PROJECTS_ACCESS_LINK } from '@/components/domain/task/project-link'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorMessage, isForbidden, PRODUCT_STATUS, PRODUCT_STATUS_OPTIONS, productLabel, SESSION_GONE, shownDay } from '@/lib/customer-products/format'
import { useProductChoices } from '@/lib/product-picker/use-product-choices'
import { customerProductsService } from '@/services/crm/customer-products'
import type { CustomerProduct, CustomerProductStatus } from '@/types/customer-products'
import { Chip, NoRight } from './states'
import { organizationProductHref } from './use-organization-link'

const PAGE_SIZE = 20
const TITLE = 'Customer Products'
const DESCRIPTION = 'What each customer bought and how far setting it up has got.'

// A module-level constant: `useListQuery` takes it as a dependency.
const LIST_QUERY: ListQueryConfig = {
  filters: {
    status: { default: '', allowed: ['', ...Object.keys(PRODUCT_STATUS)] },
    productId: { default: '' },
  },
}

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; rows: CustomerProduct[]; total: number; lastPage: number }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function CustomerProductsListView() {
  const context = useMemo(() => getLaravelContext(), [])
  const { resolveAccessLink } = useSidebarNavigation()
  const products = useProductChoices(true)
  const { query, setQuery, setSearch, setPage, setFilter } = useListQuery(LIST_QUERY)
  const search = query.q
  const page = query.page
  const productStatus = query.filters.status as CustomerProductStatus | ''
  // Only a number names a product; anything else in the address is not sent.
  const productId = /^\d+$/.test(query.filters.productId) ? query.filters.productId : ''
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (!current) return
      if (!isLaravelContextReady(context)) { setState({ phase: 'error', message: SESSION_GONE }); return }
      setState({ phase: 'loading' })
      customerProductsService.list(context, { search, status: productStatus, productId, page, perPage: PAGE_SIZE })
        .then((response) => {
          if (current) setState({ phase: 'ready', rows: response.data.items, total: response.data.pagination.total, lastPage: response.data.pagination.last_page })
        })
        .catch((error: unknown) => {
          if (current) setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'The customer products could not be loaded.') })
        })
    })
    return () => { current = false }
  }, [context, search, productStatus, productId, page, attempt])

  const narrowed = search !== '' || productStatus !== '' || productId !== ''
  const clear = () => setQuery({ q: '', filters: { status: '', productId: '' } })
  const projects = resolveAccessLink(PROJECTS_ACCESS_LINK)

  if (state.phase === 'forbidden') {
    return (
      <ListPage title={TITLE} description={DESCRIPTION} status="ready">
        <NoRight heading="h2" title="You cannot see customer products" body="This needs View on Organizations or Tickets. Ask an administrator to give your role one of them in Role & Permissions." />
      </ListPage>
    )
  }

  const rows = state.phase === 'ready' ? state.rows : []
  const status: ListStatus = state.phase === 'ready' ? (rows.length === 0 ? 'empty' : 'ready') : state.phase
  // An address can name a page that is no longer there.
  const pastTheEnd = rows.length === 0 && page > 1

  return (
    <ListPage
      title={TITLE}
      description={DESCRIPTION}
      status={status}
      error={state.phase === 'error' ? state.message : undefined}
      onRetry={() => setAttempt((n) => n + 1)}
      empty={pastTheEnd
        ? { title: 'This page is empty', action: <Button type="button" variant="outline" onClick={() => setPage(1)}>Go to the first page</Button> }
        : narrowed
          ? { title: 'Nothing matches these filters', description: 'Try a different search, or widen the filters.', action: <Button type="button" variant="outline" onClick={clear}>Clear filters</Button> }
          : { title: 'No bought products yet', description: 'A won deal adds them, or add one on an organisation’s Products tab.' }}
      toolbar={(
        <>
          <div className="w-full sm:w-72">
            <ListSearch value={search} onSearch={setSearch} placeholder="Search customer, product or project…" label="Search customer, product or project" />
          </div>
          <NativeSelect className="w-44" aria-label="Status" value={productStatus} onChange={(event) => setFilter('status', event.target.value)}>
            <option value="">All statuses</option>
            {PRODUCT_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </NativeSelect>
          {(products.length > 0 || productId !== '') && (
            <NativeSelect className="w-56" aria-label="Product" value={productId} onChange={(event) => setFilter('productId', event.target.value)}>
              <option value="">All products</option>
              {products.map((product) => <option key={product.id} value={String(product.id)}>{product.kind === 'product' ? product.name : product.label}</option>)}
              {productId !== '' && !products.some((product) => String(product.id) === productId) && <option value={productId}>Chosen product</option>}
            </NativeSelect>
          )}
          {narrowed && <Button type="button" variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        </>
      )}
      footer={state.phase === 'ready' && rows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm tabular-nums text-muted-foreground">{state.total} product{state.total === 1 ? '' : 's'}</p>
          {state.lastPage > 1 && (
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-sm tabular-nums text-muted-foreground">Page {page} of {state.lastPage}</span>
              <Button type="button" size="sm" variant="outline" disabled={page >= state.lastPage} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </div>
      ) : undefined}
    >
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <caption className="sr-only">{TITLE}</caption>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Expected</TableHead>
              <TableHead>Waiting on customer</TableHead>
              <TableHead>Open tickets</TableHead>
              <TableHead>Project</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const href = organizationProductHref(resolveAccessLink, row.organizationId, row.id)
              return (
                <TableRow key={row.id} data-customer-row={row.id}>
                  <TableCell className="min-w-44 align-top">
                    <p className="break-words font-medium text-foreground">{row.organizationName ?? 'Organisation'}</p>
                    <p className="text-xs text-muted-foreground">{row.ownerName ?? 'No owner'}</p>
                  </TableCell>
                  <TableCell className="min-w-40 align-top">
                    {href
                      ? <Link href={href} className="break-words font-medium text-primary underline-offset-4 hover:underline">{productLabel(row.productName)}</Link>
                      : <span className="break-words">{productLabel(row.productName)}</span>}
                  </TableCell>
                  <TableCell className="align-top"><StatusBadge size="sm" variant={PRODUCT_STATUS[row.status]?.variant ?? 'inactive'}>{row.statusLabel}</StatusBadge></TableCell>
                  <TableCell className="min-w-32 align-top">
                    {row.progress.total === 0 ? <span className="text-sm text-muted-foreground">No steps</span> : (
                      <div className="space-y-1">
                        <ProgressBar aria-hidden="true" value={row.progress.percent} size="sm" />
                        <p className="text-xs tabular-nums text-muted-foreground">{row.progress.done} of {row.progress.total}</p>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap align-top">
                    <p className="text-sm text-foreground">{shownDay(row.wentLiveOn ?? row.targetDate)}</p>
                    {row.wentLiveOn && <p className="text-xs text-muted-foreground">Went live</p>}
                    {row.overdue && <Chip tone="caution" className="mt-1">Overdue</Chip>}
                  </TableCell>
                  <TableCell className="align-top tabular-nums">{row.waitingOnCustomer > 0 ? <Chip tone="info">{row.waitingOnCustomer}</Chip> : <span className="text-muted-foreground">0</span>}</TableCell>
                  <TableCell className="align-top tabular-nums">{row.openTickets}</TableCell>
                  <TableCell className="whitespace-nowrap align-top">
                    {row.projectId && projects !== '/dashboard' ? (
                      <div className="flex gap-3 text-sm">
                        <Link className="text-primary underline-offset-4 hover:underline" aria-label={`Open the project for ${productLabel(row.productName)}, ${row.organizationName ?? ''}`} href={projectHref(row.projectId, projects)}>Open</Link>
                        <Link className="text-primary underline-offset-4 hover:underline" aria-label={`Gantt for ${productLabel(row.productName)}, ${row.organizationName ?? ''}`} href={projectHref(row.projectId, projects, 'timeline')}>Gantt</Link>
                      </div>
                    ) : <span className="text-sm text-muted-foreground">{row.projectId ? row.projectCode ?? 'Project' : 'Not started'}</span>}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </ListPage>
  )
}
