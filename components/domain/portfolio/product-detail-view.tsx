'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, MoreHorizontal, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { PageTabs, TabPanel, useConfirm, type PageTab } from '@/components/shared/scaffolds'
import type { LaravelContext } from '@/lib/laravel-context'
import { NOTICE_TONE } from '@/lib/org-accounts/tones'
import { activeProductTab, PRODUCT_TAB_LABELS, productTabIds, resolveProductTab, withImplementationTab, type ProductTabId } from '@/lib/portfolio/page-model'
import { ProductImplementationPanel } from '@/components/domain/customer-products/product-implementation-panel'
import { normalizeProductKey, configureHref } from '@/lib/product-selection'
import { salesKitService } from '@/services/product-master/kit-service'
import { productRecordService } from '@/services/product-master/record-service'
import type { PmHistoryRow, PmPaging, PmPriceTotal } from '@/services/product-master/record-types'
import type { PmMeta } from '@/services/product-master/types'
import { PremiumHeader } from '@/components/domain/signals/premium-page'
import { useProducts } from '@/components/domain/signals/product-selector'
import { ProductEditDialog } from './product-edit-dialog'
import { ArchivedChip, SharedChip } from './portfolio-chips'
import { ProductFormDrawer } from './product-form-drawer'
import { ProductProfilePanel } from './product-profile-panel'
import { ProductSalesKit } from './product-sales-kit'
import { useSalesKit } from './product-sales-kit-data'
import { ProductSetupSteps } from './product-setup-steps'
import { RemoveRecordDialog, type RemoveTarget } from './remove-record-dialog'
import { ProductSignalsTab, SubProductsTab, type ArchivedSubProducts, type SubProductsData } from './product-sub-products'
import { HistoryTab } from './sub-product-tabs'

const PER_PAGE = 20

interface MasterFacts { id: number; key: string; name: string; shared: boolean; status: 'active' | 'archived' }

/**
 * One Product on its own page: Overview (the four setup steps and the customer and buyer summary), Sub-products (a paged list, each linking to its own
 * page, with Add sub-product), Signals & ICP and, for a caller who may view it, the Sales Kit. The Product is named by the address, so what is shown is that Product's stored data only. A Product
 * has no ideal customer of its own: each Sub-product has its own. A built-in Product shared by every organisation is read only.
 */
export function ProductDetailView({ context, productKey, implementation = null }: {
  context: LaravelContext
  productKey: string
  /** Given by a route whose caller may view Products: the Implementation tab (linked projects, steps, customers) is then drawn. */
  implementation?: { canEdit: boolean } | null
}) {
  const router = useRouter()
  const { products, loading, error, reload } = useProducts(context)
  const { confirm, confirmDialog } = useConfirm()
  const [tab, setTab] = useState<ProductTabId>('overview')
  const [meta, setMeta] = useState<PmMeta | null>(null)
  const [master, setMaster] = useState<MasterFacts | null>(null)
  const [masterChecked, setMasterChecked] = useState(false)
  const [archivedCount, setArchivedCount] = useState(0)
  // The archived Sub-products are NOT in `subs`: the Sub-products tab and the Signals & ICP tab list the active ones, as the Portfolio list and the header do. They are read only when opened.
  const [archivedSubs, setArchivedSubs] = useState<SubProductsData | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [archivedBusy, setArchivedBusy] = useState(false)
  const [archivedError, setArchivedError] = useState('')
  const [subs, setSubs] = useState<SubProductsData | null>(null)
  const [subsError, setSubsError] = useState('')
  const [subsBusy, setSubsBusy] = useState(false)
  // What the Sub-products add up to, one block per currency: read with the Product's own record, which carries it (empty for a caller who may not view prices).
  const [totals, setTotals] = useState<PmPriceTotal[]>([])
  const [history, setHistory] = useState<{ rows: PmHistoryRow[]; paging: PmPaging } | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [historyBusy, setHistoryBusy] = useState(false)
  const [drawer, setDrawer] = useState<'create-sub-product' | 'create-product' | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  // Delete product: the ask-each-time dialog is drawn only while it is open, so every question starts from a fresh read.
  const [removing, setRemoving] = useState<RemoveTarget | null>(null)

  const show = useCallback((next: ProductTabId) => {
    setTab(next)
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', next)
      window.history.replaceState(null, '', url.toString())
    } catch { /* the address just is not updated */ }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTab(resolveProductTab(new URLSearchParams(window.location.search).get('tab')))
  }, [productKey])

  useEffect(() => {
    let live = true
    productRecordService.meta().then((res) => { if (live) setMeta(res.data) }).catch(() => { /* the buttons stay hidden */ })
    return () => { live = false }
  }, [context])

  const canonicalKey = normalizeProductKey(productKey, products ?? undefined)
  const product = products?.find((p) => p.key === canonicalKey) ?? null

  useEffect(() => {
    if (product && canonicalKey && canonicalKey !== productKey && typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        url.pathname = configureHref(canonicalKey)
        window.history.replaceState(null, '', url.toString())
      } catch {}
    }
  }, [product, canonicalKey, productKey])

  // The Product's own record (its id, whether it is shared or archived): found among the Products by the key Signals knows it by, or by the address's own key for a
  // Product that Signals does not define (the built-in Commercial Bundle and Higher Education are Products of the Portfolio only: they open a page of their own,
  // with their Sub-products, instead of "Product not found").
  const wantedKey = product?.key ?? (canonicalKey || productKey)
  const wantedName = product?.label
  const productsLoaded = products !== null
  useEffect(() => {
    if (!wantedKey || !productsLoaded) return
    let live = true
    productRecordService.everything()
      .then((res) => {
        if (!live) return
        const found = res.data.products.find((p) => p.key === wantedKey || p.signalKey === wantedKey || (wantedName !== undefined && p.name === wantedName))
        setMaster(found ? { id: found.id, key: found.key, name: found.name, shared: found.shared, status: found.status } : null)
        setMasterChecked(true)
      })
      .catch(() => { if (live) { setMaster(null); setMasterChecked(true) } })
    return () => { live = false }
  }, [wantedKey, wantedName, productsLoaded])

  const masterId = master?.id
  // The Sales Kit is read as soon as the Product is known, so its tab can show a count before it is opened. Only a caller whose Sales Kit row says view, on a Product that has a record of its own.
  const kitTab = product !== null && master !== null && meta?.can.kitView === true
  const kit = useSalesKit(salesKitService, masterId, kitTab)
  const loadSubs = useCallback(async (page: number) => {
    if (masterId === undefined) return
    setSubsBusy(true)
    setSubsError('')
    try {
      const [res, archived, record] = await Promise.all([
        // Only the ACTIVE Sub-products (owner, 27 Nov 2026): the tab listed the archived ones too, so Sub-products that had been deleted still looked alive, 22 of them against the 6 in the Portfolio list.
        productRecordService.list({ productId: masterId, page, per: PER_PAGE, status: 'active' }),
        // The archived ones are counted by a second read and opened on request.
        productRecordService.list({ productId: masterId, page: 1, per: 1, status: 'archived' }).catch(() => null),
        // The total is a nicety: the page works without it.
        productRecordService.get(masterId).then((r) => r.data).catch(() => null),
      ])
      setSubs({ rows: res.data, paging: res.meta, can: res.meta.can })
      setArchivedCount(archived ? archived.meta.total : 0)
      setArchivedSubs(null)
      setTotals(record?.priceTotals ?? [])
    } catch (cause) {
      setSubsError(cause instanceof Error ? cause.message : 'The sub-products could not be loaded.')
    } finally {
      setSubsBusy(false)
    }
  }, [masterId])
  useEffect(() => { queueMicrotask(() => { void loadSubs(1) }) }, [loadSubs])

  // The archived Sub-products, read only while they are open (and again after a change that made the list re-read).
  const loadArchived = useCallback(async (page: number) => {
    if (masterId === undefined) return
    setArchivedBusy(true)
    setArchivedError('')
    try {
      const res = await productRecordService.list({ productId: masterId, page, per: PER_PAGE, status: 'archived' })
      setArchivedSubs({ rows: res.data, paging: res.meta, can: res.meta.can })
    } catch (cause) {
      setArchivedError(cause instanceof Error ? cause.message : 'The archived sub-products could not be loaded.')
    } finally {
      setArchivedBusy(false)
    }
  }, [masterId])
  useEffect(() => { if (showArchived && archivedSubs === null && !archivedBusy) queueMicrotask(() => { void loadArchived(1) }) }, [showArchived, archivedSubs, archivedBusy, loadArchived])

  // The Product's own history (its name, its status, what was archived or restored): the same list the Sub-product page shows, read with the Product's own record id.
  const loadHistory = useCallback(async (page: number) => {
    if (masterId === undefined) return
    setHistoryBusy(true)
    setHistoryError('')
    try {
      const r = await productRecordService.history(masterId, { page, per: 20 })
      setHistory({ rows: r.data, paging: r.meta })
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : 'Unable to load the history.')
    } finally {
      setHistoryBusy(false)
    }
  }, [masterId])
  useEffect(() => { if (tab === 'history') queueMicrotask(() => { void loadHistory(1) }) }, [tab, loadHistory])

  const can = meta?.can
  const isAdmin = Boolean(can?.createProduct)

  const changeStatus = async (archive: boolean, alreadyAsked = false) => {
    if (!master || busy) return
    if (archive && !alreadyAsked && !(await confirm({
      title: `Archive ${master.name}?`,
      description: 'It leaves the pickers and the default list. Its sub-products must be archived first. Nothing is deleted, and you can restore it later.',
      confirmLabel: 'Archive',
    }))) return
    setBusy(true)
    try {
      const res = archive ? await productRecordService.archive(master.id) : await productRecordService.restore(master.id)
      setMaster({ ...master, status: res.data.status })
      setNotice({ tone: 'success', text: archive ? 'Archived.' : 'Restored.' })
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : 'This could not be done.' })
    } finally { setBusy(false) }
  }

  const back = (
    <Link href="/signals/portfolio" className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" /> All products
    </Link>
  )

  if (loading || !products) {
    return <div className="w-full space-y-4 p-4 @xl:p-6"><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-64 w-full rounded-2xl" /></div>
  }
  if (error) {
    return <div className="w-full space-y-3 p-4 @xl:p-6">{back}<p role="alert" className="text-sm text-foreground">{error ?? 'Products unavailable.'}</p></div>
  }
  // Still looking for the Product's own record of the Portfolio: a Product that Signals does not define has only that.
  if (!product && !masterChecked) {
    return <div className="w-full space-y-4 p-4 @xl:p-6"><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-64 w-full rounded-2xl" /></div>
  }
  if (!product && !master) {
    return (
      <div className="w-full space-y-3 p-4 @xl:p-6">
        {back}
        <EmptyState title="Product not found" description={`There is no product "${productKey || 'specified'}" in this organisation.`} action={<Button asChild size="sm"><Link href="/signals/portfolio">Go to Product Portfolio</Link></Button>} />
      </div>
    )
  }

  const title = product?.label ?? master?.name ?? productKey
  const forProduct = encodeURIComponent(product?.key ?? master?.key ?? productKey)
  const canAdd = Boolean(can?.createSubProduct) && master?.status !== 'archived'
  // Only an administrator edits a Product's own details, and only one this organisation created (a built-in Product is shared and read only).
  const canEditProduct = product !== null && isAdmin && Boolean(product.custom) && !master?.shared && master?.status !== 'archived'
  // One number for the header and the tab: the ACTIVE Sub-products, like the Portfolio list's (the Sub-products tab also lists the archived ones, so they can be restored).
  const activeCount = subs ? subs.paging.total : (product?.offers.length ?? 0)
  const archivedPart: ArchivedSubProducts = { count: archivedCount, open: showArchived, data: archivedSubs, loading: archivedBusy, error: archivedError, onToggle: () => setShowArchived((open) => !open), onPage: (p) => void loadArchived(p) }
  // A Product that exists only in the Portfolio has no setup steps, no customer summary and no signals of its own: its page is its Sub-products.
  const recordTabs = productTabIds({ full: product !== null, kit: kitTab })
  // A shared built-in Product belongs to no organisation of ours, so it has no implementation of its own.
  const implementationTab = implementation !== null && master !== null && !master.shared
  const tabIds: ProductTabId[] = implementationTab ? withImplementationTab(recordTabs) : recordTabs
  const activeTab = activeProductTab(tab, tabIds)
  const tabs: PageTab[] = tabIds.map((id) => ({ id, label: PRODUCT_TAB_LABELS[id], count: id === 'sub-products' ? activeCount : id === 'kit' ? kit.state.data?.counts.all : undefined }))
  const description = [
    `${activeCount} sub-product${activeCount === 1 ? '' : 's'}`,
    archivedCount > 0 ? `${archivedCount} archived` : null,
    product ? `${product.opportunities_count} opportunit${product.opportunities_count === 1 ? 'y' : 'ies'}` : null,
    product?.portfolio_name ? `Portfolio group: ${product.portfolio_name}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="@container w-full space-y-5 p-4 @xl:p-6">
      {back}
      <PremiumHeader
        title={title}
        badge={<span className="flex flex-wrap items-center gap-2">{master?.shared && <SharedChip />}{master?.status === 'archived' && <ArchivedChip />}</span>}
        description={description}
        actions={
          <>
            {canAdd && <Button size="sm" onClick={() => setDrawer('create-sub-product')}><Plus className="mr-1.5 size-4" aria-hidden="true" />Add sub-product</Button>}
            {product && (
              <Button asChild size="sm" variant={product.ready ? 'default' : 'outline'}>
                <Link href={`/signals?product=${forProduct}`}><Sparkles className="mr-1.5 size-4" aria-hidden="true" /> {product.ready ? 'Review opportunities' : 'Go to Market Signals'}</Link>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="outline" aria-label="More actions"><MoreHorizontal className="size-4" aria-hidden="true" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => { reload(); void loadSubs(1) }}><RefreshCw className="mr-2 size-4" aria-hidden="true" /> Refresh</DropdownMenuItem>
                {isAdmin && <DropdownMenuItem onSelect={() => setDrawer('create-product')}>Add product</DropdownMenuItem>}
                {canEditProduct && <DropdownMenuItem onSelect={() => setEditOpen(true)}>Edit this product</DropdownMenuItem>}
                {isAdmin && master && !master.shared && master.status === 'active' && <DropdownMenuItem onSelect={() => void changeStatus(true)}>Archive this product</DropdownMenuItem>}
                {isAdmin && master && !master.shared && master.status === 'archived' && <DropdownMenuItem onSelect={() => void changeStatus(false)}>Restore this product</DropdownMenuItem>}
                {isAdmin && master && !master.shared && <DropdownMenuItem onSelect={() => setRemoving({ id: master.id, name: master.name, kind: 'product' })}>Delete product</DropdownMenuItem>}
                <DropdownMenuItem asChild><Link href="/signals/portfolio">Browse the full portfolio</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {notice && <div role={notice.tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-3 text-sm ${NOTICE_TONE[notice.tone]}`}>{notice.text}</div>}

      <PageTabs tabs={tabs} active={activeTab} onChange={(id) => show(id as ProductTabId)} label="Product sections" idPrefix="product-page" />

      {product && (
        <TabPanel id="overview" active={activeTab} idPrefix="product-page">
          <div className="space-y-4">
            {product.generation_note && <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm text-foreground">{product.generation_note}</p>}
            <ProductSetupSteps product={product} />
            <ProductProfilePanel product={product} />
            <p className="text-xs text-muted-foreground">
              Each sub-product has its own ICP. <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => show('sub-products')}>Open the sub-products</Button> to see which have one and to set the others up.
            </p>
          </div>
        </TabPanel>
      )}
      <TabPanel id="sub-products" active={activeTab} idPrefix="product-page">
        <SubProductsTab data={subs} totals={totals} error={subsError} loading={subsBusy} canAdd={canAdd} onAdd={() => setDrawer('create-sub-product')} onPage={(p) => void loadSubs(p)} archived={archivedPart} />
      </TabPanel>
      {product && (
        <TabPanel id="signals" active={activeTab} idPrefix="product-page">
          <ProductSignalsTab data={subs} productKey={product.key} error={subsError} />
        </TabPanel>
      )}

      {kitTab && master && (
        <TabPanel id="kit" active={activeTab} idPrefix="product-page">
          <ProductSalesKit productId={master.id} state={kit.state} onReload={kit.reload} onRetry={kit.retry} />
        </TabPanel>
      )}

      {implementationTab && (
        <TabPanel id="implementation" active={activeTab} idPrefix="product-page">
          <ProductImplementationPanel productId={String(master.id)} canEdit={implementation.canEdit} />
        </TabPanel>
      )}

      <TabPanel id="history" active={activeTab} idPrefix="product-page">
        <HistoryTab
          rows={history?.rows ?? null}
          paging={history?.paging ?? null}
          error={historyError}
          loading={historyBusy}
          onPage={(p) => void loadHistory(p)}
          emptyDescription="Every change to this product's details, and every time it was archived or restored, is listed here, with who made it and when."
        />
      </TabPanel>

      <ProductFormDrawer
        open={drawer !== null}
        onOpenChange={(open) => { if (!open) setDrawer(null) }}
        mode={drawer ?? 'create-sub-product'}
        defaultProductId={master?.id}
        onSaved={async (saved) => {
          if (drawer === 'create-product') {
            // The new Product's own page: its key is read back from the record the save made.
            try {
              const created = await productRecordService.get(saved.id)
              router.push(configureHref(created.data.key))
            } catch { reload() }
            return
          }
          setNotice({ tone: 'success', text: 'Sub-product saved.' })
          reload()
          void loadSubs(1)
        }}
      />
      {product && (
        <ProductEditDialog
          context={context}
          open={editOpen}
          product={product}
          onClose={() => setEditOpen(false)}
          onSaved={() => { setNotice({ tone: 'success', text: 'Product saved.' }); reload() }}
        />
      )}
      {removing && (
        <RemoveRecordDialog
          record={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => { setRemoving(null); router.push('/signals/portfolio') }}
          onArchiveInstead={master?.status === 'active' ? () => { setRemoving(null); void changeStatus(true, true) } : undefined}
        />
      )}
      {confirmDialog}
    </div>
  )
}
