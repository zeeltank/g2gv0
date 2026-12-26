'use client'

/**
 * The Products tab of an organisation: what it bought, how far setting each up has got, what the customer is shown, and the updates sent to them.
 * A won deal adds a product by itself; "Add product" is for the others.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Package, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAssignableEmployees } from '@/components/domain/crm/lead-employees'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorMessage, isForbidden, PRODUCT_STATUS, productLabel, progressText, SESSION_GONE, shownDay } from '@/lib/customer-products/format'
import { cn } from '@/lib/utils'
import { customerProductsService } from '@/services/crm/customer-products'
import type { Organization } from '@/types/crm'
import type { CustomerProduct, CustomerProductDetail } from '@/types/customer-products'
import { AddProductDialog } from './add-product-dialog'
import { CustomerProductPanel } from './customer-product-panel'
import { CustomerUpdates } from './customer-updates'
import { Chip, ListSkeleton, NoRight, Notice, type NoticeValue } from './states'

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; rows: CustomerProduct[] }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function OrganizationProductsTab({ organization, initialProductId = null, canEdit, onProducts }: {
  organization: Pick<Organization, 'id' | 'name'>
  /** A link asks for one product (`?tab=products&product=7`). */
  initialProductId?: string | null
  canEdit: boolean
  /**
   * The page that holds this tab (the organization's Products & Projects tab) is told what the products are once they are known, and again after each change (a product added, removed, or
   * started: its delivery project is then known): the list, or `null` when it could not be read (no right, or an error). It is not called while the list is loading.
   */
  onProducts?: (products: CustomerProduct[] | null) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const employees = useAssignableEmployees(context, canEdit)
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [selectedId, setSelectedId] = useState<string | null>(initialProductId)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [updatesKey, setUpdatesKey] = useState(0)

  const load = useCallback(() => {
    if (!isLaravelContextReady(context)) { setState({ phase: 'error', message: SESSION_GONE }); return }
    setState({ phase: 'loading' })
    customerProductsService.list(context, { organizationId: organization.id, perPage: 100 })
      .then((response) => setState({ phase: 'ready', rows: response.data.items }))
      .catch((error: unknown) => setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'The products could not be loaded.') }))
  }, [context, organization.id])

  useEffect(() => { queueMicrotask(load) }, [load])

  useEffect(() => {
    if (state.phase === 'ready') onProducts?.(state.rows)
    else if (state.phase !== 'loading') onProducts?.(null)
  }, [state, onProducts])

  if (state.phase === 'loading') return <ListSkeleton label="Loading products" />
  if (state.phase === 'forbidden') return <NoRight title="You cannot see bought products" body="Your role does not include View on Organizations. Ask an administrator to give it in Role & Permissions." />
  if (state.phase === 'error') return <ErrorState title="Products not loaded" description={state.message} retry={load} />

  const rows = state.rows
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0] ?? null

  const changed = (detail: CustomerProductDetail) => {
    const before = rows.find((row) => row.id === detail.id)
    // A new expected date publishes an update by itself: the list below is read again.
    if (before && before.targetDate !== detail.targetDate) setUpdatesKey((key) => key + 1)
    setState((current) => (current.phase === 'ready' ? { phase: 'ready', rows: current.rows.map((row) => (row.id === detail.id ? detail : row)) } : current))
  }

  const removed = (id: string) => {
    setState((current) => (current.phase === 'ready' ? { phase: 'ready', rows: current.rows.filter((row) => row.id !== id) } : current))
    setSelectedId(null)
    setNotice({ tone: 'success', text: 'Product removed.' })
    setUpdatesKey((key) => key + 1)
  }

  const added = (detail: CustomerProductDetail, message: string) => {
    setAdding(false)
    setState((current) => (current.phase === 'ready' ? { phase: 'ready', rows: [detail, ...current.rows] } : current))
    setSelectedId(detail.id)
    setNotice({ tone: 'success', text: message })
  }

  const addButton = canEdit ? (
    <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1 size-4" aria-hidden="true" />Add product</Button>
  ) : undefined

  return (
    <div className="space-y-4" data-organization-products>
      <Notice notice={notice} />
      {rows.length === 0 || !selected ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden="true" />}
          title="No products yet"
          description="A deal marked Closed Won with a product adds it here. Add the ones bought before, or outside a deal."
          action={addButton}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(240px,300px)_1fr]">
          <nav aria-label="Bought products" className="space-y-2">
            <ul className="space-y-2">
              {rows.map((row) => {
                const current = row.id === selected.id
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      data-product-row={row.id}
                      aria-current={current ? 'true' : undefined}
                      onClick={() => setSelectedId(row.id)}
                      className={cn(
                        'block w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                        current ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-muted/50',
                      )}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-semibold text-foreground">{productLabel(row.productName)}</span>
                        <StatusBadge size="sm" variant={PRODUCT_STATUS[row.status]?.variant ?? 'inactive'}>{row.statusLabel}</StatusBadge>
                      </span>
                      <span className="mt-1.5 block text-xs text-muted-foreground">{progressText(row.progress)}</span>
                      {row.targetDate && !row.wentLiveOn && <span className="block text-xs text-muted-foreground">Expected {shownDay(row.targetDate)}</span>}
                      {(row.overdue || row.waitingOnCustomer > 0 || !row.portalVisible) && (
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {row.overdue && <Chip tone="caution">Overdue</Chip>}
                          {row.waitingOnCustomer > 0 && <Chip tone="info">Waiting on customer: {row.waitingOnCustomer}</Chip>}
                          {!row.portalVisible && <Chip tone="muted">Hidden</Chip>}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
            {addButton}
          </nav>
          <div className="min-w-0">
            <CustomerProductPanel
              key={selected.id}
              context={context}
              recordId={selected.id}
              canEdit={canEdit}
              employees={employees}
              onChanged={changed}
              onRemoved={removed}
            />
          </div>
        </div>
      )}

      <CustomerUpdates context={context} organizationId={organization.id} products={rows} canEdit={canEdit} reloadKey={updatesKey} />

      <AddProductDialog
        open={adding}
        onOpenChange={setAdding}
        context={context}
        organizationId={organization.id}
        organizationName={organization.name}
        employees={employees}
        onAdded={added}
      />
    </div>
  )
}
