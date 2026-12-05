'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  RefreshCw,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import type { ListQuery } from '@/components/shared/scaffolds/list-query'
import { GeoFilterBar } from '@/components/domain/geo/geo-filter-bar'
import { geoFilterFromRecord, geoFilterToRecord, geoRequest, pickGeoFacets } from '@/lib/geo/geo-model'
import { ListSearch } from '@/components/shared/scaffolds/list-search'
import type { LaravelContext } from '@/lib/laravel-context'
import { formatRunDate } from '@/lib/run-dates'
import { ApiError } from '@/services/core'
import {
  opportunitiesService,
  type ClassifiedContextDetails,
  type Opportunity,
  type OpportunityListResponse,
  type OpportunityQuery,
} from '@/services/signals/opportunities'
import type { ContextClassifier } from '@/components/domain/signals/signal-context'
import { SignalCard } from '@/components/domain/signals/scholar-signals-view'
import { FallbackSignals } from '@/components/domain/signals/fallback-signals'
import { ExportCsvButton, ScreenNoticeBanner, type ScreenNotice } from '@/components/domain/signals/signal-export-button'
import { wantsFallback } from '@/lib/signal-fallback'
import { rangeText } from '@/lib/signal-dates'
import { createLatestOnly, listErrorMode, regionSignature } from '@/lib/signal-run-view'
import { reviewStatusOf, summaryTiles } from '@/lib/signals/list-model'
import { isNarrowedHere, listRequest, opportunityListState } from '@/lib/signals/opportunity-query'
import { replaceRow } from '@/lib/signals/opportunity-row'
import { BANNER_TONE } from '@/lib/signals/tones'
import { cn } from '@/lib/utils'

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback)

/** The list's search and page (and the facets a link may carry), kept in the address by the screen around it (the list only reads them and asks to change them). */
export interface SignalListControls {
  query: ListQuery
  setSearch: (q: string) => void
  setPage: (page: number) => void
  /** Clears the search and the facets (not the product). */
  clearFilters: () => void
  /** Replaces some of the address's filters (the Region, State and City ones). Without it the place filter bar is not drawn. */
  setFilters?: (filters: Record<string, string>) => void
}

/** Providers a source can be narrowed to. The server matches them against the stored source_provider (or the connector platform of an older row). */
const SOURCE_PROVIDERS = [
  { value: 'all', label: 'All providers' }, { value: 'linkedin', label: 'LinkedIn' }, { value: 'facebook', label: 'Facebook' }, { value: 'instagram', label: 'Instagram' },
  { value: 'youtube', label: 'YouTube' }, { value: 'x', label: 'X' }, { value: 'reddit', label: 'Reddit' }, { value: 'pinterest', label: 'Pinterest' },
  { value: 'telegram', label: 'Telegram' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'claude', label: 'Claude' }, { value: 'gpt', label: 'ChatGPT' },
  { value: 'deepseek', label: 'DeepSeek' }, { value: 'gemini', label: 'Gemini' },
] as const

/** The source tabs. Each value is what the server's `source` filter takes; the older `generated` is the Web Search tab's former name. */
const SOURCE_TABS: readonly { value: NonNullable<OpportunityQuery['source']>; label: string }[] = [
  { value: 'all', label: 'All Sources' },
  { value: 'web_search', label: 'Web Search' },
  { value: 'llm', label: 'LLM Models' },
  { value: 'connectors', label: 'Connectors' },
  { value: 'ingestion', label: 'Website / Documents' },
  { value: 'manual', label: 'Manually Added' },
]

/** Which signals by Market Context status: assigned to a context, waiting to be classified, or flagged for a look. */
const CONTEXT_TABS: readonly { value: NonNullable<OpportunityQuery['contextStatus']>; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'needs_review', label: 'Needs review' },
]

/** What each of the four counts means, under its number. */
const TILE_HINTS = [
  { icon: Layers, hint: 'Matching the search and filters' },
  { icon: Clock, hint: 'Not decided on yet' },
  { icon: CheckCircle2, hint: 'Contacted, reviewed or not relevant' },
  { icon: Flame, hint: 'Leaving out the not relevant ones' },
] as const

/**
 * Unified Signals List and Dashboard:
 * Four counts from the server, the source tabs (All Sources, Web Search, LLM Models, Connectors, Website / Documents, Manually Added), the Market Context status tabs (All, Assigned, Unassigned, Needs review), search, Export CSV, and the signals as cards. It reads stored
 * rows only; choosing filters or pagination never starts research. The list is filtered by the screen's own selectors (sub-product, ICP type, places:
 * `scope_filter`, each one narrowing only when it is set), not by boxes of its own. The search and the page live in the address (`controls`), so a
 * refresh, the Back button and a pasted link open the same view.
 */
export function SignalList({
  context,
  productKey,
  productLabel,
  productMasterId = null,
  runDate,
  allDates,
  refreshKey,
  onTotal,
  dayInfo,
  offerId,
  customerModel = 'b2b',
  regions = [],
  runId = null,
  dateFrom,
  dateTo,
  keepUnclassified = false,
  keepUnscoped = false,
  controls,
}: {
  context: LaravelContext
  /** A product key, or 'all' for every product. */
  productKey: string
  productLabel: string
  /** Only the signals filed under this Product Master record (the Signal Review's meaning of a number in the address). */
  productMasterId?: number | null
  /** YYYY-MM-DD of a successful run, or null when viewing all dates or when the product has none yet. */
  runDate: string | null
  allDates?: boolean
  refreshKey: number
  onTotal?: (total: number | null) => void
  /** What that day's runs did (from the run history), used to explain an empty day. */
  dayInfo?: { searches: number; sources: number; organisations: number; rejected: number; note: string | null } | null
  /** The selectors, as filters: a sub-product (none = every one), an ICP type (null = every type), places (none = every place). */
  offerId?: string | null
  customerModel?: 'b2b' | 'b2c' | 'b2g' | null
  regions?: { country: string; state?: string; city?: string }[]
  /** The research run whose signals to show. Set right after a run finishes. */
  runId?: number | null
  dateFrom?: string | null
  dateTo?: string | null
  /** The ICP type / places selectors are still on their untouched default: do not hide signals that have no customer model / region stored. */
  keepUnclassified?: boolean
  keepUnscoped?: boolean
  controls: SignalListControls
}) {
  const { query } = controls
  const searchParams = useSearchParams()
  // Status, freshness, fit and order are no longer boxes on the screen; a link made for the Signal Review can still carry them, and they still apply.
  const { q, sort, page } = query
  const status = query.filters.status ?? 'all'
  const freshness = query.filters.freshness ?? 'all'
  const fit = query.filters.fit ?? 'all'
  // The place filter (Region, State, City) lives in the address too. Read out as text so the request below is rebuilt only when the place really changes.
  const { zone: geoZone, state: geoState, city: geoCity } = geoFilterToRecord(geoFilterFromRecord(query.filters))
  const geoFilter = useMemo(() => geoFilterFromRecord({ zone: geoZone, state: geoState, city: geoCity }), [geoZone, geoState, geoCity])

  const [sourceTab, setSourceTab] = useState<NonNullable<OpportunityQuery['source']>>('all')
  useEffect(() => {
    const requestedSource = searchParams?.get('signalSource')
    if (requestedSource === 'llm') {
      setSourceTab('llm')
      return
    }
    if (!requestedSource) setSourceTab('all')
  }, [searchParams])
  const [sourceProvider, setSourceProvider] = useState('all')
  const [contextTab, setContextTab] = useState<NonNullable<OpportunityQuery['contextStatus']>>('all')
  const [data, setData] = useState<OpportunityListResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // What the last export said (saved, cut short, nothing to export, cancelled, failed), until it is put away.
  const [exportNotice, setExportNotice] = useState<ScreenNotice | null>(null)
  const latest = useRef(createLatestOnly())
  const everyProduct = productKey === 'all'

  // Another product or another day: nothing of the previous view stays on screen, and the list goes back to page one. Not on the first render: a link
  // that opens on page three must stay on page three.
  const regionsKey = regionSignature(regions)
  const scope = [productKey, productMasterId ?? '', runDate ?? '', allDates ? 1 : 0, dateFrom ?? '', dateTo ?? '', offerId ?? '', customerModel ?? 'all', regionsKey, runId ?? ''].join('|')
  const lastScope = useRef(scope)
  const { setPage } = controls
  useEffect(() => {
    if (lastScope.current === scope) return
    lastScope.current = scope
    setData(null); setError(null); setSourceTab('all')
    if (page > 1) setPage(1)
  }, [scope, page, setPage])

  // What the list asks the server for: the screen's scope (product, day, source tab), the selectors as FILTERS (`scopeFilter`: the sub-product, the ICP type
  // and the places each narrow the list only when they are set; a chosen place also matches the places inside it) and the address's search, facets, order and
  // page. The CSV export reads every page of this SAME request (the button below), so the file is the list without the paging.
  const request = useMemo((): OpportunityQuery => ({
    product: productKey,
    productMasterId: productMasterId ?? undefined,
    offerId: offerId ?? undefined,
    customerModel: customerModel ?? undefined,
    regions: regions.length > 0 ? regions : undefined,
    scopeFilter: true,
    // The place filter, on top of the generation scope above (the two both apply), and `geo_facets=1` so the answer carries the options and their counts.
    geo: geoRequest(geoFilter),
    runDate: allDates || dateFrom ? undefined : (runDate ?? undefined),
    from: dateFrom ?? undefined,
    to: dateTo ?? undefined,
    runId: runId ?? undefined,
    ...listRequest({ q, sort, dir: 'desc', page, filters: { product: '', status, freshness, fit } }),
    expired: 'include',
    // The server narrows by tab before paging, so the totals and pages are those of the tab.
    source: sourceTab,
    ...(sourceProvider !== 'all' ? { sourceProvider } : {}),
    ...(contextTab !== 'all' ? { contextStatus: contextTab } : {}),
    includeUnclassified: keepUnclassified && customerModel !== null ? true : undefined,
    includeUnscoped: keepUnscoped && regions.length > 0 ? true : undefined,
  }), [productKey, productMasterId, offerId, customerModel, regions, allDates, dateFrom, runDate, dateTo, runId, q, sort, page, status, freshness, fit, sourceTab, sourceProvider, contextTab, keepUnclassified, keepUnscoped, geoFilter])

  const load = useCallback(async () => {
    if (!allDates && !runDate && !dateFrom) {
      latest.current.invalidate()
      setData(null)
      onTotal?.(null)
      return
    }
    const ticket = latest.current.next()
    setLoading(true)
    try {
      const res = await opportunitiesService.list(context, request)
      if (!latest.current.isLatest(ticket)) return
      setData(res)
      setError(null)
      onTotal?.(res.meta.total)
    } catch (e) {
      if (!latest.current.isLatest(ticket)) return
      setError(errMsg(e, 'Could not load the signals.'))
    } finally {
      if (latest.current.isLatest(ticket)) setLoading(false)
    }
  }, [context, request, allDates, runDate, dateFrom, onTotal])

  useEffect(() => {
    let live = true
    Promise.resolve().then(() => { if (live) void load() })
    return () => { live = false }
  }, [load, refreshKey])

  // A card changed (a decision, a lead): the row is replaced in place and the counts move with it, so what is on screen agrees without a reload.
  const changed = useCallback((next: Opportunity) => setData((current) => (current ? replaceRow(current, next) : current)), [])

  // A link or a refresh can hold a page past the end (signals were decided or removed since): go to the last page, not to an empty list with no pager.
  const rowsOnPage = data?.data.length
  const matching = data?.meta.total ?? 0
  const lastPage = data?.meta.last_page ?? 1
  useEffect(() => {
    if (rowsOnPage === 0 && matching > 0 && page > lastPage) setPage(Math.max(1, lastPage))
  }, [rowsOnPage, matching, lastPage, page, setPage])

  // The server already applied the source tab (before paging), so what it sent is what is shown.
  const items = useMemo(() => data?.data ?? [], [data])

  // "Assign Market Context" on an unassigned card: preview first (nothing is saved), then save. The organisation and the person come from the session.
  const productOptions = data?.filters?.products
  const classifier = useMemo<ContextClassifier>(() => ({
    products: productOptions ?? [],
    preview: async (id, body) => {
      const res = await opportunitiesService.classifyContext(context, id, body, true)
      return (res.data as { context: ClassifiedContextDetails }).context
    },
    save: async (id, body) => (await opportunitiesService.classifyContext(context, id, body)).data as Opportunity,
  }), [context, productOptions])

  const resetPage = () => { if (page > 1) setPage(1) }

  if (!allDates && !runDate && !dateFrom) {
    return (
      <EmptyState
        title="No successful research dates yet"
        description={`Press Generate Signals to run research for ${productLabel}. Its results are kept here.`}
      />
    )
  }

  const errorMode = listErrorMode(error, data !== null)
  if (errorMode === 'replace') {
    return <ErrorState title="Could not load the signals" description={error ?? ''} retry={() => void load()} />
  }

  // "No signals yet" for an organisation that has none, "No signals match these filters" (with a way out) for a search, a facet, a status or a source
  // tab that matched nothing. The product is the scope of the screen, not a filter of it.
  const emptyKind = opportunityListState({ loaded: data !== null, error: '', rows: items.length, summaryTotal: data?.summary.total ?? 0, query })
  const filtered = emptyKind === 'filtered-empty' || isNarrowedHere(query) || sourceTab !== 'all' || sourceProvider !== 'all' || contextTab !== 'all'
  const reasons = data?.filters?.review_reasons ?? []
  const statusWord = reviewStatusOf(status) ?? ''

  return (
    <div className="space-y-5" aria-busy={loading}>
      {/* The four counts, from the server: what the list would hold with the search and the filters, whatever page it is on. */}
      {data && (
        <div role="group" aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
          {summaryTiles(data.summary).map((tile, index) => {
            const { icon: Icon, hint } = TILE_HINTS[index]
            return (
              <div key={tile.label} className="premium-card rounded-2xl border border-border/70 bg-card p-4 shadow-xs transition-shadow hover:shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{tile.label}</span>
                  <div className="rounded-lg bg-muted p-2 text-foreground">
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-foreground">{tile.value}</div>
                <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
              </div>
            )
          })}
        </div>
      )}

      {/* Tabs and Controls Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Source Tabs */}
          <div className="flex flex-wrap items-center gap-3">
            <div role="tablist" aria-label="Signal source tabs" className="inline-flex flex-wrap rounded-xl bg-muted/60 p-1 text-xs font-medium">
              {SOURCE_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={sourceTab === tab.value}
                  onClick={() => { setSourceTab(tab.value); setSourceProvider('all'); resetPage() }}
                  className={`rounded-lg px-3 py-1.5 transition-all ${
                    sourceTab === tab.value
                      ? 'bg-card text-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {/* Provider inside the source (LinkedIn, X, Claude ...). Additive: "All providers" is the old behaviour. */}
            {(sourceTab === 'llm' || sourceTab === 'connectors') && <select aria-label="Filter by source provider" value={sourceProvider} onChange={(e) => { setSourceProvider(e.target.value); resetPage() }} className="h-8 rounded-xl border border-border bg-card px-2 text-xs font-medium text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="signal-source-provider">
              {SOURCE_PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>}
            {/* Market Context status: kept apart from the source. Unassigned signals are never drawn as assigned. */}
            <div role="tablist" aria-label="Market Context status tabs" className="inline-flex flex-wrap rounded-xl bg-muted/60 p-1 text-xs font-medium">
              {CONTEXT_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={contextTab === tab.value}
                  onClick={() => { setContextTab(tab.value); resetPage() }}
                  className={`rounded-lg px-3 py-1.5 transition-all ${
                    contextTab === tab.value
                      ? 'bg-card text-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Refresh records"
            aria-label="Refresh records"
            disabled={loading}
            onClick={() => void load()}
            className="h-9 w-9 p-0"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {/* Search and Export CSV. The filters are the selectors above (Main Product, Sub-Product, ICP Type, Region); they wrap, so a narrow screen never scrolls sideways. */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:max-w-sm sm:flex-1">
            <ListSearch value={q} onSearch={controls.setSearch} placeholder="Search by company or summary…" label="Search signals" />
          </div>
          {/* Every page of what the list asks for (the filters above are in it, the place too), up to the file's cap; works in every scope. The options are not asked for again on each page. */}
          <ExportCsvButton label="Export CSV" read={(exportPage, size) => opportunitiesService.list(context, { ...request, geo: geoRequest(geoFilter, { facets: false }), page: exportPage, perPage: size })} onNotice={setExportNotice} />
        </div>
        {/* Region, State and City: the options come with the list itself (`geo_facets`), so each says how many signals it picks; nothing is drawn until the server says it can filter by place. */}
        {controls.setFilters && <GeoFilterBar value={geoFilter} facets={pickGeoFacets(data)} onChange={(next) => controls.setFilters?.(geoFilterToRecord(next))} loading={loading} />}
        {exportNotice && <ScreenNoticeBanner notice={exportNotice} onDismiss={() => setExportNotice(null)} />}
      </div>

      {errorMode === 'beside' && (
        <p role="alert" className={cn('rounded-lg border p-2.5 text-xs', BANNER_TONE.error)}>
          Could not refresh the signals: {error}. The list below is what was loaded before.{' '}
          <button type="button" className="font-medium underline" onClick={() => void load()}>Try again</button>
        </p>
      )}

      {/* Unified Opportunities List */}
      {!data ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        !allDates && runDate && wantsFallback({ itemCount: items.length, search: q, view: 'all', status: statusWord, loaded: !loading, narrowed: fit !== 'all' || freshness !== 'all' }) ? (
          <FallbackSignals
            context={context}
            productKey={productKey}
            productLabel={productLabel}
            chosenDate={runDate}
            refreshKey={refreshKey}
            offerId={offerId}
            customerModel={customerModel}
            regions={regions}
            empty={
              <EmptyState
                title={`No saved ${productLabel} signals yet`}
                description={`Press Generate Signals to run research for ${productLabel}. Its results are kept here by date.`}
                action={dayInfo ? (
                  <div className="max-w-xl space-y-1 text-left text-xs text-muted-foreground">
                    <p>What the {formatRunDate(runDate)} run did: {dayInfo.searches} searches, {dayInfo.sources} pages found, {dayInfo.organisations} organisations looked at, {dayInfo.rejected} failed the checks.</p>
                    {dayInfo.note && <p className="break-words">{dayInfo.note}</p>}
                  </div>
                ) : undefined}
              />
            }
          />
        ) : (
          <EmptyState
            title={filtered ? 'No signals match these filters' : (everyProduct ? 'No saved signals yet' : (allDates ? `No saved ${productLabel} signals yet` : 'No signals match these filters'))}
            description={
              filtered
                ? 'Try adjusting your search, the source tab or the date, or change the selectors above.'
                : (everyProduct ? 'Choose a product and press Generate Signals to run research for it. Its results are kept here.' : (allDates ? `Press Generate Signals to run research for ${productLabel}.` : 'Try a different filter or search.'))
            }
            action={filtered ? <Button type="button" variant="outline" onClick={controls.clearFilters}>Clear filters</Button> : undefined}
          />
        )
      ) : (
        <div className="space-y-4">
          {items.map((o, i) => (
            <div key={o.id} className="premium-rise" style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
              <SignalCard o={o} reasons={reasons} products={data.filters?.products} classifier={classifier} onChanged={changed} runDateLabel={o.report_date ? formatRunDate(o.report_date) : null} />
            </div>
          ))}

          {/* Pagination Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {rangeText(data.meta.page, data.meta.per_page, data.meta.total) ?? ''}
            </span>
            {data.meta.last_page > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {page} of {data.meta.last_page}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={page >= data.meta.last_page || loading}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
