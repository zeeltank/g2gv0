'use client'

import { ProductMatchBadge } from '@/components/domain/signals/product-match-panel'
import { hasProductMatch, productMatchOf } from '@/lib/signals/product-match'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Link as LinkIcon,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { apiErrorText } from '@/lib/api-messages'
import { ConnectorCategorySwitch, type ConnectorCategory } from '@/components/domain/signals/connector-category-switch'
import { GeoFilterBar } from '@/components/domain/geo/geo-filter-bar'
import { emptyGeoFilter, geoActive, geoRequest, pickGeoFacets, type GeoFacets, type GeoFilter } from '@/lib/geo/geo-model'
import { DataConnectorsPanel } from '@/components/domain/signals/data-connectors-panel'
import { AiSignalConnectors } from '@/components/domain/signals/ai-signal-connectors'
import { SignalsReceived } from '@/components/domain/signals/signals-received'
import { IngestionHistory } from '@/components/domain/signals/ingestion-history'
import { ProductSelector, ProductSetupNotice, useProducts, useSelectedProduct } from '@/components/domain/signals/product-selector'
import {
  INGESTION_FILE_ACCEPT,
  INGESTION_MAX_FILE_MB,
  INGESTION_SUPPORTED_SUMMARY,
  validateIngestionFile,
} from '@/lib/signals/ingestion-files'
import {
  opportunitiesService,
  type IngestionSourceDetail,
  type IngestionSourceInfo,
  type Opportunity,
} from '@/services/signals/opportunities'
import { BusinessOpportunityMatchingModal } from '../organization/department-management/business-opportunity-matching-modal'

const POLL_INTERVAL_MS = 2500
const MAX_POLLS = 120

export function IngestionEngineView() {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)

  // Every document and link is added for ONE product, and only that product's documents are listed.
  const { products, loading: productsLoading, error: productsError } = useProducts(context)
  const [product, setProduct] = useSelectedProduct(context, products, { allowAll: false })
  const selectedProduct = products?.find((p) => p.key === product)

  // Input state
  // Which of the two tools is open under the product bar.
  const [section, setSection] = useState<'connectors' | 'document'>('connectors')
  const [connectorCategory, setConnectorCategory] = useState<ConnectorCategory>('social')
  // Bumped when something was imported or synced, so the Signals Received lists reload.
  const [receivedKey, setReceivedKey] = useState(0)
  const bumpReceived = () => setReceivedKey((k) => k + 1)
  const [urlInput, setUrlInput] = useState('')
  const [fileInput, setFileInput] = useState<File | null>(null)
  // The Market Context the page or document is submitted with. Without a customer type its signals are saved Unassigned (and can be classified later).
  const [customerModel, setCustomerModel] = useState<'' | 'b2b' | 'b2c' | 'b2g'>('')
  const [dragging, setDragging] = useState(false)
  // Same limits the server enforces; the server stays the authority.
  const pickFile = (f?: File | null) => {
    if (!f) return
    const problem = validateIngestionFile(f)
    if (problem) {
      setSubmitError(problem)
      return
    }
    setSubmitError(null)
    setFileInput(f)
  }
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)   // synchronous double-submit guard (state alone updates a render later)
  const [actionError, setActionError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // The place filter (Region, State, City) of the items read. This screen keeps nothing in the address (it is also a tab of another screen), so the choice is held here; the options come back with the list
  // (`geo_facets`) and the bar is drawn once the server says it can filter by place. A source that has signals in two places is listed under both, so the options' counts are not a total and none is shown.
  const [place, setPlace] = useState<GeoFilter>(emptyGeoFilter())
  const [geoFacets, setGeoFacets] = useState<GeoFacets | null>(null)
  const geoParams = useMemo(() => geoRequest(place), [place])
  const placeOn = geoActive(place)

  // Recent sources list & active source selection
  const [sources, setSources] = useState<IngestionSourceInfo[]>([])
  const [activeSourceId, setActiveSourceId] = useState<number | null>(null)
  const [activeDetail, setActiveDetail] = useState<IngestionSourceDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  // Modal for matching
  const [matchFinding, setMatchFinding] = useState<IngestionSourceDetail['findings'][0] | null>(null)

  const pollCount = useRef(0)
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadSources = useCallback(async () => {
    if (!ready || !product) return
    try {
      const res = await opportunitiesService.listSources(context, product, geoParams)
      setSources(res.data)
      setGeoFacets(pickGeoFacets(res))
      if (res.data.length > 0 && activeSourceId === null) {
        setActiveSourceId(res.data[0].id)
      }
    } catch {
      // Ignored
    }
  }, [context, ready, activeSourceId, product, geoParams])

  const loadActiveDetail = useCallback(async (sourceId: number) => {
    if (!ready) return
    setLoadingDetail(true)
    try {
      const res = await opportunitiesService.getSource(context, sourceId)
      setActiveDetail(res.data)
      return res.data
    } catch {
      setActiveDetail(null)
      return null
    } finally {
      setLoadingDetail(false)
    }
  }, [context, ready])

  // Switching product shows only that product's documents: nothing from the previous one stays on screen.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSources([]); setActiveSourceId(null); setActiveDetail(null)
  }, [product])

  // Initial load
  useEffect(() => {
    let live = true
    Promise.resolve().then(() => { if (live) void loadSources() })
    return () => { live = false }
  }, [loadSources])

  // Load detail when active source changes
  useEffect(() => {
    let live = true
    if (activeSourceId) Promise.resolve().then(() => { if (live) void loadActiveDetail(activeSourceId) })
    return () => { live = false }
  }, [activeSourceId, loadActiveDetail])

  // Polling for generating source
  useEffect(() => {
    if (!activeDetail || activeDetail.processing_status !== 'generating') return

    const poll = async () => {
      if (pollCount.current++ > MAX_POLLS) return
      const updated = await loadActiveDetail(activeDetail.id)
      if (updated && updated.processing_status !== 'generating') {
        loadSources()
        return
      }
      pollTimer.current = setTimeout(poll, POLL_INTERVAL_MS)
    }

    pollTimer.current = setTimeout(poll, POLL_INTERVAL_MS)
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current)
    }
  }, [activeDetail?.processing_status, activeDetail?.id, loadActiveDetail, loadSources])

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetUrl = urlInput.trim()
    if (!targetUrl || !ready || submittingRef.current) return
    setActionError(null)
    if (!product) { setSubmitError('Choose a product first.'); return }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await opportunitiesService.addUrl(context, targetUrl, product, customerModel ? { customerModel } : undefined)
      setUrlInput('')
      await loadSources()
      setActiveSourceId(res.data.id)
      pollCount.current = 0
    } catch (err) {
      setSubmitError(apiErrorText(err, 'Failed to ingest URL'))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fileInput || !ready || submittingRef.current) return
    setActionError(null)
    if (!product) { setSubmitError('Choose a product first.'); return }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await opportunitiesService.upload(context, fileInput, product, customerModel ? { customerModel } : undefined)
      setFileInput(null)
      await loadSources()
      setActiveSourceId(res.data.id)
      pollCount.current = 0
    } catch (err) {
      setSubmitError(apiErrorText(err, 'Failed to ingest document'))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleRetry = async () => {
    if (!activeDetail || !ready) return
    try {
      await opportunitiesService.analyze(context, activeDetail.id)
      pollCount.current = 0
      loadActiveDetail(activeDetail.id)
    } catch (err) {
      setActionError(apiErrorText(err, 'Failed to trigger retry'))
    }
  }

  const handleDelete = async () => {
    if (!activeDetail || !ready) return
    if (!confirm('Are you sure you want to remove this ingested source and its generated findings?')) return
    try {
      await opportunitiesService.deleteSource(context, activeDetail.id)
      setActiveDetail(null)
      const remaining = sources.filter((s) => s.id !== activeDetail.id)
      setSources(remaining)
      if (remaining.length > 0) {
        setActiveSourceId(remaining[0].id)
      } else {
        setActiveSourceId(null)
      }
    } catch (err) {
      setActionError(apiErrorText(err, 'Failed to delete source'))
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <div className="space-y-2">
          <ProductSelector products={products} loading={productsLoading} error={productsError} value={product} onChange={setProduct} allowAll={false} fullWidth />
          <ProductSetupNotice product={selectedProduct} />
        </div>
        {actionError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{actionError}</p>}
      </div>

      {/* Two tools, one click each */}
      <div role="tablist" aria-label="Ingestion tools" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {([
          { key: 'connectors', label: 'Connectors', hint: 'YouTube, LinkedIn, Facebook, Instagram, web pages', Icon: Layers },
          { key: 'document', label: 'Page or document', hint: 'Analyse one link or file', Icon: FileText },
        ] as const).map(({ key, label, hint, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            onClick={() => setSection(key)}
            className={`flex min-h-16 items-center justify-center gap-3 rounded-2xl border px-4 py-3 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${section === key ? 'border-primary bg-primary text-primary-foreground shadow-md shadow-primary/20' : 'border-border bg-card text-foreground shadow-xs hover:border-primary/40 hover:bg-primary/5'}`}
          >
            <Icon className="size-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-base font-semibold leading-tight">{label}</span>
              <span className={`hidden text-xs sm:block ${section === key ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>{hint}</span>
            </span>
          </button>
        ))}
      </div>

      {section === 'connectors' && (
        <div role="tabpanel">
          <ConnectorCategorySwitch
            value={connectorCategory}
            onChange={setConnectorCategory}
            socialContent={(
              <div className="space-y-6" data-testid="social-connectors-content">
                <DataConnectorsPanel
                  context={context}
                  productKey={product || null}
                  products={products}
                  onSyncCompleted={() => { loadSources(); bumpReceived() }}
                />
                <SignalsReceived workspace="social" context={context} active={section === 'connectors' && connectorCategory === 'social'} refreshKey={receivedKey} />
              </div>
            )}
            llmContent={(
              <div className="space-y-6">
                <AiSignalConnectors productKey={product || null} onSyncCompleted={() => { loadSources(); bumpReceived() }} />
                <SignalsReceived workspace="llm" context={context} active={section === 'connectors' && connectorCategory === 'llm'} refreshKey={receivedKey} />
              </div>
            )}
          />
        </div>
      )}

      {section === 'document' && (
        <div role="tabpanel" className="space-y-6">
      {/* 2. Analyse a page or document: one long bar; a paperclip attaches a file to the same bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">Analyse page or document</h2>
          <p className="text-xs text-muted-foreground">Paste a website, article or tender link, or attach a file ({INGESTION_SUPPORTED_SUMMARY} up to {INGESTION_MAX_FILE_MB}MB). The signals appear below.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="ingest-customer-type" className="font-medium text-foreground">Customer type</label>
          <select
            id="ingest-customer-type"
            value={customerModel}
            disabled={submitting}
            onChange={(e) => setCustomerModel(e.target.value as typeof customerModel)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="">Not chosen (signals are saved Unassigned)</option>
            <option value="b2b">B2B Customer Acquisition</option>
            <option value="b2c">B2B Partner Acquisition</option>
            <option value="b2g">B2G - Government</option>
          </select>
        </div>

        <form
          onSubmit={(e) => (fileInput ? handleFileUpload(e) : handleUrlSubmit(e))}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            {fileInput ? (
              <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background pl-3 pr-1 text-xs">
                <FileText className="size-4 shrink-0 text-primary" />
                <span className="flex-1 truncate text-foreground">{fileInput.name}</span>
                <button
                  type="button"
                  onClick={() => setFileInput(null)}
                  disabled={submitting}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Remove attached document"
                >
                  <XCircle className="size-4" />
                </button>
              </div>
            ) : (
              <>
                <LinkIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="url"
                  placeholder="https://example.com or https://news.domain.com/article"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="pl-9 pr-11 text-xs"
                  disabled={submitting}
                  aria-label="Website, article or tender URL"
                />
                <label
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                  title="Attach a document"
                >
                  <UploadCloud className="size-4" />
                  <span className="sr-only">Attach a document</span>
                  <input
                    type="file"
                    accept={INGESTION_FILE_ACCEPT}
                    onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }}
                    className="sr-only"
                    disabled={submitting}
                  />
                </label>
              </>
            )}
          </div>
          <Button type="submit" disabled={submitting || (!fileInput && !urlInput.trim())} className="gap-2 shrink-0">
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {fileInput ? 'Analyse document' : 'Find signals'}
          </Button>
        </form>

        {!fileInput && (
          <label
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (!submitting) pickFile(e.dataTransfer.files?.[0]) }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-ring ${dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40 hover:bg-muted/30'}`}
          >
            <UploadCloud className="size-9 text-primary" />
            <span className="text-sm font-medium text-foreground">Drag and drop your file here, or click to select</span>
            <span className="text-[11px] text-muted-foreground">{INGESTION_SUPPORTED_SUMMARY}, up to {INGESTION_MAX_FILE_MB}MB</span>
            <input
              type="file"
              accept={INGESTION_FILE_ACCEPT}
              onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }}
              className="sr-only"
              disabled={submitting}
            />
          </label>
        )}

        {submitError && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}
      </div>

      {/* Region, State and City of the items read: drawn once the server can filter by place, and kept on screen when a place leaves no item, so it can be changed back. */}
      <GeoFilterBar value={place} facets={geoFacets} onChange={setPlace} onClear={() => setPlace(emptyGeoFilter())} />
      {sources.length === 0 && placeOn && geoFacets?.available && (
        <p role="status" className="text-xs text-muted-foreground">No page or document has signals in this place. Choose another, or clear the place.</p>
      )}

      {/* Ingestion History: files and links grouped by the day they were added; a file opens to its own signals */}
      {sources.length > 0 ? (
        <IngestionHistory
          sources={sources}
          activeId={activeSourceId}
          onSelect={(id) => { setActiveSourceId(id); pollCount.current = 0 }}
          detail={
      loadingDetail && !activeDetail ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : activeDetail ? (
        <div className="space-y-6 pt-2">
          {/* Active Source Banner */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant={activeDetail.type === 'url' ? 'outline' : 'navy'}>
                    {activeDetail.type.toUpperCase()}
                  </Badge>
                  <h2 className="text-lg font-bold text-foreground">
                    {activeDetail.page_title || activeDetail.name}
                  </h2>
                </div>
                {activeDetail.url && (
                  <a
                    href={activeDetail.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    {activeDetail.url}
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                {activeDetail.can_retry && (
                  <Button variant="outline" size="sm" onClick={handleRetry} className="gap-1.5 text-xs">
                    <RefreshCw className="size-3.5" />
                    Retry Analysis
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={handleDelete} className="text-muted-foreground hover:text-destructive">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>

            {/* Processing State Indicator */}
            {activeDetail.processing_status === 'generating' && (
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-xs text-primary">
                <Loader2 className="size-5 animate-spin" />
                <div>
                  <p className="font-semibold">Analyzing Content & Discovering Follow-up Signals...</p>
                  <p className="text-[11px] opacity-80">
                    Extracting verbatim quotes, querying live search for related news, and formatting opportunity signals.
                  </p>
                </div>
              </div>
            )}

            {/* Executive Summary */}
            {activeDetail.extracted_summary && (
              <div className="mt-4 rounded-xl bg-muted/40 p-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Executive Summary
                </span>
                <p className="mt-1 text-sm leading-relaxed text-foreground">
                  {activeDetail.extracted_summary}
                </p>
              </div>
            )}

            {/* Identified Entities */}
            {activeDetail.identified_entities && activeDetail.identified_entities.length > 0 && (
              <div className="mt-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Identified Key Entities
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeDetail.identified_entities.map((ent, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 py-1.5 text-xs">
                      <Building2 className="size-3.5 text-primary" />
                      <span className="font-medium text-foreground">{ent.name}</span>
                      <span className="text-[10px] text-muted-foreground">({ent.type})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 1: Discovered Related Public News / Follow-up Signals */}
          {activeDetail.discovered_news && activeDetail.discovered_news.length > 0 && (
            <div className="rounded-2xl border border-primary/20 bg-card p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Newspaper className="size-5 text-primary" />
                <h3 className="text-base font-bold text-foreground">
                  Discovered Related News & Public Follow-up Signals
                </h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Follow-up reporting and news discovered for the identified company via live web search.
              </p>

              <div className="grid gap-3 md:grid-cols-2">
                {activeDetail.discovered_news.map((item, idx) => (
                  <div key={idx} className="flex flex-col justify-between rounded-xl border border-border/70 bg-background p-4 text-xs">
                    <div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="font-semibold text-primary">{item.source || 'Public Press'}</span>
                        <span>{item.published_at || 'Recent'}</span>
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 block font-semibold text-sm text-foreground hover:text-primary hover:underline line-clamp-2"
                      >
                        {item.title}
                      </a>
                      <p className="mt-1.5 text-muted-foreground line-clamp-3 leading-relaxed">
                        {item.snippet}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-border/40 flex justify-end">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Original Source
                        <ExternalLink className="size-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Every qualified signal this file or page produced, as saved to Market Signals (each with the day it was generated) */}
          {activeDetail.linked_opportunities && activeDetail.linked_opportunities.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-foreground">
                  Saved to Market Signals ({activeDetail.linked_opportunities.length})
                </h3>
                <a href="/signals" className="text-xs font-medium text-primary hover:underline">Open Market Signals</a>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {activeDetail.linked_opportunities.map((o) => (
                  <div key={o.id} className="rounded-xl border border-border/70 bg-background p-4 text-xs space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <Building2 className="size-3.5 text-primary" />
                      <span className="truncate">{o.company_name}</span>
                    </div>
                    <p className="text-sm font-medium text-foreground">{o.title}</p>
                    <p className="text-muted-foreground line-clamp-3">{o.observed_event}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-muted-foreground">
                      {o.product_name && !hasProductMatch(productMatchOf(o)) && <span>Product: <strong className="text-foreground">{o.product_name}</strong></span>}
                      <span>Event date: <strong className="text-foreground">{o.event_date ?? 'not stated'}</strong></span>
                      {o.place && <span>Place: <strong className="text-foreground">{o.place}</strong></span>}
                      {o.generated_at && <span>Generated: <strong className="text-foreground">{o.generated_at.slice(0, 10)}</strong></span>}
                    </div>
                    {o.primary_source?.url && (
                      <a href={o.primary_source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                        Source <ExternalLink className="size-3" />
                      </a>
                    )}
                    <ProductMatchBadge o={o} />
                    <LinkedSignalContacts o={o} />
                    {o.location && <p className="text-[11px] text-muted-foreground">Location: <strong className="text-foreground">{o.location}</strong></p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 2: Generated Evidence-Backed Signals & Opportunities */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="size-5 text-primary" />
                <h3 className="text-base font-bold text-foreground">
                  Signals found ({activeDetail.findings?.length || 0})
                </h3>
              </div>
              <span className="text-xs text-muted-foreground">
                Findings stay here; qualified company signals go to Market Signals
              </span>
            </div>

            {activeDetail.findings && activeDetail.findings.length > 0 ? (
              <div className="space-y-4">
                {activeDetail.findings.map((f) => (
                  <div key={f.id} className="rounded-xl border border-border/80 bg-background p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {f.kind}
                        </Badge>
                        <Badge variant={f.priority === 'High' ? 'destructive' : 'warning'}>
                          {f.priority || 'Medium'} Priority
                        </Badge>
                        <Badge variant="success" className="text-[10px]">
                          Linked to Signals Feed
                        </Badge>
                      </div>

                      <span className="text-xs text-muted-foreground">
                        Status: <strong className="text-foreground">{f.review_status}</strong>
                      </span>
                    </div>

                    <h4 className="text-base font-semibold text-foreground">{f.title}</h4>
                    <p className="text-xs leading-relaxed text-foreground/90">{f.detail}</p>

                    {/* Verbatim Evidence Quote */}
                    {f.evidence && f.evidence.length > 0 && (
                      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-3.5" />
                          Confirmed Evidence Quote (Verbatim from Source)
                        </div>
                        <p className="mt-1 italic text-foreground/90">
                          “{f.evidence[0].quote}”
                        </p>
                      </div>
                    )}

                    {/* Business Impact & Suggested Action */}
                    <div className="grid gap-3 sm:grid-cols-2 text-xs">
                      {f.business_impact && (
                        <div className="rounded-lg bg-muted/40 p-3">
                          <span className="font-semibold text-muted-foreground">Potential Business Need:</span>
                          <p className="mt-0.5 text-foreground">{f.business_impact}</p>
                        </div>
                      )}
                      {f.suggested_action && (
                        <div className="rounded-lg bg-primary/5 p-3">
                          <span className="font-semibold text-primary">Suggested Next Action:</span>
                          <p className="mt-0.5 text-foreground">{f.suggested_action}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex justify-end pt-2 border-t border-border/40">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setMatchFinding(f)}
                        className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/5"
                      >
                        <Briefcase className="size-3.5" />
                        Match Offers
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                No signals found in this item yet.
              </div>
            )}
          </div>
        </div>
          ) : null}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-12 text-center">
          <UploadCloud className="mx-auto size-10 text-muted-foreground/40" />
          <h3 className="mt-3 text-base font-semibold text-foreground">No source selected</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Provide a company website URL or upload a document at the top to start analysis.
          </p>
        </div>
      )}
        </div>
      )}

      {/* Match modal */}
      {matchFinding && (
        <BusinessOpportunityMatchingModal
          open={!!matchFinding}
          onClose={() => setMatchFinding(null)}
          signalType="ingestion_finding"
          signalId={matchFinding.id}
          signalTitle={matchFinding.title}
          signalDescription={matchFinding.detail}
          context={context}
        />
      )}
    </div>
  )
}

/** The contacts found for one saved signal, exactly as stored (public, unverified unless someone verified them). Says so when none were found; never invents one. */
function LinkedSignalContacts({ o }: { o: Opportunity }) {
  const c = o.contact
  const people = (c?.contacts ?? []).filter((p) => p.name || p.email || p.phone || p.linkedin)
  const single = c && (c.name || c.email || c.phone) ? [{ name: c.name, designation: c.designation, email: c.email, phone: c.phone, linkedin: c.linkedin }] : []
  const list = people.length > 0 ? people : single
  if (list.length === 0) {
    return <p className="text-[11px] text-muted-foreground" data-testid="linked-contact-none">Contact: none found on the public web yet. It is searched again when the signal is opened in Market Signals.</p>
  }
  return (
    <ul className="space-y-0.5 text-[11px] text-muted-foreground" data-testid="linked-contacts">
      {list.slice(0, 3).map((p, i) => (
        <li key={i}>
          <strong className="text-foreground">{p.name ?? 'Contact'}</strong>{p.designation ? ` · ${p.designation}` : ''}
          {p.email && <> · <a href={`mailto:${p.email}`} className="text-primary hover:underline">{p.email}</a></>}
          {p.phone && <> · {p.phone}</>}
          {p.linkedin && <> · <a href={p.linkedin} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">LinkedIn</a></>}
        </li>
      ))}
    </ul>
  )
}
